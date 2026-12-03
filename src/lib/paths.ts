// Path helpers that work for both POSIX and Windows paths.

const TEXT_EXT = /\.(md|markdown|mdown|mkd|mdx|txt)$/i;

export const isWindowsPath = (p: string) => /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith("\\\\");

export function sep(p: string): string {
  return isWindowsPath(p) ? "\\" : "/";
}

export function basename(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

export function dirname(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  if (i < 0) return "";
  if (i === 0) return p[0];
  // Keep "C:\" rather than "C:"
  if (i === 2 && /^[a-zA-Z]:/.test(p)) return p.slice(0, 3);
  return p.slice(0, i);
}

export function isTextFile(p: string): boolean {
  return TEXT_EXT.test(p);
}

/** Absolute path, a `file:` URL, or relative path (resolved against `baseDir`) → normalized absolute path. */
export function resolvePath(baseDir: string, target: string): string {
  let t = target;
  if (t.startsWith("file://")) {
    t = decodeURIComponent(t.replace(/^file:\/\//, ""));
    if (/^\/[a-zA-Z]:/.test(t)) t = t.slice(1);
  } else {
    try {
      t = decodeURIComponent(t);
    } catch {
      /* keep as is */
    }
  }
  const s = sep(baseDir || t);
  const absolute = t.startsWith("/") || isWindowsPath(t);
  const joined = absolute ? t : `${baseDir}${s}${t}`;
  const win = isWindowsPath(joined);
  const prefix = win ? joined.slice(0, 2) : "";
  const rest = win ? joined.slice(2) : joined;
  const out: string[] = [];
  for (const part of rest.split(/[\\/]/)) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return win ? `${prefix}\\${out.join("\\")}` : `/${out.join("/")}`;
}

export type LinkTarget =
  | { kind: "anchor"; id: string }
  | { kind: "external"; url: string }
  | { kind: "doc"; path: string; id: string | null }
  | { kind: "file"; path: string };

/** Classify a link `href` found in a document located at `docPath` (null for untitled). */
export function classifyLink(href: string, docPath: string | null): LinkTarget | null {
  if (!href) return null;
  if (href.startsWith("#")) return { kind: "anchor", id: decodeURIComponent(href.slice(1)) };
  if (/^(https?|mailto|tel):/i.test(href)) return { kind: "external", url: href };
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith("file:") && !isWindowsPath(href)) {
    return null; // other schemes (javascript:, data:, …) are ignored
  }
  const [pathPart, hash] = splitHash(href);
  const base = docPath ? dirname(docPath) : "";
  if (!base && !(pathPart.startsWith("/") || isWindowsPath(pathPart) || pathPart.startsWith("file:"))) {
    return null;
  }
  const path = resolvePath(base, pathPart);
  if (isTextFile(path)) return { kind: "doc", path, id: hash };
  return { kind: "file", path };
}

function splitHash(href: string): [string, string | null] {
  const i = href.indexOf("#");
  if (i < 0) return [href, null];
  return [href.slice(0, i), decodeURIComponent(href.slice(i + 1))];
}

/** Whether an `img src` points at a local file we must route through the asset protocol. */
export function isLocalSrc(src: string): boolean {
  return !/^(https?:|data:|blob:|asset:|http:\/\/asset\.localhost)/i.test(src);
}
