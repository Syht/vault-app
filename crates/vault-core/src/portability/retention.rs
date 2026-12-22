//! Daily deletion requires positive publication evidence. The inventory, not the
//! record, supplies every path. All calls run under installation ownership.
#[cfg(test)]
mod feasibility;
mod inspections;
mod validation;
use super::{
    BackupDirectory, BackupFile, BackupKind, LEGACY_VERSION, MAGIC, MAX_ARCHIVE_BYTES, VERSION,
};
use inspections::{CHECKS, Checks};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeSet,
    fs::{self, File},
    io::{self, Read, Write},
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;
pub use validation::{
    Confirmation, DailyCheck, DailySearch, DailyValidation, DailyValidity, ValidationSource,
};

const RECORD: &str = ".daily-protection-v1.json";
pub const MAX_MEMBERS: usize = 256;
const MAX_RECORD: u64 = 64 * 1024;
const MAX_REMOVALS: usize = 8;
const VALIDATOR: u8 = 1;

/// A recovered publication never carries fresh privileges. Replacement is
/// observational for this pass even when protection was successfully sealed.
#[derive(Clone, Copy)]
pub enum DailyTrigger<'a> {
    Reconcile,
    Ordinary(&'a Path),
    Replacement,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Retention {
    Satisfied,
    Pending,
    Review,
    Reference,
    Damaged,
    Unsupported,
    Inspection,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Verified {
    identity: String,
    digest: String,
    validator: u8,
}

#[derive(Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub(super) struct Receipt {
    version: u8,
    previous: Option<Verified>,
    confirmed: Option<Verified>,
    prepared: Option<Verified>,
    members: BTreeSet<String>,
}

fn hex(hash: Sha256) -> String {
    hash.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

pub(super) struct DigestReader<R>(pub R, pub Sha256);
impl<R: Read> Read for DigestReader<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.0.read(buf)?;
        self.1.update(&buf[..n]);
        Ok(n)
    }
}

fn regular(path: &Path) -> io::Result<fs::Metadata> {
    let m = fs::symlink_metadata(path)?;
    if !m.is_file() {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(m)
}

pub(super) fn identity(name: &str, m: &fs::Metadata) -> io::Result<String> {
    let mut sha = Sha256::new();
    sha.update(name.as_bytes());
    sha.update(m.len().to_le_bytes());
    let timestamp = match m.modified()?.duration_since(UNIX_EPOCH) {
        Ok(d) => d.as_nanos() as i128,
        Err(e) => -(e.duration().as_nanos() as i128),
    };
    sha.update(timestamp.to_le_bytes());
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        sha.update(m.dev().to_le_bytes());
        sha.update(m.ino().to_le_bytes());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        sha.update(m.creation_time().to_le_bytes());
    }
    Ok(hex(sha))
}

pub(super) fn token(path: &Path, m: &fs::Metadata) -> io::Result<String> {
    identity(
        path.file_name()
            .and_then(|s| s.to_str())
            .ok_or(io::ErrorKind::InvalidData)?,
        m,
    )
}

fn unchanged(file: &BackupFile) -> io::Result<bool> {
    Ok(token(&file.path, &regular(&file.path)?)? == file.token)
}

