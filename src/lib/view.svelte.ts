// State shared between the panes of the active tab: outline, scroll
// position, the mounted preview element and editor.

import type { Heading } from "./api";
import { blockForLine, collectBlocks, lineAtTop, scrollToLine, type Block } from "./scrollsync";

export interface EditorControl {
  scrollToLine(line: number): void;
  topLine(): number;
  focus(): void;
  undo(): void;
  redo(): void;
  openSearch(): void;
  hasFocus(): boolean;
}

export const view = $state({
  toc: [] as Heading[],
  activeHeading: "",
  /** Bumped after every preview render (find re-runs on it). */
  renderSeq: 0,
  /** Which pane the user is driving in split mode. */
  driver: "preview" as "preview" | "editor",
});

let previewEl: HTMLElement | null = null;
let blocks: Block[] = [];
let editor: EditorControl | null = null;

export function setPreview(el: HTMLElement | null) {
  previewEl = el;
  blocks = [];
}
export const getPreview = () => previewEl;
export const getArticle = () => previewEl?.querySelector<HTMLElement>("article") ?? null;

export function refreshBlocks() {
  const art = getArticle();
  blocks = art ? collectBlocks(art) : [];
}

export function setEditor(e: EditorControl | null) {
  editor = e;
}
export const getEditor = () => editor;

export function previewScrollToLine(line: number) {
  if (previewEl) scrollToLine(previewEl, blocks, line);
}

export function previewTopLine(): number {
  return previewEl ? lineAtTop(previewEl, blocks) : 1;
}

let headingLockUntil = 0;

export function updateActiveHeading(line: number) {
  // A click in the outline wins over the scroll it causes (the last headings
  // of a short page can't reach the top of the viewport).
  if (Date.now() < headingLockUntil) return;
  let id = "";
  for (const h of view.toc) {
    if (h.line <= line + 0.5) id = h.id;
    else break;
  }
  view.activeHeading = id;
}

export function jumpToHeading(h: Heading) {
  const art = getArticle();
  const el = art?.querySelector<HTMLElement>(`#${CSS.escape(h.id)}`);
  if (previewEl && el) {
    const top = el.getBoundingClientRect().top - previewEl.getBoundingClientRect().top;
    previewEl.scrollTo({ top: previewEl.scrollTop + top - 12, behavior: "smooth" });
  }
  if (editor) {
    editor.scrollToLine(h.line);
  }
  view.activeHeading = h.id;
  headingLockUntil = Date.now() + 900;
}

export function hasBlockFor(line: number): boolean {
  return blockForLine(blocks, line) !== null;
}
