// Turns Rust-rendered HTML into the live preview: local images through the
// asset protocol, copy buttons, then KaTeX and Mermaid — each loaded only
// when the document actually uses it.

import { convertFileSrc } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, type Rendered } from "./api";
import { dirname, isLocalSrc, resolvePath } from "./paths";

/** Parse HTML into an inert fragment with local media already resolved, so nothing 404s on swap-in. */
export async function prepare(html: string, docPath: string | null): Promise<DocumentFragment> {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const media = tpl.content.querySelectorAll<HTMLImageElement | HTMLSourceElement>(
    "img[src], video[src], audio[src], source[src]",
  );
  const base = docPath ? dirname(docPath) : null;
  const allow: string[] = [];
  const fixes: [Element, string][] = [];
  media.forEach((el) => {
    const src = el.getAttribute("src") ?? "";
    if (!src || !isLocalSrc(src)) return;
    const abs = src.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(src) || src.startsWith("file:")
      ? resolvePath("", src)
      : base
        ? resolvePath(base, src)
        : null;
    if (!abs) return;
    allow.push(abs);
    fixes.push([el, convertFileSrc(abs)]);
  });
  if (allow.length) await api.allowAssets(allow).catch(() => {});
  for (const [el, url] of fixes) el.setAttribute("src", url);
  addCopyButtons(tpl.content);
  return tpl.content;
}

function addCopyButtons(root: DocumentFragment) {
  root.querySelectorAll("pre").forEach((pre) => {
    const code = pre.querySelector("code");
    if (!code || code.hasAttribute("data-math-style")) return;
    const btn = document.createElement("button");
    btn.className = "copy";
    btn.type = "button";
    btn.title = "Copy";
    btn.setAttribute("aria-label", "Copy code");
    btn.textContent = "Copy";
    pre.appendChild(btn);
  });
}

export function handleCopyClick(e: MouseEvent): boolean {
  const btn = (e.target as HTMLElement).closest("button.copy");
  if (!btn) return false;
  const code = btn.parentElement?.querySelector("code")?.textContent ?? "";
  navigator.clipboard.writeText(code).then(() => {
    btn.textContent = "Copied";
    setTimeout(() => (btn.textContent = "Copy"), 1200);
  });
  return true;
}

let katexMod: Promise<typeof import("katex")> | null = null;
function loadKatex() {
  katexMod ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([k]) => k);
  return katexMod;
}

async function renderMath(root: HTMLElement) {
  const { default: katex } = await loadKatex();
  root.querySelectorAll<HTMLElement>("[data-math-style]").forEach((el) => {
    const display = el.dataset.mathStyle === "display";
    const tex = el.textContent ?? "";
    // ```math blocks arrive as <pre><code data-math-style>; render into the <pre>'s place.
    const target = el.tagName === "CODE" && el.parentElement?.tagName === "PRE" ? el.parentElement : el;
    const out = document.createElement(display ? "div" : "span");
    out.className = display ? "math math-display" : "math math-inline";
    const pos = target.getAttribute("data-sourcepos") ?? el.getAttribute("data-sourcepos");
    if (pos) out.setAttribute("data-sourcepos", pos);
    try {
      katex.render(tex, out, { displayMode: display, throwOnError: false, output: "htmlAndMathml" });
    } catch (err) {
      out.textContent = tex;
      out.classList.add("render-error");
      out.title = String(err);
    }
    target.replaceWith(out);
  });
}

// ---------- Mermaid, rendered in a disposable hidden window ----------

const RENDERER = "mermaid";
const IDLE_MS = 20_000;
const svgCache = new Map<string, string>();
let ready: Promise<void> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let reqSeq = 0;
const pending = new Map<number, { resolve: (svg: string) => void; reject: (e: Error) => void }>();

listen<{ id: number; svg?: string; error?: string }>("mermaid-result", (e) => {
  const d = e.payload;
  const p = pending.get(d.id);
  if (!p) return;
  pending.delete(d.id);
  if (d.svg !== undefined) p.resolve(d.svg);
  else p.reject(new Error(d.error ?? "render failed"));
  scheduleTeardown();
});

function scheduleTeardown() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (pending.size) return scheduleTeardown();
    ready = null;
    const w = await WebviewWindow.getByLabel(RENDERER);
    await w?.destroy();
  }, IDLE_MS);
}

function ensureRenderer(): Promise<void> {
  if (ready) return ready;
  ready = new Promise<void>((resolve, reject) => {
    let unlisten: (() => void) | undefined;
    listen("mermaid-ready", () => {
      unlisten?.();
      resolve();
    }).then((u) => (unlisten = u));
    const w = new WebviewWindow(RENDERER, {
      url: "mermaid.html",
      visible: false,
      focus: false,
      skipTaskbar: true,
      width: 1200,
      height: 800,
    });
    w.once("tauri://error", (e) => {
      ready = null;
      reject(new Error(String(e.payload)));
    });
  });
  return ready;
}

async function mermaidSvg(code: string, theme: "default" | "dark"): Promise<string> {
  const key = `${theme}\u0000${code}`;
  const hit = svgCache.get(key);
  if (hit) return hit;
  clearTimeout(idleTimer);
  await ensureRenderer();
  const id = ++reqSeq;
  const svg = await new Promise<string>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    emitTo(RENDERER, "mermaid-render", { id, code, theme }).catch(reject);
  });
  if (svgCache.size > 64) svgCache.delete(svgCache.keys().next().value!);
  svgCache.set(key, svg);
  return svg;
}

async function renderMermaid(root: HTMLElement, dark: boolean) {
  const theme = dark ? "dark" : "default";
  for (const pre of Array.from(root.querySelectorAll<HTMLElement>("pre.mermaid-src"))) {
    const div = document.createElement("div");
    div.className = "mermaid";
    const pos = pre.getAttribute("data-sourcepos");
    if (pos) div.setAttribute("data-sourcepos", pos);
    try {
      div.innerHTML = await mermaidSvg(pre.textContent ?? "", theme);
    } catch (err) {
      div.classList.add("render-error");
      div.textContent = `Mermaid: ${err instanceof Error ? err.message : String(err)}`;
    }
    if (pre.isConnected) pre.replaceWith(div);
  }
}

/** Async enhancements after the fragment is in the DOM. */
export async function enhance(root: HTMLElement, r: Rendered, dark: boolean): Promise<void> {
  const jobs: Promise<void>[] = [];
  if (r.hasMath) jobs.push(renderMath(root));
  if (r.hasMermaid) jobs.push(renderMermaid(root, dark));
  await Promise.all(jobs);
}
