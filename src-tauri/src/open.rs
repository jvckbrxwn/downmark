//! Files the OS asks us to open: launch arguments, macOS "Open With" /
//! double-click (`RunEvent::Opened`), and on Windows/Linux a second launch
//! handing its arguments to the running instance.
//!
//! Paths that arrive before the frontend is listening are buffered; the
//! frontend drains them with `take_opened_files` once, and from then on they
//! are pushed as `open-files` events.

use std::path::Path;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};

use crate::files::is_text_file;

#[derive(Default)]
pub struct Opened {
    inner: Mutex<(bool, Vec<String>)>,
}

pub fn deliver(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    let Some(state) = app.try_state::<Opened>() else { return };
    let Ok(mut inner) = state.inner.lock() else { return };
    if inner.0 {
        drop(inner);
        let _ = app.emit("open-files", paths);
        focus_main(app);
    } else {
        inner.1.extend(paths);
    }
}

pub fn focus_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[tauri::command]
pub fn take_opened_files(state: tauri::State<'_, Opened>) -> Vec<String> {
    let mut inner = state.inner.lock().unwrap_or_else(|e| e.into_inner());
    inner.0 = true;
    std::mem::take(&mut inner.1)
}

/// Text files named on a command line. `argv[0]` is the executable; flags
/// (including macOS `-psn_…`) are skipped; relative paths resolve against the
/// launching process's working directory.
pub fn file_args(argv: &[String], cwd: &Path) -> Vec<String> {
    argv.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| {
            let p = Path::new(a);
            if p.is_absolute() {
                p.to_path_buf()
            } else {
                cwd.join(p)
            }
        })
        .filter(|p| is_text_file(p))
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn skips_executable_flags_and_non_text() {
        let cwd = Path::new("/work");
        let argv = s(&["downmark", "-psn_0_123", "--verbose", "notes.md", "/abs/b.markdown", "pic.png"]);
        assert_eq!(
            file_args(&argv, cwd),
            vec![
                Path::new("/work").join("notes.md").to_string_lossy().into_owned(),
                "/abs/b.markdown".to_string(),
            ]
        );
    }

    #[test]
    fn no_arguments_means_no_files() {
        assert!(file_args(&s(&["downmark"]), Path::new("/")).is_empty());
    }
}
