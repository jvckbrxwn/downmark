//! Live reload: emits `file-changed { path }` when an open file changes on disk.
//!
//! Adapted from MDHero (https://github.com/vaibhav-kakde-in/mdhero,
//! src-tauri/src/watcher.rs), MIT License, Copyright (c) Vaibhav Kakde.
//!
//! Each file's parent directory is watched (not the file itself) so atomic
//! saves — write a temp file, rename over the original — are still seen.
//! Directories are reference counted across open tabs.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, DebouncedEventBatch, Debouncer};
use tauri::{AppHandle, Emitter, Manager};

/// Which files are watched (keyed by canonical path, valued by the path the
/// frontend gave us) and how many of them share each parent directory.
#[derive(Default)]
pub struct WatchSet {
    files: HashMap<PathBuf, String>,
    dirs: HashMap<PathBuf, usize>,
}

impl WatchSet {
    /// Returns the directory to start watching if this is its first file.
    pub fn add(&mut self, key: PathBuf, original: String) -> Option<PathBuf> {
        let dir = key.parent()?.to_path_buf();
        if self.files.insert(key, original).is_some() {
            return None;
        }
        let count = self.dirs.entry(dir.clone()).or_insert(0);
        *count += 1;
        (*count == 1).then_some(dir)
    }

    /// Returns the directory to stop watching if this was its last file.
    pub fn remove(&mut self, key: &Path) -> Option<PathBuf> {
        self.files.remove(key)?;
        let dir = key.parent()?.to_path_buf();
        let count = self.dirs.get_mut(&dir)?;
        *count -= 1;
        if *count == 0 {
            self.dirs.remove(&dir);
            Some(dir)
        } else {
            None
        }
    }

    pub fn original(&self, key: &Path) -> Option<&String> {
        self.files.get(key)
    }

    pub fn all(&self) -> HashSet<String> {
        self.files.values().cloned().collect()
    }

    pub fn is_empty(&self) -> bool {
        self.files.is_empty()
    }
}

/// Canonical form used as the key: FSEvents reports resolved paths
/// (`/private/tmp/…` for `/tmp/…`). A file that does not exist yet keeps
/// its parent canonicalized.
fn key_for(path: &str) -> PathBuf {
    let p = PathBuf::from(path);
    if let Ok(c) = p.canonicalize() {
        return c;
    }
    match (p.parent().and_then(|d| d.canonicalize().ok()), p.file_name()) {
        (Some(dir), Some(name)) => dir.join(name),
        _ => p,
    }
}

#[derive(Default)]
pub struct WatcherState {
    debouncer: Mutex<Option<Debouncer<RecommendedWatcher>>>,
    set: Arc<Mutex<WatchSet>>,
}

fn emit_changed(app: &AppHandle, path: &str) {
    let _ = app.emit("file-changed", serde_json::json!({ "path": path }));
}

fn make_debouncer(
    app: &AppHandle,
    set: Arc<Mutex<WatchSet>>,
) -> Result<Debouncer<RecommendedWatcher>, String> {
    let app = app.clone();
    new_debouncer(Duration::from_millis(300), move |res: DebounceEventResult| {
        let Ok(set) = set.lock() else { return };
        match res {
            Ok(DebouncedEventBatch::Events(events)) => {
                let hits: HashSet<&String> =
                    events.iter().filter_map(|e| set.original(&e.path)).collect();
                for path in hits {
                    emit_changed(&app, path);
                }
            }
            // Events were lost (or a batch kind this version doesn't know):
            // let every open tab re-check its file.
            Ok(_) => {
                for path in set.all() {
                    emit_changed(&app, &path);
                }
            }
            Err(e) => eprintln!("watch error: {e:?}"),
        }
    })
    .map_err(|e| format!("Could not start the file watcher: {e}"))
}

#[tauri::command]
pub fn watch_file(app: AppHandle, path: String) -> Result<(), String> {
    let state = app.state::<WatcherState>();
    let mut debouncer = state.debouncer.lock().map_err(|e| e.to_string())?;
    let key = key_for(&path);
    let new_dir = state
        .set
        .lock()
        .map_err(|e| e.to_string())?
        .add(key.clone(), path);
    if let Some(dir) = new_dir {
        if debouncer.is_none() {
            *debouncer = Some(make_debouncer(&app, Arc::clone(&state.set))?);
        }
        if let Some(d) = debouncer.as_mut() {
            if let Err(e) = d.watcher().watch(&dir, RecursiveMode::NonRecursive) {
                if let Ok(mut set) = state.set.lock() {
                    set.remove(&key);
                }
                return Err(format!("Could not watch {}: {e}", dir.display()));
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub fn unwatch_file(app: AppHandle, path: String) -> Result<(), String> {
    let state = app.state::<WatcherState>();
    let mut debouncer = state.debouncer.lock().map_err(|e| e.to_string())?;
    let (gone_dir, empty) = {
        let mut set = state.set.lock().map_err(|e| e.to_string())?;
        let gone = set.remove(&key_for(&path));
        (gone, set.is_empty())
    };
    if let (Some(dir), Some(d)) = (gone_dir, debouncer.as_mut()) {
        let _ = d.watcher().unwatch(&dir);
    }
    if empty {
        // Drops the watcher thread and OS handles until a file is opened again.
        *debouncer = None;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(s: &str) -> PathBuf {
        PathBuf::from(s)
    }

    #[test]
    fn directory_is_watched_while_any_of_its_files_is() {
        let mut set = WatchSet::default();
        assert_eq!(set.add(p("/d/a.md"), "/d/a.md".into()), Some(p("/d")));
        assert_eq!(set.add(p("/d/b.md"), "/d/b.md".into()), None);
        assert_eq!(set.remove(&p("/d/a.md")), None);
        assert_eq!(set.remove(&p("/d/b.md")), Some(p("/d")));
        assert!(set.is_empty());
    }

    #[test]
    fn adding_twice_and_removing_unknown_are_no_ops() {
        let mut set = WatchSet::default();
        assert_eq!(set.add(p("/d/a.md"), "a".into()), Some(p("/d")));
        assert_eq!(set.add(p("/d/a.md"), "a".into()), None);
        assert_eq!(set.remove(&p("/d/zzz.md")), None);
        assert_eq!(set.remove(&p("/d/a.md")), Some(p("/d")));
        assert_eq!(set.remove(&p("/d/a.md")), None);
    }

    #[test]
    fn events_map_back_to_the_path_the_frontend_used() {
        let mut set = WatchSet::default();
        set.add(p("/private/tmp/a.md"), "/tmp/a.md".into());
        assert_eq!(set.original(&p("/private/tmp/a.md")), Some(&"/tmp/a.md".to_string()));
        assert_eq!(set.original(&p("/private/tmp/other.md")), None);
    }

    #[test]
    fn key_resolves_symlinked_parents() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("x.md");
        std::fs::write(&file, "x").unwrap();
        assert_eq!(key_for(file.to_str().unwrap()), file.canonicalize().unwrap());
        let missing = dir.path().join("new.md");
        assert_eq!(
            key_for(missing.to_str().unwrap()),
            dir.path().canonicalize().unwrap().join("new.md")
        );
    }
}
