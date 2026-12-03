# Downmark — design

Date: 2026-12-03
Status: approved (user asked for minimal questions; decisions below made on their behalf)

## Goal

A small, fast, low-RAM Markdown reader + editor for macOS and Windows, written
in Rust (Tauri 2, no Electron), released publicly. Feature reference: MDHero
(MIT, github.com/vaibhav-kakde-in/mdhero) — we borrow its proven patterns
(directory watcher, OS "open file" buffering, close guard, release CI with
notarization) but render Markdown in Rust instead of JS.

## Decisions

| Topic | Decision |
|---|---|
| Shell | Tauri 2, OS webview (WKWebView / WebView2) |
| Rendering | Rust: `comrak` (GFM, footnotes, task lists, alerts, front matter, math syntax, sourcepos) + `syntect` (class-based highlighting) + `ammonia` (sanitize) |
| UI | Svelte 5 + Vite + TypeScript, thin |
| Editor | CodeMirror 6, lazy-loaded on first Edit/Split |
| Math / diagrams | KaTeX / Mermaid, lazy-loaded only when the document contains them |
| Persistence | `state.json` in app config dir via Rust commands (settings, session tabs, recent files, pinned folders) |
| Name / ID | Downmark, `uk.stko.downmark` |
| Platforms | macOS universal (.dmg), Windows x64 + arm64 (NSIS .exe + .msi) |
| Signing | macOS Developer ID + notarization in CI (secrets); Windows unsigned for now |
| Updates | `tauri-plugin-updater`, GitHub Releases `latest.json` |

## RAM budget

The user asked for low memory use. Rules:

- No JS markdown parser; Rust renders HTML.
- Mermaid (~3 MB JS), KaTeX, and CodeMirror are dynamic imports, loaded only when needed.
- Only the active tab's preview DOM exists. Inactive tabs keep source text and
  editor state, not DOM.
- `syntect` syntax/theme sets load lazily once (`OnceLock`).
- Target: total footprint (all app + WebKit processes) under ~150 MB with a
  typical document open on macOS. Measured before release.

## Features (v1)

- **Open**: File > Open, drag-drop, Finder/Explorer "Open With" + double-click
  (file associations for md/markdown/mdown/mkd), CLI arg, relative `.md` links
  inside a document open in a new tab.
- **Modes**: View / Split / Edit per tab (Cmd/Ctrl+E cycles). Split = editor +
  live preview (debounced ~120 ms) with scroll sync via `data-sourcepos`.
- **Editing**: CodeMirror 6 with Markdown syntax, line numbers, undo/redo,
  Save (Cmd/Ctrl+S), Save As, New. Dirty marker on tabs. Close/quit guard for
  unsaved changes. Line endings (LF/CRLF) and UTF-8 BOM preserved on save.
- **Live reload**: directory watcher (survives atomic saves). Clean tab reloads
  silently; dirty tab shows a "changed on disk — reload?" bar.
- **Tabs**: Cmd/Ctrl+T new, Cmd/Ctrl+W close, Cmd/Ctrl+1..9 switch, session
  restored on launch.
- **Sidebar** (toggle Cmd/Ctrl+\\): Outline (TOC from Rust, click to jump,
  current heading highlighted), Files (pinned folders, lazy tree of md files),
  Recent (last 20 files).
- **Find**: Cmd/Ctrl+F. In View mode a custom find bar (CSS Highlight API,
  next/prev, count). In Edit/Split mode CodeMirror's search panel.
- **Rendering**: GFM tables, strikethrough, autolinks, task lists, footnotes,
  GitHub alerts (`> [!NOTE]`), heading anchors, front matter hidden, code
  highlighting with copy button, KaTeX (`$..$`, `$$..$$`, ```` ```math ````),
  Mermaid code blocks, local images (asset protocol, scoped to the document's
  folder), external links open in the system browser.
- **Look**: light/dark following OS (override in settings), readable typography,
  zoom Cmd/Ctrl +/−/0.
- **Print / PDF**: Cmd/Ctrl+P via the native print dialog; print stylesheet
  shows only the rendered document.
- **Updates**: check on launch (at most once per 24 h), prompt to install.

Out of scope for v1: Quick Look extension, Marp slides, AI lookup, i18n,
GitHub URL / paste mode, Linux packages.

## Architecture

```
src-tauri/src/
  main.rs        entry
  lib.rs         builder, plugins, setup, RunEvent::Opened
  render.rs      comrak + syntect + ammonia → {html, toc}   (pure, unit tested)
  files.rs       read/write (BOM, CRLF), list_dir, path helpers (unit tested)
  watcher.rs     WatchSet + notify debouncer → "file-changed" event (from MDHero, MIT)
  state.rs       load/save state.json (unit tested)
  open.rs        buffered OS open-file paths, single-instance on Windows
  menu.rs        native menu → "menu" event to frontend
src/
  main.ts, App.svelte
  lib/api.ts         typed invoke/listen wrappers
  lib/store.svelte.ts tabs, settings, session (Svelte runes)
  lib/preview.ts     post-render: KaTeX, Mermaid, images, links, copy buttons
  lib/editor.ts      CodeMirror setup (lazy)
  lib/scrollsync.ts  sourcepos ↔ editor line mapping
  lib/find.ts        View-mode find (CSS Highlight API)
  components/        Toolbar, TabBar, Sidebar (Outline/Files/Recent), Preview,
                     EditorPane, FindBar, ReloadBar, Empty
```

Data flow: open → Rust `read_file` → tab {path, text, savedText, eol, bom} →
Rust `render_markdown(text)` → `{html, toc}` → Preview sets innerHTML →
`preview.ts` enhances. Edits → debounce → render again. Save → Rust
`write_file` (restores EOL/BOM) → watcher echo ignored because disk == saved.

## Error handling

Rust commands return `Result<T, String>` with user-readable messages (non-UTF-8
file, missing file, permission). Frontend shows them in a dismissible banner.
Mermaid/KaTeX errors render inline in place of the block, never break the page.

## Security

Raw HTML in Markdown is allowed but sanitized by `ammonia` (no scripts, event
handlers, iframes, forms). Strict CSP. Asset protocol scope grows only by the
opened documents' folders. `read_file`/`write_file` accept text/markdown
extensions only.

## Testing

- `cargo test`: render (GFM features, sourcepos, toc, sanitization, mermaid/math
  passthrough), files (BOM/CRLF round-trip), watcher WatchSet, state.
- `vitest`: scroll-sync mapping, find.
- Manual/visual: build the .app, open fixtures, screenshot each mode, measure RAM.

## Release

GitHub Actions on tag `v*`: macOS universal (Developer ID sign + notarize +
staple dmg), Windows x64/arm64; updater artifacts signed with a Tauri minisign
key; draft release published only when every asset is present (MDHero pattern).
