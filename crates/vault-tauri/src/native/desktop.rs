use std::{
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalRect, PhysicalSize, WebviewWindow, WindowEvent,
};

#[derive(Default)]
pub(super) struct Activation {
    pending: Mutex<bool>,
}

impl Activation {
    pub(super) fn request(app: &AppHandle) {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(window) = handle
                .get_webview_window("main")
                .or_else(|| handle.get_webview_window("startup-error"))
            {
                raise(&window);
            } else if let Some(state) = handle.try_state::<Self>()
                && let Ok(mut pending) = state.pending.lock()
            {
                *pending = true;
            }
        });
    }

    pub(super) fn window_ready(window: &WebviewWindow) {
        if let Some(state) = window.try_state::<Self>()
            && let Ok(mut pending) = state.pending.lock()
            && std::mem::take(&mut *pending)
        {
            raise(window);
        }
    }
}

fn raise(window: &WebviewWindow) {
    let _ = window.show();
    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }
    let _ = window.set_focus();
}

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Geometry {
    version: u8,
    normal: Option<Bounds>,
    maximized: bool,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Bounds {
    x: i32,
    y: i32,
    outer_width: u32,
    outer_height: u32,
    inner_width: u32,
    inner_height: u32,
    scale: f64,
}

impl Bounds {
    fn capture(window: &WebviewWindow) -> Option<Self> {
        let position = window.outer_position().ok()?;
        let outer = window.outer_size().ok()?;
        let inner = window.inner_size().ok()?;
        // Windows can emit a resize with maximized dimensions before its
        // maximized flag reflects the transition.
        #[cfg(windows)]
        if let Ok(Some(monitor)) = window.current_monitor() {
            let work = monitor.work_area();
            let frame = i64::from(outer.width.saturating_sub(inner.width));
            let left_inset = i64::from(work.position.x) - i64::from(position.x);
            let top_inset = i64::from(work.position.y) - i64::from(position.y);
            if inner.width == work.size.width
                && outer.height >= work.size.height
                && left_inset > 0
                && (left_inset * 2 - frame).abs() <= 2
                && (top_inset - left_inset).abs() <= 2
            {
                return None;
            }
        }
        let bounds = Self {
            x: position.x,
            y: position.y,
            outer_width: outer.width,
            outer_height: outer.height,
            inner_width: inner.width,
            inner_height: inner.height,
            scale: window.scale_factor().ok()?,
        };
        bounds.valid().then_some(bounds)
    }

    fn valid(self) -> bool {
        self.scale.is_finite()
            && self.scale > 0.0
            && self.inner_width > 0
            && self.inner_height > 0
            && self.outer_width >= self.inner_width
            && self.outer_height >= self.inner_height
    }

    fn visible_area(self, area: &PhysicalRect<i32, u32>) -> u64 {
        fn overlap(start: i32, length: u32, other: i32, other_length: u32) -> u64 {
            let end = i64::from(start) + i64::from(length);
            let other_end = i64::from(other) + i64::from(other_length);
            (end.min(other_end) - i64::from(start.max(other))).max(0) as u64
        }
        overlap(self.x, self.outer_width, area.position.x, area.size.width)
            * overlap(self.y, self.outer_height, area.position.y, area.size.height)
    }

    fn fit(
        self,
        area: &PhysicalRect<i32, u32>,
        target_scale: f64,
        center: bool,
    ) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
        if !self.valid() || !target_scale.is_finite() || target_scale <= 0.0 {
            return None;
        }
        fn axis(
            saved: i32,
            inner: u32,
            outer: u32,
            ratio: f64,
            start: i32,
            available: u32,
            center: bool,
        ) -> Option<(i32, u32)> {
            let chrome = (f64::from(outer - inner) * ratio).round() as u32;
            let maximum = available.checked_sub(chrome)?;
            if maximum == 0 {
                return None;
            }
            let inner = ((f64::from(inner) * ratio).round() as u32).clamp(1, maximum);
            let remaining = i64::from(maximum - inner);
            let start = i64::from(start);
            let desired = if center {
                start + remaining / 2
            } else {
                i64::from(saved)
            };
            let position = desired.clamp(start, start + remaining);
            Some((i32::try_from(position).ok()?, inner))
        }
        let ratio = target_scale / self.scale;
        let (x, width) = axis(
            self.x,
            self.inner_width,
            self.outer_width,
            ratio,
            area.position.x,
            area.size.width,
            center,
        )?;
        let (y, height) = axis(
            self.y,
            self.inner_height,
            self.outer_height,
            ratio,
            area.position.y,
            area.size.height,
            center,
        )?;
        Some((
            PhysicalPosition::new(x, y),
            PhysicalSize::new(width, height),
        ))
    }
}

