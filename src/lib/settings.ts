// Reader, editor and launch preferences. Stored in state.json under
// `settings`; a missing or malformed value falls back to its default, so an
// old or hand-edited state file can never break the layout.

export type ReaderFont = "sans" | "serif" | "mono";

export interface Settings {
  readerFont: ReaderFont;
  /** Reader text size in px, before zoom. */
  readerSize: number;
  lineHeight: number;
  /** Text spans the whole pane instead of a centered column. */
  fullWidth: boolean;
  /** Column width in px, before zoom (ignored when fullWidth). */
  readerWidth: number;
  /** Wrap long lines in code blocks instead of scrolling them. */
  wrapCode: boolean;
  /** Editor text size in px, before zoom. */
  editorSize: number;
  lineNumbers: boolean;
  /** Reopen the tabs that were open at quit. */
  restoreTabs: boolean;
  /** Check GitHub for a new release once a day. The menu item works either way. */
  autoUpdate: boolean;
}

export const LIMITS = {
  readerSize: { min: 12, max: 28, step: 1 },
  lineHeight: { min: 1.3, max: 2.2, step: 0.1 },
  readerWidth: { min: 560, max: 1400, step: 20 },
  editorSize: { min: 10, max: 24, step: 0.5 },
} as const;

export const DEFAULTS: Settings = {
  readerFont: "sans",
  readerSize: 16,
  lineHeight: 1.7,
  fullWidth: false,
  readerWidth: 820,
  wrapCode: false,
  editorSize: 13.5,
  lineNumbers: true,
  restoreTabs: true,
  autoUpdate: true,
};

export const FONT_STACKS: Record<ReaderFont, string> = {
  sans: "var(--font-doc)",
  serif: 'ui-serif, "New York", Charter, "Iowan Old Style", Georgia, Cambria, serif',
  mono: "var(--font-mono)",
};

type Limited = keyof typeof LIMITS;

function num(v: unknown, key: Limited): number {
  const { min, max } = LIMITS[key];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : DEFAULTS[key];
}

// A hand-edited "false" is truthy; only a real boolean counts.
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

export function normalizeSettings(raw: unknown): Settings {
  const s = (raw !== null && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const font = s.readerFont as ReaderFont;
  return {
    readerFont: typeof font === "string" && Object.hasOwn(FONT_STACKS, font) ? font : DEFAULTS.readerFont,
    readerSize: num(s.readerSize, "readerSize"),
    lineHeight: num(s.lineHeight, "lineHeight"),
    fullWidth: bool(s.fullWidth, DEFAULTS.fullWidth),
    readerWidth: num(s.readerWidth, "readerWidth"),
    wrapCode: bool(s.wrapCode, DEFAULTS.wrapCode),
    editorSize: num(s.editorSize, "editorSize"),
    lineNumbers: bool(s.lineNumbers, DEFAULTS.lineNumbers),
    restoreTabs: bool(s.restoreTabs, DEFAULTS.restoreTabs),
    autoUpdate: bool(s.autoUpdate, DEFAULTS.autoUpdate),
  };
}

/** Custom properties set on the document root. Zoom is applied in CSS. */
export function cssVars(s: Settings): Record<string, string> {
  return {
    "--reader-font": FONT_STACKS[s.readerFont],
    "--reader-size": `${s.readerSize}px`,
    "--reader-line": String(s.lineHeight),
    "--reader-width": `${s.readerWidth}px`,
    "--editor-size": `${s.editorSize}px`,
  };
}

/** Apply settings to the page: CSS variables plus on/off attributes. */
export function applySettings(s: Settings, root: HTMLElement = document.documentElement) {
  for (const [k, v] of Object.entries(cssVars(s))) root.style.setProperty(k, v);
  root.toggleAttribute("data-reader-wide", s.fullWidth);
  root.toggleAttribute("data-wrap-code", s.wrapCode);
  root.toggleAttribute("data-no-line-numbers", !s.lineNumbers);
}
