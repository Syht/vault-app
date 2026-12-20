import { invoke } from '@tauri-apps/api/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  ViewChild,
} from '@angular/core';
import {
  NavigationEnd,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
  UrlTree,
} from '@angular/router';
import { NativeClient } from './native/native-client';
import { ThemePreference } from './theme-preference';
import { I18n } from './i18n/i18n';
import { ipcErrorCode } from './i18n/ipc-error';
import { LanguageSelector } from './language-selector';
import { AppearanceSettings } from './appearance-settings';
import { DiscoverySettings } from './discovery-settings';
import { About } from './about';
import { PortableImport } from './portable-import';

const settingsCategories = ['general', 'discovery', 'portability', 'about'] as const;
type SettingsCategory = (typeof settingsCategories)[number];

@Component({
  selector: 'app-root',
  imports: [
    About,
    AppearanceSettings,
    DiscoverySettings,
    LanguageSelector,
    NgTemplateOutlet,
    PortableImport,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: {
    '(document:keydown.escape)': 'dismissOverlay($event)',
    '(document:dragover)': 'preventFileNavigation($event)',
    '(document:drop)': 'preventFileNavigation($event)',
  },
})
export class Shell {
  protected preventFileNavigation(event: DragEvent): void {
    if (
      !/Windows/i.test(navigator.userAgent) ||
      event.defaultPrevented ||
      !event.dataTransfer?.types.includes('Files')
    )
      return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'none';
  }

  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly viewport = globalThis.matchMedia?.('(max-width: 720px)');
  @ViewChild('menuButton') private menuButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('navigationMenu') private navigationMenu?: ElementRef<HTMLElement>;
  @ViewChild('sidebar') private sidebar?: ElementRef<HTMLElement>;
  @ViewChild('settingsHeading') private settingsHeading?: ElementRef<HTMLElement>;
  @ViewChild('desktopSettingsTrigger')
  private desktopSettingsTrigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('categoryList') private categoryList?: ElementRef<HTMLElement>;
  @ViewChild('categoryHeading') private categoryHeading?: ElementRef<HTMLElement>;
  private pageScroll: { left: number; top: number } | null = null;
  private settingsHistoryDepth = 0;
  private settingsHistoryPending = false;
  private settingsHistoryUrl: string | null = null;
  private settingsDestination: UrlTree | null = null;
  protected readonly native = inject(NativeClient);
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(ThemePreference);
  protected readonly menuOpen = signal(false);
  protected readonly settingsOpen = signal(false);
  protected readonly compact = signal(this.viewport?.matches ?? false);
  protected readonly categories = settingsCategories;
  protected readonly category = signal<SettingsCategory | null>(null);
  protected readonly version = signal('');
  protected readonly dailyBackupFailure = signal(false);

  constructor() {
    if (this.native.available)
      void invoke<{ version: string }>('get_app_version')
        .then(({ version }) => this.version.set(version))
        .catch(() => undefined);
    const destroy = inject(DestroyRef);
    const window = this.document.defaultView;
    if (this.native.available && window) {
      const dailyBackup = () => {
        if (this.document.visibilityState !== 'visible') return;
        const now = new Date();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        void invoke('check_daily_backup', {
          localDay: `${now.getFullYear()}-${month}-${day}`,
          exportedAt: now.toISOString(),
        })
          .then(() => this.dailyBackupFailure.set(false))
          .catch((error: unknown) => {
            if (ipcErrorCode(error) !== 'busy') this.dailyBackupFailure.set(true);
          });
      };
      const interval = window.setInterval(dailyBackup, 5 * 60 * 1000);
      this.document.addEventListener('visibilitychange', dailyBackup);
      afterNextRender(dailyBackup, { injector: this.injector });
      destroy.onDestroy(() => {
        window.clearInterval(interval);
        this.document.removeEventListener('visibilitychange', dailyBackup);
      });
    }
    const navigation = this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd && window && this.settingsHistoryDepth) {
        this.settingsHistoryUrl = window.location.href;
        window.history.replaceState(
          { ...window.history.state, vaultSettingsDepth: this.settingsHistoryDepth },
          '',
        );
      }
      if (event instanceof NavigationStart) {
        if (this.settingsOpen() && event.url.split(/[?#]/)[0] === this.router.url.split(/[?#]/)[0])
          return;
        this.settingsHistoryDepth = 0;
        this.settingsHistoryPending = false;
        this.settingsHistoryUrl = null;
        this.settingsDestination = null;
        this.menuOpen.set(false);
        this.settingsOpen.set(false);
        this.pageScroll = null;
      }
    });
    const handleBack = (event: PopStateEvent) => {
      if (!this.settingsHistoryDepth) {
        if (event.state?.vaultSettingsDepth && window) {
          event.stopImmediatePropagation();
          window.history.back();
        }
        return;
      }
      const depth: unknown = event.state?.vaultSettingsDepth;
      this.settingsHistoryPending = false;
      if (
        window?.location.pathname !==
        (this.settingsHistoryUrl ? new URL(this.settingsHistoryUrl).pathname : null)
      ) {
        this.settingsHistoryDepth = 0;
        this.settingsHistoryUrl = null;
        this.settingsDestination = null;
        return;
      }
      const settingsUrl = new URL(this.settingsHistoryUrl!);
      const currentUrl = settingsUrl.pathname + settingsUrl.search + settingsUrl.hash;
      this.settingsHistoryDepth = depth === 1 ? 1 : 0;
      event.stopImmediatePropagation();
      if (this.settingsHistoryDepth) this.showCategories();
      else {
        this.settingsHistoryUrl = null;
        this.hideSettings();
        const destination = this.settingsDestination;
        this.settingsDestination = null;
        if (destination && window) {
          window.setTimeout(() => void this.router.navigateByUrl(destination), 0);
        } else if (window && window.location.href !== settingsUrl.href) {
          window.history.replaceState(window.history.state, '', currentUrl);
          // Let the router finish any queued location change from the history traversal.
          window.setTimeout(() => {
            const nextPath = this.router
              .currentNavigation()
              ?.extractedUrl.toString()
              .split(/[?#]/)[0];
            if (
              window.location.pathname === settingsUrl.pathname &&
              (!nextPath || nextPath === settingsUrl.pathname) &&
              this.router.url !== currentUrl
            ) {
              void this.router.navigateByUrl(currentUrl, { replaceUrl: true });
            }
          }, 0);
        }
      }
    };
    window?.addEventListener('popstate', handleBack, { capture: true });
    const handleSettingsLink = (event: MouseEvent) => {
      if (!this.settingsHistoryDepth || !this.settingsOpen()) return;
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>(
        '#vault-navigation a[href]',
      );
      const destination = anchor?.getAttribute('href');
      if (!destination) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.settingsDestination = this.router.parseUrl(destination);
      this.closeSettings();
    };
    this.document.addEventListener('click', handleSettingsLink, { capture: true });
    const updateViewport = (event: MediaQueryListEvent) => {
      this.compact.set(event.matches);
      if (!event.matches) this.menuOpen.set(false);
      if (this.settingsOpen()) {
        if (!event.matches && !this.category()) this.category.set('general');
        if (event.matches && this.settingsHistoryDepth === 1) this.category.set(null);
        this.focusSettings(() => this.settingsHeading);
      }
    };
    this.viewport?.addEventListener('change', updateViewport);
    destroy.onDestroy(() => {
      navigation.unsubscribe();
      this.document.removeEventListener('click', handleSettingsLink, { capture: true });
      this.viewport?.removeEventListener('change', updateViewport);
      window?.removeEventListener('popstate', handleBack, { capture: true });
    });
  }

  protected navigationTarget(path: string): string | UrlTree {
    if (
      this.settingsOpen() &&
      this.router.isActive(path, {
        paths: 'exact',
        matrixParams: 'ignored',
        queryParams: 'ignored',
        fragment: 'ignored',
      })
    ) {
      return this.router.parseUrl(this.router.url);
    }
    return path;
  }

  protected leaveSettingsForNavigation(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      return;
    }
    this.closeMenu();
    if (this.settingsOpen()) this.closeSettings();
  }

  protected openSettings(): void {
    if (this.settingsOpen()) return;
    const scroller = this.document.scrollingElement ?? this.document.documentElement;
    this.pageScroll = { left: scroller.scrollLeft, top: scroller.scrollTop };
    this.menuOpen.set(false);
    this.category.set(this.compact() ? null : 'general');
    this.settingsOpen.set(true);
    this.pushSettingsHistory();
    afterNextRender(
      () => {
        if (!this.settingsOpen()) return;
        scroller.scrollTop = 0;
        scroller.scrollLeft = 0;
        this.settingsHeading?.nativeElement.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected openCategory(category: SettingsCategory): void {
    if (this.settingsHistoryPending) return;
    this.category.set(category);
    if (this.compact()) {
      if (this.settingsHistoryDepth === 1) this.pushSettingsHistory();
      this.focusSettings(() => this.categoryHeading);
    }
  }

  protected categoryLabel(category: SettingsCategory): string {
    if (category === 'portability') return this.i18n.t('portability.title');
    return this.i18n.t(`settings.${category}`);
  }

  protected closeCategory(): void {
    if (this.settingsHistoryDepth === 2) {
      this.rewindSettingsHistory(1);
      return;
    }
    this.showCategories();
  }

  private showCategories(): void {
    const category = this.category() ?? 'general';
    this.category.set(this.compact() ? null : category);
    afterNextRender(
      () =>
        this.categoryList?.nativeElement
          .querySelector<HTMLButtonElement>(`[data-category="${category}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected closeSettings(): void {
    if (this.settingsHistoryDepth) {
      this.rewindSettingsHistory(this.settingsHistoryDepth);
      return;
    }
    this.hideSettings();
  }

  private hideSettings(): void {
    this.settingsOpen.set(false);
    const scroll = this.pageScroll;
    this.pageScroll = null;
    afterNextRender(
      () => {
        if (this.settingsOpen()) return;
        const trigger = this.viewport?.matches ? this.menuButton : this.desktopSettingsTrigger;
        trigger?.nativeElement.focus({ preventScroll: true });
        if (scroll) {
          const scroller = this.document.scrollingElement ?? this.document.documentElement;
          scroller.scrollLeft = scroll.left;
          scroller.scrollTop = scroll.top;
        }
      },
      { injector: this.injector },
    );
  }

  protected dismissOverlay(event: Event): void {
    if (event.defaultPrevented || this.document.querySelector('dialog[open]')) return;
    if (this.menuOpen()) {
      this.closeMenu();
    } else if (this.settingsOpen()) {
      if (this.compact() && this.category()) this.closeCategory();
      else this.closeSettings();
    }
  }

  private pushSettingsHistory(): void {
    const window = this.document.defaultView;
    if (!window || !this.native.available || !/\bAndroid\b/i.test(window.navigator.userAgent)) {
      return;
    }
    const depth = this.settingsHistoryDepth + 1;
    window.history.pushState({ ...window.history.state, vaultSettingsDepth: depth }, '');
    this.settingsHistoryDepth = depth;
    this.settingsHistoryUrl = window.location.href;
  }

  private rewindSettingsHistory(depth: number): void {
    if (this.settingsHistoryPending) return;
    this.settingsHistoryPending = true;
    this.document.defaultView?.history.go(-depth);
  }

  private focusSettings(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
    if (this.menuOpen()) {
      afterNextRender(
        () => {
          if (this.menuOpen())
            (this.native.profilePending()
              ? this.sidebar?.nativeElement
              : this.navigationMenu?.nativeElement.querySelector<HTMLElement>('a')
            )?.focus();
        },
        { injector: this.injector },
      );
    }
  }

  protected closeMenu(): void {
    const wasOpen = this.menuOpen();
    this.menuOpen.set(false);
    if (wasOpen) {
      afterNextRender(() => this.menuButton?.nativeElement.focus(), {
        injector: this.injector,
      });
    }
  }
}
