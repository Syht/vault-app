use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::time::Duration;

use serde_json::Value;
use tokio::time::Instant;

use crate::catalog::MediaType;

use super::{Lookup, RequestError, entity_id, metadata, prefer_failure};
use crate::discovery::{ExternalError, invalid_response};

const MAX_CLASS_DEPTH: usize = 3;
pub(super) const MAX_CLASS_LOOKUPS: usize = 50;
const MAX_CLASS_CACHE: usize = 256;
const CLASS_CACHE_TTL: Duration = Duration::from_secs(300);

pub(super) const MANGA_CLASSES: [&str; 3] = ["Q8274", "Q21198342", "Q21202185"];

const GENERIC_TV: &str = "Q5398426";
const NON_WORK: &[&str] = &[
    "Q196600",
    "Q24856",
    "Q3331189",
    "Q1238720",
    "Q1980247",
    "Q21191270",
    "Q7889",
    "Q559618",
    "Q95074",
    "Q1114461",
    "Q100269041",
    "Q102364578",
    "Q29982285",
    "Q1983062",
    "Q140727568",
    "Q867242",
    "Q125632018",
    "Q53460949",
];
const NON_FILM: &[&str] = &["Q7725634", "Q8261"];

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Kind {
    Film,
    Anime,
    Manga,
    OneShotManga,
    Comics,
    OriginalComic,
}

impl Kind {
    fn for_class(id: &str) -> Option<Self> {
        Some(match id {
            "Q11424" | "Q24869" | "Q24862" | "Q20650540" | "Q29168811" => Self::Film,
            "Q63952888" | "Q113671041" | "Q113687694" => Self::Anime,
            "Q8274" | "Q21198342" => Self::Manga,
            "Q21202185" => Self::OneShotManga,
            "Q14406742" => Self::Comics,
            "Q2831984" | "Q725377" => Self::OriginalComic,
            _ => return None,
        })
    }

    fn media_type(self) -> MediaType {
        match self {
            Self::Film => MediaType::Film,
            Self::Anime => MediaType::Anime,
            Self::Manga | Self::OneShotManga => MediaType::Manga,
            Self::Comics | Self::OriginalComic => MediaType::Comics,
        }
    }
}

#[derive(Default)]
pub(super) struct Classes {
    entries: BTreeMap<String, (Instant, Vec<String>)>,
    insertion_order: VecDeque<String>,
}

impl Classes {
    fn parents(&self, id: &str) -> Option<&[String]> {
        self.entries
            .get(id)
            .filter(|(inserted, _)| inserted.elapsed() < CLASS_CACHE_TTL)
            .map(|(_, parents)| parents.as_slice())
    }

    pub(super) fn insert(&mut self, id: String, parents: Vec<String>) {
        self.insertion_order.retain(|entry| entry != &id);
        if self.entries.len() >= MAX_CLASS_CACHE
            && !self.entries.contains_key(&id)
            && let Some(oldest) = self.insertion_order.pop_front()
        {
            self.entries.remove(&oldest);
        }
        self.insertion_order.push_back(id.clone());
        self.entries.insert(id, (Instant::now(), parents));
    }
}

struct Ancestry<'a> {
    entity: &'a Value,
    id: &'a str,
    frontier: BTreeSet<String>,
    visited: BTreeSet<String>,
    incomplete: bool,
}

impl<'a> Ancestry<'a> {
    fn new(entity: &'a Value) -> Option<Self> {
        Some(Self {
            entity,
            id: entity_id(entity)?,
            frontier: metadata::item_ids(metadata::unqualified(entity, "P31"))
                .into_iter()
                .map(str::to_owned)
                .collect(),
            visited: BTreeSet::new(),
            incomplete: false,
        })
    }

    fn expand(&mut self, classes: &Classes) {
        let current = std::mem::take(&mut self.frontier);
        self.visited.extend(current.iter().cloned());
        for id in current {
            if terminal(&id) {
                continue;
            }
            if let Some(parents) = classes.parents(&id) {
                self.frontier.extend(
                    parents
                        .iter()
                        .filter(|parent| !self.visited.contains(*parent))
                        .cloned(),
                );
            } else {
                self.incomplete = true;
            }
        }
    }

    fn kind(&self, media_type: MediaType) -> Option<Kind> {
        let reject = self.visited.iter().any(|id| {
            NON_WORK.contains(&id.as_str())
                || (media_type != MediaType::Anime && id == GENERIC_TV)
                || (media_type == MediaType::Film && NON_FILM.contains(&id.as_str()))
                || Kind::for_class(id).is_some_and(|kind| kind.media_type() != media_type)
        });
        if self.incomplete || reject {
            return None;
        }
        let kind = self
            .visited
            .iter()
            .filter_map(|id| Kind::for_class(id))
            .max()?;
        if metadata::is_edition_or_part(self.entity) {
            return None;
        }
        if kind == Kind::OriginalComic && !metadata::has_original_comic_identity(self.entity) {
            return None;
        }
        Some(kind)
    }
}

fn terminal(id: &str) -> bool {
    Kind::for_class(id).is_some()
        || id == GENERIC_TV
        || NON_WORK.contains(&id)
        || NON_FILM.contains(&id)
}

impl Lookup<'_> {
    pub(super) async fn qualify<'a>(
        &mut self,
        media_type: MediaType,
        entities: impl Iterator<Item = &'a Value>,
        classes: &mut Classes,
    ) -> (BTreeMap<String, Kind>, Option<ExternalError>) {
        let mut entries = entities.filter_map(Ancestry::new).collect::<Vec<_>>();
        let mut incomplete = None;
        for _ in 0..MAX_CLASS_DEPTH {
            let mut seen = BTreeSet::new();
            let missing = entries
                .iter()
                .flat_map(|entry| &entry.frontier)
                .filter(|id| !terminal(id) && classes.parents(id).is_none() && seen.insert(*id))
                .cloned()
                .collect::<Vec<_>>();
            let ids = missing
                .iter()
                .take(self.classes_left)
                .cloned()
                .collect::<Vec<_>>();
            if missing.len() > ids.len() {
                incomplete.get_or_insert_with(|| invalid_response(200, self.started));
            }
            self.classes_left -= ids.len();
            let batch = self.entities(&ids, "claims").await;
            incomplete = prefer_failure(incomplete, batch.skipped.map(RequestError::external));
            for id in ids {
                if let Some(entity) = batch.entities.get(&id) {
                    let mut parents = metadata::item_ids(metadata::unqualified(entity, "P279"))
                        .into_iter()
                        .map(str::to_owned)
                        .collect::<Vec<_>>();
                    if let Some(target) = entity_id(entity).filter(|target| *target != id) {
                        parents.push(target.to_owned());
                    }
                    classes.insert(id, parents);
                } else if batch.skipped.is_none() {
                    classes.insert(id, Vec::new());
                }
            }
            for entry in &mut entries {
                entry.expand(classes);
            }
            if entries.iter().all(|entry| entry.frontier.is_empty()) {
                break;
            }
        }
        let qualified = entries
            .into_iter()
            .filter_map(|mut entry| {
                // The final frontier contains classes exactly three subclass edges away.
                entry.visited.append(&mut entry.frontier);
                entry
                    .kind(media_type)
                    .map(|kind| (entry.id.to_owned(), kind))
            })
            .collect();
        (qualified, incomplete)
    }
}
