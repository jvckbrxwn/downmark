// App state: tabs, settings, recent files, pinned folders, and the file
// operations that change them. Persisted through Rust's state.json.

import { message, open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { api, type Eol } from "./api";
import { basename, dirname, isTextFile } from "./paths";
import { DEFAULTS, normalizeSettings, type Settings } from "./settings";

export type Mode = "view" | "split" | "edit";
export type Theme = "system" | "light" | "dark";
export type SidebarTab = "outline" | "files" | "recent";

export interface Tab {
  id: number;
  path: string | null;
  text: string;
  saved: string;
  eol: Eol;
  bom: boolean;
  mode: Mode;
  /** Source line at the top of the view, restored on tab switch. */
  line: number;
  /** A dirty tab whose file changed on disk (or vanished). */
  diskConflict: "changed" | "missing" | null;
  /** Heading id to scroll to once the preview has rendered (from a link). */
  anchor: string | null;
}

interface Persisted {
  theme?: Theme;
  zoom?: number;
  sidebarOpen?: boolean;
  sidebarTab?: SidebarTab;
  sidebarWidth?: number;
  splitRatio?: number;
  recent?: string[];
  pinned?: string[];
  tabs?: { path: string; mode: Mode; line?: number }[];
  active?: number;
  lastUpdateCheck?: number;
  settings?: unknown;
}

const MAX_RECENT = 20;
let nextId = 1;

export const app = $state({
  tabs: [] as Tab[],
  activeId: 0,
  theme: "system" as Theme,
  zoom: 1,
  sidebarOpen: true,
  sidebarTab: "outline" as SidebarTab,
  sidebarWidth: 260,
  splitRatio: 0.5,
  recent: [] as string[],
  pinned: [] as string[],
  lastUpdateCheck: 0,
  settings: { ...DEFAULTS } as Settings,
  settingsOpen: false,
  findOpen: false,
  error: null as string | null,
  loaded: false,
});

export const activeTab = (): Tab | undefined => app.tabs.find((t) => t.id === app.activeId);
export const isDirty = (t: Tab) => t.text !== t.saved || (t.path === null && t.text !== "");
export const tabTitle = (t: Tab) => (t.path ? basename(t.path) : "Untitled");

export function showError(e: unknown) {
  app.error = typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
}

// ---------- persistence ----------

export async function loadPersisted(): Promise<Persisted> {
  const raw = (await api.loadState().catch(() => null)) as Persisted | null;
  const s = raw ?? {};
  app.theme = s.theme ?? "system";
  app.zoom = s.zoom ?? 1;
  app.sidebarOpen = s.sidebarOpen ?? true;
  app.sidebarTab = s.sidebarTab ?? "outline";
  app.sidebarWidth = s.sidebarWidth ?? 260;
  app.splitRatio = s.splitRatio ?? 0.5;
  app.recent = s.recent ?? [];
  app.pinned = s.pinned ?? [];
  app.lastUpdateCheck = s.lastUpdateCheck ?? 0;
  app.settings = normalizeSettings(s.settings);
  return s;
}

export function snapshot(): Persisted {
  const saved = app.tabs.filter((t) => t.path);
  const active = saved.findIndex((t) => t.id === app.activeId);
  return {
    theme: app.theme,
    zoom: app.zoom,
    sidebarOpen: app.sidebarOpen,
    sidebarTab: app.sidebarTab,
    sidebarWidth: app.sidebarWidth,
    splitRatio: app.splitRatio,
    recent: app.recent,
    pinned: app.pinned,
    tabs: saved.map((t) => ({ path: t.path!, mode: t.mode, line: Math.floor(t.line) })),
    active: Math.max(0, active),
    lastUpdateCheck: app.lastUpdateCheck,
    settings: { ...app.settings },
  };
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function persistSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api.saveState(snapshot()).catch(() => {}), 400);
}

export async function persistNow() {
  clearTimeout(saveTimer);
  await api.saveState(snapshot()).catch(() => {});
}

// ---------- tabs ----------

function newTab(partial: Partial<Tab>): Tab {
  return {
    id: nextId++,
    path: null,
    text: "",
    saved: "",
    eol: "lf",
    bom: false,
    mode: "view",
    line: 1,
    diskConflict: null,
    anchor: null,
    ...partial,
  };
}

