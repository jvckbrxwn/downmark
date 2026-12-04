# Downmark

A small, fast Markdown reader and editor for macOS and Windows. Built with
Rust and [Tauri 2](https://tauri.app): it uses the system webview, not Electron.

- **Rust rendering core.** [comrak](https://github.com/kivikakk/comrak) handles GFM: tables, task lists, footnotes,
  alerts, autolinks, front matter. [syntect](https://github.com/trishume/syntect) highlights code, and
  [ammonia](https://github.com/rust-ammonia/ammonia) sanitizes the HTML.
- **Reader / Split / Editor** per tab, with scroll sync and a CodeMirror 6 editor.
- **Live reload**: open files follow changes on disk, including atomic saves. A dirty tab asks before reloading.
- **Math and diagrams**: KaTeX (`$…$`, `$$…$$`, ```` ```math ````) and Mermaid. Both load only when a document uses them.
- **Outline, folder tree, and recent files** in the sidebar. Tabs are restored on launch.
- Find (⌘F), print / Save as PDF (⌘P), light/dark that follows the OS, zoom, drag and drop, and the `.md` file association.
- **Full width** in one click (top bar button or ⌥⌘W), like Notion.
- **Settings** (⌘,): theme (System / Light / Dark), reader font, text size, line spacing and width, wrapping of long code lines, editor text size and line numbers.
- **Low memory**: about 85 MB in total for a typical document on macOS (app plus WebKit processes).

## Install

Download the latest release from the [Releases page](https://github.com/jvckbrxwn/downmark/releases):

| Platform | File |
|---|---|
| macOS 12+ (Apple Silicon and Intel) | `Downmark_x.y.z_universal.dmg` |
| Windows 10/11 x64 | `Downmark_x.y.z_x64-setup.exe` or `.msi` |
| Windows on ARM | `Downmark_x.y.z_arm64-setup.exe` |

The macOS build is signed with a Developer ID and notarized by Apple. The Windows
builds are not code-signed yet, so SmartScreen may warn on first run. Choose
**More info → Run anyway**.

## Keyboard

| Action | macOS | Windows |
|---|---|---|
| Open / Open folder | ⌘O / ⇧⌘O | Ctrl+O / Ctrl+Shift+O |
| New / Save / Save As | ⌘N / ⌘S / ⇧⌘S | Ctrl+N / Ctrl+S / Ctrl+Shift+S |
| Reader / Split / Editor | ⌥⌘1 / ⌥⌘2 / ⌥⌘3, cycle ⌘E | Ctrl+Alt+1/2/3, cycle Ctrl+E |
| Find | ⌘F | Ctrl+F |
| Tabs | ⌘1…9, ⌃Tab, ⌘W | Ctrl+1…9, Ctrl+Tab, Ctrl+W |
| Sidebar / Theme | ⌘\ / ⇧⌘L | Ctrl+\ / Ctrl+Shift+L |
| Full width | ⌥⌘W | Ctrl+Alt+W |
| Zoom | ⌘= / ⌘- / ⌘0 | Ctrl+= / Ctrl+- / Ctrl+0 |
| Settings | ⌘, | Ctrl+, |
| Print / PDF | ⌘P | Ctrl+P |

## Build from source

Requirements: Rust (stable), Node 22+, pnpm 10.

```sh
pnpm install
pnpm tauri dev                       # run with hot reload
pnpm tauri build                     # release bundle for this machine
```

Tests:

```sh
pnpm test && pnpm check              # frontend (vitest, svelte-check)
cd src-tauri && cargo test --lib     # Rust core
```

## Releasing

Push a tag (`git tag v0.1.0 && git push --tags`). The `Release` workflow builds
every platform, attaches the files to a draft release, and publishes it once all of them are present.

Repository secrets:

| Secret | Purpose |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` (+ `_PASSWORD`, may be empty) | signs auto-update packages |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD` | base64 `.p12` of a *Developer ID Application* certificate |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Name (TEAMID)` |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | notarization (app-specific password) |

Without the Apple secrets, the macOS build is ad-hoc signed.

## Architecture

```
src-tauri/src/   render.rs (comrak+syntect+ammonia), files.rs, watcher.rs,
                 state.rs, open.rs (OS open events), menu.rs, lib.rs
src/             Svelte 5 UI. Preview, CodeMirror editor, outline, file tree, find.
                 Mermaid renders in a hidden, short-lived webview window; its
                 process exits 20 s after the last diagram, returning the memory.
```

## Credits

Inspired by [MDHero](https://github.com/vaibhav-kakde-in/mdhero) (MIT). The file
watcher is adapted from it.

## License

MIT
