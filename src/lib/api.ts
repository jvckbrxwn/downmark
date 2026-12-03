// Typed wrappers over the Rust commands and events.
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type Eol = "lf" | "crlf";

export interface Heading {
  level: number;
  text: string;
  id: string;
  line: number;
}

export interface Rendered {
  html: string;
  toc: Heading[];
  hasMath: boolean;
  hasMermaid: boolean;
}

export interface FileData {
  path: string;
  content: string;
  eol: Eol;
  bom: boolean;
}

export interface Entry {
  name: string;
  path: string;
  isDir: boolean;
}

export const api = {
  render: (source: string) => invoke<Rendered>("render_markdown", { source }),
  highlightCss: (dark: boolean) => invoke<string>("highlight_css", { dark }),
  readFile: (path: string) => invoke<FileData>("read_file", { path }),
  writeFile: (path: string, content: string, eol: Eol, bom: boolean) =>
    invoke<void>("write_file", { path, content, eol, bom }),
  listDir: (path: string) => invoke<Entry[]>("list_dir", { path }),
  pathExists: (path: string) => invoke<boolean>("path_exists", { path }),
  allowAssets: (paths: string[]) => invoke<void>("allow_assets", { paths }),
  loadState: () => invoke<unknown>("load_state"),
  saveState: (value: unknown) => invoke<void>("save_state", { value }),
  print: () => invoke<void>("print_page"),
  quit: () => invoke<void>("quit_app"),
  watch: (path: string) => invoke<void>("watch_file", { path }),
  unwatch: (path: string) => invoke<void>("unwatch_file", { path }),
  takeOpenedFiles: () => invoke<string[]>("take_opened_files"),
};

export const on = {
  menu: (cb: (id: string) => void): Promise<UnlistenFn> =>
    listen<string>("menu", (e) => cb(e.payload)),
  fileChanged: (cb: (path: string) => void): Promise<UnlistenFn> =>
    listen<{ path: string }>("file-changed", (e) => cb(e.payload.path)),
  openFiles: (cb: (paths: string[]) => void): Promise<UnlistenFn> =>
    listen<string[]>("open-files", (e) => cb(e.payload)),
  closeRequested: (cb: () => void): Promise<UnlistenFn> =>
    listen("close-requested", () => cb()),
};