export function newUntitled() {
  const t = newTab({ mode: "edit" });
  app.tabs.push(t);
  app.activeId = t.id;
}

function addRecent(path: string) {
  app.recent = [path, ...app.recent.filter((p) => p !== path)].slice(0, MAX_RECENT);
}

const samePath = (a: string, b: string) =>
  /^[a-zA-Z]:/.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b;

/** Open a file in a tab (or focus the tab that already has it). */
export async function openPath(
  path: string,
  opts: { activate?: boolean; mode?: Mode; line?: number; anchor?: string | null } = {},
): Promise<Tab | null> {
  const existing = app.tabs.find((t) => t.path && samePath(t.path, path));
  if (existing) {
    if (opts.activate !== false) app.activeId = existing.id;
    if (opts.anchor) existing.anchor = opts.anchor;
    return existing;
  }
  try {
    const f = await api.readFile(path);
    // Replace a pristine empty untitled tab instead of stacking a new one.
    const blank = app.tabs.find((t) => t.id === app.activeId && !t.path && t.text === "");
    const t = newTab({
      path: f.path,
      text: f.content,
      saved: f.content,
      eol: f.eol,
      bom: f.bom,
      mode: opts.mode ?? "view",
      line: opts.line ?? 1,
      anchor: opts.anchor ?? null,
    });
    if (blank) app.tabs.splice(app.tabs.indexOf(blank), 1, t);
    else app.tabs.push(t);
    if (opts.activate !== false) app.activeId = t.id;
    addRecent(f.path);
    api.watch(f.path).catch(() => {});
    persistSoon();
    return app.tabs.find((x) => x.id === t.id) ?? null;
  } catch (e) {
    app.recent = app.recent.filter((p) => p !== path);
    showError(e);
    return null;
  }
}

export async function openPaths(paths: string[]) {
  for (const p of paths) {
    if (isTextFile(p)) await openPath(p);
  }
}

export async function openFileDialog() {
  const picked = await openDialog({
    multiple: true,
    filters: [{ name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "mdx", "txt"] }],
  });
  if (!picked) return;
  await openPaths(Array.isArray(picked) ? picked : [picked]);
}

export async function openFolderDialog() {
  const picked = await openDialog({ directory: true, multiple: false });
  if (typeof picked === "string") pinFolder(picked);
}

export function pinFolder(path: string) {
  if (!app.pinned.includes(path)) app.pinned = [...app.pinned, path];
  app.sidebarOpen = true;
  app.sidebarTab = "files";
  persistSoon();
}

export function unpinFolder(path: string) {
  app.pinned = app.pinned.filter((p) => p !== path);
  persistSoon();
}

let prompting = false;

/**
 * Ask what to do with unsaved changes. Returns false if the user cancelled,
 * or if another prompt is already open: repeated ⌘W / ⌘Q presses while a
 * dialog is up must not stack more dialogs for the same tab.
 */
async function resolveUnsaved(t: Tab): Promise<boolean> {
  if (!isDirty(t)) return true;
  if (prompting) return false;
  prompting = true;
  try {
    app.activeId = t.id;
    const answer = await message(`Do you want to save the changes you made to “${tabTitle(t)}”?`, {
      title: "Unsaved changes",
      kind: "warning",
      buttons: { yes: "Save", no: "Don’t Save", cancel: "Cancel" },
    });
    if (answer === "Save" || answer === "Yes") return saveTab(t);
    return answer === "Don’t Save" || answer === "No";
  } finally {
    prompting = false;
  }
}

export async function closeTab(id: number): Promise<boolean> {
  const t = app.tabs.find((x) => x.id === id);
  if (!t) return true;
  if (!(await resolveUnsaved(t))) return false;
  const i = app.tabs.findIndex((x) => x.id === id);
  if (i < 0) return true; // closed meanwhile
  app.tabs.splice(i, 1);
  if (t.path && !app.tabs.some((x) => x.path === t.path)) api.unwatch(t.path).catch(() => {});
  if (app.activeId === id) {
    const next = app.tabs[Math.min(i, app.tabs.length - 1)];
    app.activeId = next ? next.id : 0;
  }
  persistSoon();
  return true;
}

