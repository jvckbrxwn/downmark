//! Native menu. Every custom item emits `menu` with its id; the frontend
//! decides what to do. Clipboard items stay predefined so the webview keeps
//! native copy/paste.

use tauri::menu::{
    AboutMetadata, Menu, MenuItem, PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Runtime};

fn item<R: Runtime>(
    app: &AppHandle<R>,
    id: &str,
    text: &str,
    accel: Option<&str>,
) -> tauri::Result<MenuItem<R>> {
    MenuItem::with_id(app, id, text, true, accel)
}

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let about = AboutMetadata {
        name: Some("Downmark".into()),
        version: Some(app.package_info().version.to_string()),
        copyright: Some("© 2026 Stanislav Kokoshko · MIT License".into()),
        ..Default::default()
    };

    let file = SubmenuBuilder::new(app, "File")
        .item(&item(app, "new", "New", Some("CmdOrCtrl+N"))?)
        .item(&item(app, "open", "Open…", Some("CmdOrCtrl+O"))?)
        .item(&item(app, "open_folder", "Open Folder…", Some("CmdOrCtrl+Shift+O"))?)
        .separator()
        .item(&item(app, "save", "Save", Some("CmdOrCtrl+S"))?)
        .item(&item(app, "save_as", "Save As…", Some("CmdOrCtrl+Shift+S"))?)
        .item(&item(app, "reveal", "Show in Folder", None)?)
        .separator()
        .item(&item(app, "print", "Print…", Some("CmdOrCtrl+P"))?)
        .separator()
        .item(&item(app, "close_tab", "Close Tab", Some("CmdOrCtrl+W"))?);
    #[cfg(not(target_os = "macos"))]
    let file = file
        .separator()
        .item(&item(app, "settings", "Settings…", Some("Ctrl+,"))?)
        .separator()
        .item(&item(app, "quit", "Exit", Some("Ctrl+Q"))?);
    let file = file.build()?;

    let edit = SubmenuBuilder::new(app, "Edit")
        .item(&item(app, "undo", "Undo", Some("CmdOrCtrl+Z"))?)
        .item(&item(app, "redo", "Redo", Some("CmdOrCtrl+Shift+Z"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .separator()
        .item(&item(app, "find", "Find…", Some("CmdOrCtrl+F"))?)
        .build()?;

    let view = SubmenuBuilder::new(app, "View")
        .item(&item(app, "mode_view", "Reader", Some("CmdOrCtrl+Alt+1"))?)
        .item(&item(app, "mode_split", "Split", Some("CmdOrCtrl+Alt+2"))?)
        .item(&item(app, "mode_edit", "Editor", Some("CmdOrCtrl+Alt+3"))?)
        .item(&item(app, "mode_cycle", "Cycle Mode", Some("CmdOrCtrl+E"))?)
        .separator()
        .item(&item(app, "sidebar", "Toggle Sidebar", Some("CmdOrCtrl+\\"))?)
        .item(&item(app, "full_width", "Toggle Full Width", Some("CmdOrCtrl+Alt+W"))?)
        .item(&item(app, "theme", "Toggle Light / Dark", Some("CmdOrCtrl+Shift+L"))?)
        .separator()
        .item(&item(app, "zoom_in", "Zoom In", Some("CmdOrCtrl+="))?)
        .item(&item(app, "zoom_out", "Zoom Out", Some("CmdOrCtrl+-"))?)
        .item(&item(app, "zoom_reset", "Actual Size", Some("CmdOrCtrl+0"))?)
        .separator()
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .build()?;

    let window = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, None)?)
        .separator()
        .item(&item(app, "next_tab", "Next Tab", Some("Ctrl+Tab"))?)
        .item(&item(app, "prev_tab", "Previous Tab", Some("Ctrl+Shift+Tab"))?)
        .build()?;

    let help = SubmenuBuilder::new(app, "Help")
        .item(&item(app, "website", "Downmark on GitHub", None)?);
    #[cfg(not(target_os = "macos"))]
    let help = help
        .item(&item(app, "check_updates", "Check for Updates…", None)?)
        .separator()
        .item(&PredefinedMenuItem::about(app, Some("About Downmark"), Some(about.clone()))?);
    let help = help.build()?;

    #[cfg(target_os = "macos")]
    {
        let app_menu = SubmenuBuilder::new(app, "Downmark")
            .item(&PredefinedMenuItem::about(app, Some("About Downmark"), Some(about))?)
            .item(&item(app, "check_updates", "Check for Updates…", None)?)
            .separator()
            .item(&item(app, "settings", "Settings…", Some("Cmd+,"))?)
            .separator()
            .item(&PredefinedMenuItem::services(app, None)?)
            .separator()
            .item(&PredefinedMenuItem::hide(app, None)?)
            .item(&PredefinedMenuItem::hide_others(app, None)?)
            .item(&PredefinedMenuItem::show_all(app, None)?)
            .separator()
            .item(&item(app, "quit", "Quit Downmark", Some("CmdOrCtrl+Q"))?)
            .build()?;
        Menu::with_items(app, &[&app_menu, &file, &edit, &view, &window, &help])
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = about;
        Menu::with_items(app, &[&file, &edit, &view, &window, &help])
    }
}