fn load(path: &Path) -> Option<Geometry> {
    let mut buffer = Vec::new();
    File::open(path)
        .ok()?
        .take(4097)
        .read_to_end(&mut buffer)
        .ok()?;
    if buffer.len() > 4096 {
        return None;
    }
    let geometry: Geometry = serde_json::from_slice(&buffer).ok()?;
    (geometry.version == 1 && geometry.normal.is_none_or(Bounds::valid)).then_some(geometry)
}

fn save(path: &Path, geometry: &Geometry) -> Result<(), Box<dyn std::error::Error>> {
    let temporary = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let written = (|| {
        let mut file = File::create_new(&temporary)?;
        serde_json::to_writer(&mut file, geometry)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temporary, path)?;
        Ok(())
    })();
    if written.is_err() {
        let _ = fs::remove_file(temporary);
    }
    written
}

fn restore(window: &WebviewWindow, geometry: Geometry) {
    if let Some(normal) = geometry.normal {
        let monitors = window.available_monitors().unwrap_or_default();
        let selected = monitors
            .iter()
            .filter(|monitor| normal.visible_area(monitor.work_area()) > 0)
            .max_by_key(|monitor| normal.visible_area(monitor.work_area()));
        let center = selected.is_none();
        let fallback = window.primary_monitor().ok().flatten();
        if let Some(monitor) = selected.or(fallback.as_ref()).or(monitors.first())
            && let Some((position, size)) =
                normal.fit(monitor.work_area(), monitor.scale_factor(), center)
        {
            // Move first so the subsequent size is applied on the destination monitor.
            let _ = window.set_position(position);
            let _ = window.set_size(size);
        }
    }
    if geometry.maximized {
        let _ = window.maximize();
    }
}

pub(super) fn configure_main(window: &WebviewWindow, installation: PathBuf) {
    let path = installation.join("window-geometry-v1.json");
    let saved = load(&path);
    if let Some(geometry) = saved {
        restore(window, geometry);
    }
    let mut initial = saved.unwrap_or(Geometry {
        version: 1,
        normal: None,
        maximized: false,
    });
    if !initial.maximized {
        initial.normal = Bounds::capture(window).or(initial.normal);
    }
    let geometry = Mutex::new(initial);
    let handle = window.clone();
    window.on_window_event(move |event| {
        if !matches!(
            event,
            WindowEvent::Moved(_)
                | WindowEvent::Resized(_)
                | WindowEvent::ScaleFactorChanged { .. }
                | WindowEvent::CloseRequested { .. }
        ) {
            return;
        }
        if let Ok(mut geometry) = geometry.lock() {
            if matches!(handle.is_minimized(), Ok(false))
                && let Ok(maximized) = handle.is_maximized()
            {
                geometry.maximized = maximized;
                if !maximized {
                    geometry.normal = Bounds::capture(&handle).or(geometry.normal);
                }
            }
            if matches!(event, WindowEvent::CloseRequested { .. })
                && save(&path, &geometry).is_err()
            {
                eprintln!("Vault could not save window geometry.");
            }
        }
    });
    let _ = window.show();
    Activation::window_ready(window);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn normal() -> Bounds {
        Bounds {
            x: -1800,
            y: 200,
            outer_width: 1220,
            outer_height: 840,
            inner_width: 1200,
            inner_height: 800,
            scale: 1.5,
        }
    }

    #[test]
    fn fits_a_disconnected_window_at_the_new_scale() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(0, 0),
            size: PhysicalSize::new(1000, 700),
        };
        let bounds = normal();
        assert_eq!(bounds.visible_area(&area), 0);
        assert_eq!(
            bounds.fit(&area, 1.0, true),
            Some((PhysicalPosition::new(93, 70), PhysicalSize::new(800, 533)))
        );
    }

    #[test]
    fn keeps_an_available_negative_origin_and_clamps_to_the_work_area() {
        let area = PhysicalRect {
            position: PhysicalPosition::new(-1920, 100),
            size: PhysicalSize::new(1000, 700),
        };
        let bounds = normal();
        assert!(bounds.visible_area(&area) > 0);
        assert_eq!(
            bounds.fit(&area, 1.5, false),
            Some((
                PhysicalPosition::new(-1920, 100),
                PhysicalSize::new(980, 660)
            ))
        );
    }

    #[test]
    fn replaces_saved_preferences_and_ignores_invalid_data() {
        let directory = std::env::temp_dir().join(format!("vault-window-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&directory).unwrap();
        let path = directory.join("window.json");
        let mut geometry = Geometry {
            version: 1,
            normal: Some(normal()),
            maximized: false,
        };
        save(&path, &geometry).unwrap();
        geometry.maximized = true;
        save(&path, &geometry).unwrap();
        assert!(load(&path).unwrap().maximized);
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
        fs::write(&path, br#"{"version":2,"normal":null,"maximized":false}"#).unwrap();
        assert!(load(&path).is_none());
        fs::write(&path, b"{").unwrap();
        assert!(load(&path).is_none());
        fs::remove_file(path).unwrap();
        fs::remove_dir(directory).unwrap();
    }
}
