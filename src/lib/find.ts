// Find in the rendered document. Uses the CSS Custom Highlight API so the DOM
// is never modified (no wrapper spans to clean up after each render).

const SKIP = new Set(["SCRIPT", "STYLE", "SVG", "ANNOTATION"]);

export function findRanges(root: Node, query: string): Range[] {
  const q = query.toLowerCase();
  if (!q) return [];
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      for (let p = node.parentElement; p && p !== root; p = p.parentElement) {
        if (SKIP.has(p.tagName.toUpperCase()) || p.classList.contains("katex-mathml")) {
          return NodeFilter.FILTER_REJECT;
        }
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.nodeValue ?? "").toLowerCase();
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + q.length);
      ranges.push(r);
    }
  }
  return ranges;
}

type HighlightRegistry = Map<string, unknown>;
declare const Highlight: { new (...ranges: Range[]): unknown } | undefined;

function registry(): HighlightRegistry | null {
  const css = (globalThis as { CSS?: { highlights?: HighlightRegistry } }).CSS;
  return css?.highlights && typeof Highlight !== "undefined" ? css.highlights : null;
}

export class Finder {
  private ranges: Range[] = [];
  index = -1;

  constructor(private root: () => HTMLElement | null) {}

  get count(): number {
    return this.ranges.length;
  }

  search(query: string): void {
    const root = this.root();
    this.ranges = root ? findRanges(root, query) : [];
    this.index = this.ranges.length ? 0 : -1;
    this.paint();
  }

  step(dir: 1 | -1): void {
    if (!this.ranges.length) return;
    this.index = (this.index + dir + this.ranges.length) % this.ranges.length;
    this.paint();
  }

  clear(): void {
    this.ranges = [];
    this.index = -1;
    const reg = registry();
    reg?.delete("find");
    reg?.delete("find-current");
  }

  private paint(): void {
    const reg = registry();
    const current = this.ranges[this.index];
    if (reg && typeof Highlight !== "undefined") {
      reg.set("find", new Highlight(...this.ranges));
      if (current) reg.set("find-current", new Highlight(current));
      else reg.delete("find-current");
    } else if (current) {
      // Fallback: select the current match.
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(current);
    }
    current?.startContainer.parentElement?.scrollIntoView({ block: "center" });
  }
}