/// One synced, same-directory replacement. The caller treats any failure after
/// rename as an uncertain result and never prunes on that path.
pub fn replace_synced(path: &Path, data: &[u8]) -> io::Result<()> {
    let parent = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    if !fs::symlink_metadata(parent)?.is_dir() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let temp = parent.join(format!(".daily-{}.tmp", Uuid::new_v4()));
    let mut file = File::create_new(&temp)?;
    let result = (|| {
        #[cfg(test)]
        if NO_SPACE.with(|flag| flag.get()) {
            return Err(io::ErrorKind::StorageFull.into());
        }
        file.write_all(data)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)?;
        sync_published(path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

/// Re-establish the available barriers even on a previously visible replacement.
/// Flush the final file and its containing directory on both supported platforms.
pub fn sync_published(path: &Path) -> io::Result<()> {
    regular(path)?;
    #[cfg(test)]
    if FAIL_SYNC.with(|target| target.borrow().as_deref() == Some(path)) {
        return Err(io::Error::other("injected post-rename sync failure"));
    }
    let parent = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    if !fs::symlink_metadata(parent)?.is_dir() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    File::options().write(true).open(path)?.sync_all()?;
    #[cfg(test)]
    if FAIL_SYNC.with(|target| target.borrow().as_deref() == Some(parent)) {
        return Err(io::Error::other("injected parent sync failure"));
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        // A directory handle requires FILE_FLAG_BACKUP_SEMANTICS. Fail closed
        // on filesystems that refuse a writable handle or the metadata flush.
        const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
        File::options()
            .write(true)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
            .open(parent)?
            .sync_all()?;
    }
    #[cfg(unix)]
    File::open(parent)?.sync_all()?;
    Ok(())
}

#[cfg(test)]
thread_local! {
    static NO_SPACE: std::cell::Cell<bool> = const {std::cell::Cell::new(false)};
    static FAIL_SYNC: std::cell::RefCell<Option<std::path::PathBuf>> = const {std::cell::RefCell::new(None)};
}

pub fn bytes_digest(bytes: &[u8]) -> String {
    hex(Sha256::new().chain_update(bytes))
}

fn read_record<T: serde::de::DeserializeOwned>(path: &Path) -> io::Result<T> {
    if regular(path)?.len() > MAX_RECORD {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = Vec::new();
    File::open(path)?
        .take(MAX_RECORD + 1)
        .read_to_end(&mut bytes)?;
    let (checksum, json) = bytes
        .split_at_checked(64)
        .ok_or(io::ErrorKind::InvalidData)?;
    if checksum != bytes_digest(json).as_bytes() {
        return Err(io::ErrorKind::InvalidData.into());
    }
    serde_json::from_slice(json).map_err(|_| io::ErrorKind::InvalidData.into())
}

fn write_record(path: &Path, value: &impl Serialize) -> io::Result<()> {
    let json = serde_json::to_vec(value)?;
    let mut data = bytes_digest(&json).into_bytes();
    data.extend(json);
    if data.len() as u64 > MAX_RECORD {
        return Err(io::ErrorKind::InvalidData.into());
    }
    replace_synced(path, &data)
}

impl Receipt {
    fn read(root: &Path) -> io::Result<Self> {
        let record: Self = read_record(&root.join(RECORD))?;
        if !matches!(record.version, 1 | 2)
            || record.members.len() > MAX_MEMBERS
            || record.members.is_empty()
        {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(record)
    }
    fn save(&self, root: &Path) -> io::Result<()> {
        write_record(&root.join(RECORD), self)
    }

    pub(super) fn stage(
        root: &Path,
        name: &str,
        temporary: &Path,
        hash: Sha256,
    ) -> io::Result<Self> {
        let files = BackupDirectory::open(root.into())?.list()?;
        let mut members = BTreeSet::new();
        for f in daily(&files) {
            if members.len() >= MAX_MEMBERS - 1 {
                return Err(io::ErrorKind::InvalidData.into());
            }
            members.insert(f.token.clone());
        }
        let target = Verified {
            identity: identity(name, &regular(temporary)?)?,
            digest: hex(hash),
            validator: VALIDATOR,
        };
        members.insert(target.identity.clone());
        Checks::enroll(root)?;
        let next = Self {
            version: 2,
            previous: None,
            confirmed: Self::read(root).ok().and_then(|r| r.confirmed),
            prepared: Some(target),
            members,
        };
        next.save(root)?;
        Ok(next)
    }
    pub(super) fn confirm(mut self, path: &Path) -> io::Result<()> {
        let entry = self.prepared.take().ok_or(io::ErrorKind::InvalidData)?;
        if token(path, &regular(path)?)? != entry.identity {
            return Err(io::ErrorKind::InvalidData.into());
        }
        self.previous = self.confirmed.replace(entry);
        self.save(path.parent().ok_or(io::ErrorKind::InvalidInput)?)
    }
}

fn daily(files: &[BackupFile]) -> impl Iterator<Item = &BackupFile> {
    files.iter().filter(|f| f.kind == BackupKind::Daily)
}

struct Plan<'a> {
    protected: &'a BackupFile,
    retained: Vec<&'a BackupFile>,
    excess: Vec<&'a BackupFile>,
}

// Input follows BackupDirectory::list order. UUID stabilizes display only.
fn plan<'a>(
    files: &'a [BackupFile],
    receipt: &Receipt,
    proof: &Verified,
    keep: usize,
    now: SystemTime,
) -> Option<Plan<'a>> {
    let mut ids = BTreeSet::new();
    let mut ranked = Vec::new();
    let mut protected = None;
    for file in daily(files) {
        if !ids.insert(file.id) || !receipt.members.contains(&file.token) {
            return None;
        }
        if file.token == proof.identity {
            protected = Some(file)
        } else {
            ranked.push(file)
        }
    }
    let protected = protected?;
    let cut = keep - 1;
    let mut excess = ranked.split_off(cut.min(ranked.len()));
    if let (Some(a), Some(b)) = (ranked.last(), excess.first()) {
        if a.modified == b.modified || ranked.iter().chain(&excess).any(|f| f.modified > now) {
            return None;
        }
        let min = ranked
            .iter()
            .filter_map(|f| f.daily.as_ref().map(|d| d.day()))
            .min();
        let max = excess
            .iter()
            .filter_map(|f| f.daily.as_ref().map(|d| d.day()))
            .max();
        if matches!((min,max),(Some(x),Some(y)) if x<y) {
            return None;
        }
    }
    excess.reverse();
    Some(Plan {
        protected,
        retained: ranked,
        excess,
    })
}

impl Plan<'_> {
    // Comparison and presentation still follow the historical inventory order.
    // Re-derive the hold even on a later save or after a restart. No skip log.
    fn loses_reference(&self, files: &[BackupFile], day: Option<&str>) -> bool {
        let Some(stamp) = self.protected.daily.as_ref() else {
            return false;
        };
        if let Some(first) = daily(files).find_map(|f| f.daily.as_ref())
            && first.fingerprint() != stamp.fingerprint()
            && self
                .excess
                .iter()
                .filter_map(|f| f.daily.as_ref())
                .any(|candidate| candidate.fingerprint() == first.fingerprint())
        {
            // A retained name can mask an unusable primary. Preserve a lower
            // witness of that comparison as well as the first entry itself.
            return true;
        }
        // A displaced primary can have masked a lower comparison witness.
        // Keep distinct contents across preference saves and restarts.
        if daily(files)
            .find(|f| f.daily.is_some())
            .is_some_and(|f| f.token != self.protected.token)
            && self
                .excess
                .iter()
                .filter_map(|f| f.daily.as_ref())
                .any(|candidate| candidate.fingerprint() != stamp.fingerprint())
        {
            return true;
        }
        // A day-only skip can use a different file from the first stamped entry.
        self.excess
            .iter()
            .filter_map(|f| f.daily.as_ref())
            .any(|s| {
                s.day() > stamp.day()
                    || (day == Some(s.day())
                        && stamp.day() != s.day()
                        && !self
                            .retained
                            .iter()
                            .any(|f| f.daily.as_ref().is_some_and(|d| d.day() == s.day())))
            })
    }
}

fn supported(f: &BackupFile) -> io::Result<bool> {
    if !(52..=MAX_ARCHIVE_BYTES).contains(&f.bytes) || !unchanged(f)? {
        return Ok(false);
    }
    let mut input = File::open(&f.path)?;
    let mut magic = [0; 8];
    input.read_exact(&mut magic)?;
    let mut number = || -> io::Result<u32> {
        let mut bytes = [0; 4];
        input.read_exact(&mut bytes)?;
        Ok(u32::from_be_bytes(bytes))
    };
    let version = number()?;
    let metadata = number()?;
    let covers = number()?;
    let framing = 52 + u64::from(metadata) + 4 * u64::from(covers);
    let maximum_payload =
        super::MAX_COVER_BYTES.min(u64::from(covers) * u64::from(super::MAX_COVER));
    Ok(&magic == MAGIC
        && matches!(version, LEGACY_VERSION | VERSION)
        && super::checked_length(metadata as usize, super::MAX_METADATA).is_ok()
        && covers <= super::MAX_COVERS
        && (framing + u64::from(covers)..=framing + maximum_payload).contains(&f.bytes))
}

fn verified(f: &BackupFile, proof: &Verified) -> io::Result<bool> {
    if proof.validator != VALIDATOR || f.bytes > MAX_ARCHIVE_BYTES || !unchanged(f)? {
        return Ok(false);
    }
    let input = File::open(&f.path)?;
    if proof.identity != f.token || token(&f.path, &input.metadata()?)? != f.token {
        return Ok(false);
    }
    let mut reader = DigestReader(input.take(MAX_ARCHIVE_BYTES + 1), Sha256::new());
    #[cfg(test)]
    let start = std::time::Instant::now();
    let count = io::copy(&mut reader, &mut io::sink())?;
    #[cfg(test)]
    feasibility::event("rehash", f, start);
    Ok(count == f.bytes && hex(reader.1) == proof.digest && unchanged(f)?)
}

impl BackupDirectory {
    /// Detect membership and receipt changes during the retry interval.
    pub fn retention_key(&self, files: &[BackupFile], limit: u8) -> String {
        let mut hash = Sha256::new();
        hash.update([limit]);
        for file in daily(files) {
            hash.update(file.token.as_bytes());
        }
        for name in [RECORD, CHECKS] {
            let path = self.path().join(name);
            if let Ok(meta) = regular(&path)
                && let Ok(id) = token(&path, &meta)
            {
                hash.update(id.as_bytes());
            }
        }
        hex(hash)
    }

    /// Called only with a confirmed installation preference under exclusive admission.
    #[cfg(test)]
    pub(crate) fn prune_daily(&self, keep: usize) -> io::Result<Retention> {
        self.reconcile_daily(keep, || true)
    }

    #[cfg(test)]
    pub(crate) fn reconcile_daily(
        &self,
        keep: usize,
        still_enabled: impl Fn() -> bool,
    ) -> io::Result<Retention> {
        self.recover_daily(
            keep,
            None,
            DailyTrigger::Reconcile,
            &self.list()?,
            still_enabled,
        )
    }

    pub fn inspection_hold(&self, files: &[BackupFile]) -> Option<Retention> {
        match Checks::read(self.path()) {
            Ok(checks) => checks.hold(files),
            Err(_) => Some(Retention::Review),
        }
    }

    pub fn recover_daily(
        &self,
        keep: usize,
        local_day: Option<&str>,
        trigger: DailyTrigger,
        observed: &[BackupFile],
        still_enabled: impl Fn() -> bool,
    ) -> io::Result<Retention> {
        if !matches!(keep, 1 | 2 | 3 | 5 | 7) {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let files = self.list()?;
        if daily(&files).count() <= keep {
            return Ok(Retention::Satisfied);
        }
        if matches!(trigger, DailyTrigger::Replacement) {
            return Ok(Retention::Pending);
        }
        if !daily(&files)
            .map(|f| &f.token)
            .eq(daily(observed).map(|f| &f.token))
        {
            return Ok(Retention::Review);
        }
        if let Some(reason) = self.inspection_hold(&files) {
            return Ok(reason);
        }
        let Ok(record) = Receipt::read(self.path()) else {
            return Ok(Retention::Review);
        };
        let Some(proof) = record.prepared.as_ref().or(record.confirmed.as_ref()) else {
            return Ok(Retention::Review);
        };
        let Some(selection) = plan(&files, &record, proof, keep, SystemTime::now()) else {
            return Ok(Retention::Review);
        };
        let protected = selection.protected;
        let fresh = matches!(trigger, DailyTrigger::Ordinary(p) if p == protected.path)
            && record.prepared.is_none();
        if !fresh && selection.loses_reference(&files, local_day) {
            return Ok(Retention::Reference);
        }
        let checks = self.path().join(CHECKS);
        sync_published(&checks)?;
        let mut inspection_seal = token(&checks, &regular(&checks)?)?;
        if let Some(reason) = self.inspection_hold(&files) {
            return Ok(reason);
        }
        if !verified(protected, proof)? {
            return Ok(Retention::Review);
        }
        let proof = proof.clone();
        let Some(current_record) = self.finish_confirmation(record, &files, protected, &proof)?
        else {
            return Ok(Retention::Review);
        };
        let receipt = self.path().join(RECORD);
        let seal = token(&receipt, &regular(&receipt)?)?;
        if plan(&files, &current_record, &proof, keep, SystemTime::now()).is_none() {
            return Ok(Retention::Review);
        }
        let count = selection.excess.len().min(MAX_REMOVALS);
        for f in selection.retained.iter().chain(selection.excess.iter()) {
            if !supported(f)? {
                return Ok(Retention::Review);
            }
        }
        let mut expected: BTreeSet<_> = daily(&files).map(|f| f.token.as_str()).collect();
        let mut prepared_victim = false;
        for file in selection.excess.iter().take(count) {
            if let Some(stamp) = &file.daily {
                // Any unlink can be the last one before a failure or restart.
                // Include peers still in the excess set, not just final survivors.
                if protected
                    .daily
                    .as_ref()
                    .is_none_or(|s| s.day() != stamp.day())
                {
                    let mut peers = daily(&files)
                        .filter(|other| {
                            other.token != file.token
                                && expected.contains(other.token.as_str())
                                && other.daily.as_ref().is_some_and(|s| s.day() == stamp.day())
                        })
                        .peekable();
                    if local_day == Some(stamp.day()) || peers.peek().is_some() {
                        let Some((peer, evidence)) = peers
                            .find_map(|other| current_record.binding(other).map(|p| (other, p)))
                        else {
                            return Ok(Retention::Reference);
                        };
                        if !verified(peer, evidence)? {
                            return Ok(Retention::Reference);
                        }
                    }
                }
                let bound = match current_record.binding(file) {
                    Some(p) => verified(file, p)?,
                    None => false,
                };
                if !bound {
                    if prepared_victim {
                        return Ok(Retention::Pending);
                    }
                    prepared_victim = true;
                    if token(&checks, &regular(&checks)?)? != inspection_seal
                        || token(&receipt, &regular(&receipt)?)? != seal
                        || !unchanged(file)?
                    {
                        return Ok(Retention::Review);
                    }
                    match Checks::qualify(self.path(), file, false)? {
                        DailyValidity::Valid(_) => (),
                        DailyValidity::Damaged => return Ok(Retention::Damaged),
                        DailyValidity::Unsupported => return Ok(Retention::Unsupported),
                        _ => return Ok(Retention::Inspection),
                    }
                    // Renew the journal seal and rebuild the cut. Only this
                    // pass may reuse the preparation of this exact victim.
                    sync_published(&checks)?;
                    inspection_seal = token(&checks, &regular(&checks)?)?;
                    let observed = self.list()?;
                    if let Some(reason) = self.inspection_hold(&observed) {
                        return Ok(reason);
                    }
                    let Some(replanned) =
                        plan(&observed, &current_record, &proof, keep, SystemTime::now())
                    else {
                        return Ok(Retention::Review);
                    };
                    if replanned
                        .excess
                        .first()
                        .is_none_or(|v| v.token != file.token)
                        || (!fresh && replanned.loses_reference(&observed, local_day))
                    {
                        return Ok(Retention::Reference);
                    }
                }
            }
            if !still_enabled()
                || token(&checks, &regular(&checks)?)? != inspection_seal
                || token(&receipt, &regular(&receipt)?)? != seal
            {
                return Ok(Retention::Review);
            }
            let current = self.list()?;
            if daily(&current)
                .map(|f| f.token.as_str())
                .collect::<BTreeSet<_>>()
                != expected
                || Receipt::read(self.path())? != current_record
                || self.inspection_hold(&current).is_some()
                || !unchanged(protected)?
                || !unchanged(file)?
            {
                return Ok(Retention::Review);
            }
            expected.remove(file.token.as_str());
            fs::remove_file(&file.path)?;
        }
        Ok(if daily(&self.list()?).count() <= keep {
            Retention::Satisfied
        } else {
            Retention::Pending
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::portability::PreparedArchive;

    #[test]
    fn prepared_receipt_needs_the_verified_target_and_current_membership() {
        let root = std::env::temp_dir().join(format!("retention-{}", Uuid::new_v4()));
        let b = BackupDirectory::open(root.clone()).unwrap();
        let bytes = include_bytes!("../profiles/tests/fixtures/vault-0.1.0.vault");
        let old = root.join(format!("daily-{}.vault", Uuid::new_v4()));
        fs::write(&old, bytes).unwrap();
        let file = format!(
            "daily-2026-12-19-{}-{}.vault",
            "a".repeat(64),
            Uuid::new_v4()
        );
        let temporary = root.join("backup.partial");
        let current = root.join(&file);
        fs::write(&temporary, bytes).unwrap();
        let mut input = DigestReader(File::open(&temporary).unwrap(), Sha256::new());
        PreparedArchive::prepare(&mut input, &root).unwrap();
        drop(input.0);
        Receipt::stage(&root, &file, &temporary, input.1).unwrap();
        let reopen = || BackupDirectory::open(root.clone()).unwrap();
        // Simulate exit before rename with two older daily entries.
        let other = root.join(format!("daily-{}.vault", Uuid::new_v4()));
        fs::write(&other, bytes).unwrap();
        assert_eq!(reopen().prune_daily(1).unwrap(), Retention::Review);
        fs::rename(&temporary, &current).unwrap();
        assert_eq!(reopen().prune_daily(1).unwrap(), Retention::Review);
        fs::remove_file(other).unwrap();
        assert_eq!(reopen().prune_daily(1).unwrap(), Retention::Satisfied);
        assert!(Receipt::read(&root).unwrap().prepared.is_none());
        assert!(!old.exists());
        assert_eq!(fs::read(current).unwrap(), bytes);
        assert_eq!(b.list().unwrap().len(), 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn interrupted_daily_pruning_resumes_with_a_new_inventory() {
        use std::os::windows::fs::OpenOptionsExt;
        for rank in [0, 1, 2] {
            let root = std::env::temp_dir().join(format!("retention-{}", Uuid::new_v4()));
            let b = BackupDirectory::open(root.clone()).unwrap();
            let bytes = include_bytes!("../profiles/tests/fixtures/vault-0.1.0.vault");
            let mut old = Vec::new();
            for i in 0..3 {
                let p = root.join(format!("daily-{}.vault", Uuid::new_v4()));
                fs::write(&p, bytes).unwrap();
                File::options()
                    .write(true)
                    .open(&p)
                    .unwrap()
                    .set_modified(UNIX_EPOCH + std::time::Duration::from_secs(1700000000 + i))
                    .unwrap();
                old.push(p);
            }
            let lock = File::options()
                .read(true)
                .share_mode(1)
                .open(&old[rank])
                .unwrap();
            let name = format!(
                "daily-2026-12-20-{}-{}.vault",
                "a".repeat(64),
                Uuid::new_v4()
            );
            let tmp = root.join("backup.partial");
            let fresh = root.join(&name);
            fs::write(&tmp, bytes).unwrap();
            let mut input = DigestReader(File::open(&tmp).unwrap(), Sha256::new());
            PreparedArchive::prepare(&mut input, &root).unwrap();
            drop(input.0);
            let receipt = Receipt::stage(&root, &name, &tmp, input.1).unwrap();
            fs::rename(tmp, &fresh).unwrap();
            receipt.confirm(&fresh).unwrap();
            assert!(b.prune_daily(1).is_err());
            for (i, p) in old.iter().enumerate() {
                assert_eq!(p.exists(), i >= rank)
            }
            drop(lock);
            let b = BackupDirectory::open(root.clone()).unwrap();
            assert_eq!(b.prune_daily(1).unwrap(), Retention::Satisfied);
            assert_eq!(fs::read(fresh).unwrap(), bytes);
            assert_eq!(b.list().unwrap().len(), 1);
            fs::remove_dir_all(root).unwrap();
        }
    }

    #[test]
    fn failed_receipt_transitions_require_fresh_barriers() {
        let root = std::env::temp_dir().join(format!("retention-{}", Uuid::new_v4()));
        let b = BackupDirectory::open(root.clone()).unwrap();
        let bytes = include_bytes!("../profiles/tests/fixtures/vault-0.1.0.vault");
        let publish = |fail: bool| {
            let tmp = root.join("backup.partial");
            let name = format!("daily-{}.vault", Uuid::new_v4());
            let path = root.join(&name);
            fs::write(&tmp, bytes).unwrap();
            let mut reader = DigestReader(File::open(&tmp).unwrap(), Sha256::new());
            PreparedArchive::prepare(&mut reader, &root).unwrap();
            drop(reader.0);
            let staged = Receipt::stage(&root, &name, &tmp, reader.1);
            fs::rename(tmp, &path).unwrap();
            if fail {
                FAIL_SYNC.set(Some(root.join(RECORD)))
            }
            (path, staged.and_then(|r| r.confirm(&root.join(name))))
        };
        NO_SPACE.set(true);
        let (legacy, result) = publish(false);
        assert_eq!(result.unwrap_err().kind(), io::ErrorKind::StorageFull);
        NO_SPACE.set(false);
        let (a, result) = publish(false);
        result.unwrap();
        let initial = Receipt::read(&root).unwrap().confirmed;
        let (c, result) = publish(true);
        assert!(result.is_err());
        assert_eq!(Receipt::read(&root).unwrap().previous, initial);
        assert!(b.prune_daily(1).is_err());
        FAIL_SYNC.set(Some(c.clone()));
        let reopened = BackupDirectory::open(root.clone()).unwrap();
        assert!(reopened.prune_daily(1).is_err());
        assert!(a.exists() && legacy.exists());
        FAIL_SYNC.set(None);
        assert_eq!(reopened.prune_daily(1).unwrap(), Retention::Satisfied);
        assert_eq!(fs::read(c).unwrap(), bytes);
        assert!(!a.exists() && !legacy.exists());
        fs::remove_dir_all(root).unwrap();
    }
}
