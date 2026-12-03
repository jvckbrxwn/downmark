pub mod files;
mod menu;
pub mod open;
pub mod render;
pub mod state;
mod watcher;

use std::path::{Path, PathBuf};

use tauri::{Emitter, Manager};

const ASSET_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "avif", "heic", "tif", "tiff",
    "mp4", "webm", "mov", "mp3", "ogg", "wav",
];

#[tauri::command]
async fn render_markdown(source: String) -> render::Rendered {
    render::render(&source)
}

#[tauri::command]
async fn highlight_css(dark: bool) -> String {
    render::highlight_css(dark)
}

#[tauri::command]
async fn read_file(path: String) -> Result<files::FileData, String> {
    files::read_file(&path)
}

#[tauri::command]
async fn write_file(
    path: String,
    content: String,
    eol: files::Eol,
    bom: bool,
) -> Result<(), String> {
    files::write_file(&path, &content, eol, bom)
}

#[tauri::command]
async fn list_dir(path: String) -> Result<Vec<files::Entry>, String> {
    files::list_dir(&path)
}

#[tauri::command]
fn path_exists(path: String) -> bool {
    Path::new(&path).exists()
}

/// Lets the webview load these local media files through the asset protocol.
/// Only media extensions are accepted, so a document cannot pull in arbitrary
/// files.
#[tauri::command]
fn allow_assets(app: tauri::AppHandle, paths: Vec<String>) {
    let scope = app.asset_protocol_scope();
    for p in paths {
        let path = PathBuf::from(&p);
        let ok = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| ASSET_EXTENSIONS.iter().any(|a| a.eq_ignore_ascii_case(e)))
            .unwrap_or(false);
        if ok && path.is_file() {
            let _ = scope.allow_file(&path);
        }
    }
}

fn state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join(state::FILE_NAME))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn load_state(app: tauri::AppHandle) -> serde_json::Value {
    state_path(&app)
        .map(|p| state::load_from(&p))
        .unwrap_or(serde_json::Value::Null)
}

#[tauri::command]
async fn save_state(app: tauri::AppHandle, value: serde_json::Value) -> Result<(), String> {
    state::save_to(&state_path(&app)?, &value)
}

#[tauri::command]
fn print_page(webview: tauri::Webview) -> Result<(), String> {
    webview.print().map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // Must be the first plugin: a second launch hands its files over and
    // exits here, before anything else starts.
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
        open::deliver(app, open::file_args(&argv, Path::new(&cwd)));
        open::focus_main(app);
    }));

    builder
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["mermaid"])
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(watcher::WatcherState::default())
        .manage(open::Opened::default())
        .invoke_handler(tauri::generate_handler![
            render_markdown,
            highlight_css,
            read_file,
            write_file,
            list_dir,
            path_exists,
            allow_assets,
            load_state,
            save_state,
            print_page,
            quit_app,
            watcher::watch_file,
            watcher::unwatch_file,
            open::take_opened_files,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            app.set_menu(menu::build(&handle)?)?;
            app.on_menu_event(|app, event| {
                let _ = app.emit("menu", event.id().as_ref());
            });

            let argv: Vec<String> = std::env::args().collect();
            let cwd = std::env::current_dir().unwrap_or_default();
            open::deliver(&handle, open::file_args(&argv, &cwd));

            // Closing the window goes through the frontend so unsaved
            // changes get a prompt; it calls `quit_app` when it is safe.
            if let Some(window) = app.get_webview_window("main") {
                let h = handle.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = h.emit("close-requested", ());
                    }
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Downmark")
        .run(|app, event| match event {
            // Dock "Quit", logout, etc. `app.exit(0)` from quit_app carries a
            // code and passes straight through.
            tauri::RunEvent::ExitRequested { code: None, api, .. } => {
                api.prevent_exit();
                let _ = app.emit("close-requested", ());
            }
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Opened { urls } => {
                let paths = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .filter(|p| files::is_text_file(p))
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect();
                open::deliver(app, paths);
            }
            _ => {}
        });
}