/** Quit flow: every dirty tab gets a prompt; any Cancel aborts. */
export async function confirmQuit(): Promise<boolean> {
  for (const t of [...app.tabs]) {
    if (isDirty(t) && !(await resolveUnsaved(t))) return false;
  }
  await persistNow();
  return true;
}

export function activateOffset(delta: number) {
  if (!app.tabs.length) return;
  const i = app.tabs.findIndex((t) => t.id === app.activeId);
  app.activeId = app.tabs[(i + delta + app.tabs.length) % app.tabs.length].id;
}

export function activateIndex(i: number) {
  const t = i === 8 ? app.tabs[app.tabs.length - 1] : app.tabs[i];
  if (t) app.activeId = t.id;
}

export function moveTab(fromId: number, toId: number) {
  const from = app.tabs.findIndex((t) => t.id === fromId);
  const to = app.tabs.findIndex((t) => t.id === toId);
  if (from < 0 || to < 0 || from === to) return;
  const [t] = app.tabs.splice(from, 1);
  app.tabs.splice(to, 0, t);
  persistSoon();
}

// ---------- saving & reloading ----------

export async function saveTab(t: Tab, forceDialog = false): Promise<boolean> {
  let path = t.path;
  if (!path || forceDialog) {
    const picked = await saveDialog({
      defaultPath: t.path ?? "Untitled.md",
      filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }],
    });
    if (!picked) return false;
    path = /\.[A-Za-z0-9]+$/.test(basename(picked)) ? picked : `${picked}.md`;
  }
  const text = t.text;
  try {
    await api.writeFile(path, text, t.eol, t.bom);
  } catch (e) {
    showError(e);
    return false;
  }
  const live = app.tabs.find((x) => x.id === t.id);
  if (!live) return true;
  if (live.path !== path) {
    if (live.path) api.unwatch(live.path).catch(() => {});
    live.path = path;
    api.watch(path).catch(() => {});
    addRecent(path);
    persistSoon();
  }
  live.saved = text;
  live.diskConflict = null;
  return true;
}

/** Replace a tab's text with what is on disk now. */
export async function reloadTab(t: Tab): Promise<string | null> {
  if (!t.path) return null;
  try {
    const f = await api.readFile(t.path);
    const live = app.tabs.find((x) => x.id === t.id);
    if (!live) return null;
    live.text = f.content;
    live.saved = f.content;
    live.eol = f.eol;
    live.bom = f.bom;
    live.diskConflict = null;
    return f.content;
  } catch (e) {
    showError(e);
    return null;
  }
}

/**
 * A watched file changed. Clean tabs follow the disk; dirty tabs get a
 * conflict banner. Our own saves come back here too and are ignored because
 * the disk then equals `saved`.
 * Returns ids of tabs whose text was replaced (their editor must reset).
 */
export async function onDiskChange(path: string): Promise<number[]> {
  const changed: number[] = [];
  for (const t of app.tabs.filter((x) => x.path && samePath(x.path, path))) {
    let content: string | null = null;
    let eol: Eol = t.eol;
    let bom = t.bom;
    try {
      const f = await api.readFile(path);
      content = f.content;
      eol = f.eol;
      bom = f.bom;
    } catch {
      content = null;
    }
    const live = app.tabs.find((x) => x.id === t.id);
    if (!live) continue;
    if (content === null) {
      // Deleted or renamed away (an atomic save re-creates it, then we get another event).
      if (!(await api.pathExists(path))) live.diskConflict = "missing";
      continue;
    }
    if (content === live.saved) {
      live.diskConflict = null;
      continue;
    }
    if (!isDirty(live)) {
      live.text = content;
      live.saved = content;
      live.eol = eol;
      live.bom = bom;
      live.diskConflict = null;
      changed.push(live.id);
    } else {
      live.diskConflict = "changed";
    }
  }
  return changed;
}

export function setMode(mode: Mode) {
  const t = activeTab();
  if (t) {
    t.mode = mode;
    persistSoon();
  }
}

export function cycleMode() {
  const t = activeTab();
  if (!t) return;
  const order: Mode[] = ["view", "split", "edit"];
  setMode(order[(order.indexOf(t.mode) + 1) % order.length]);
}

export function folderOf(t: Tab | undefined): string | null {
  return t?.path ? dirname(t.path) : null;
}
