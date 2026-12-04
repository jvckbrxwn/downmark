// Light/dark: follows the OS unless overridden. Syntax-highlight CSS comes
// from Rust (syntect themes) and is fetched once per theme.

import { api } from "./api";
import { app, persistSoon, type Theme } from "./store.svelte";

const mq = window.matchMedia("(prefers-color-scheme: dark)");
export const look = $state({ dark: mq.matches });

const styles = new Map<boolean, HTMLStyleElement>();

async function ensureHighlightCss(dark: boolean) {
  for (const [d, el] of styles) el.disabled = d !== dark;
  if (styles.has(dark)) return;
  const el = document.createElement("style");
  el.dataset.highlight = dark ? "dark" : "light";
  styles.set(dark, el);
  el.textContent = await api.highlightCss(dark).catch(() => "");
  document.head.appendChild(el);
  for (const [d, s] of styles) s.disabled = d !== look.dark;
}

export function applyTheme() {
  const dark = app.theme === "dark" || (app.theme === "system" && mq.matches);
  look.dark = dark;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  void ensureHighlightCss(dark);
}

export function toggleTheme() {
  app.theme = look.dark ? "light" : "dark";
  applyTheme();
  persistSoon();
}

export function setTheme(theme: Theme) {
  app.theme = theme;
  applyTheme();
  persistSoon();
}

mq.addEventListener("change", applyTheme);
