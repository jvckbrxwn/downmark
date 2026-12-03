// Map between source lines and rendered blocks using comrak's data-sourcepos.

export interface Block {
  start: number;
  end: number;
  el: HTMLElement;
}

const INLINE = new Set([
  "A", "ABBR", "B", "BR", "CODE", "DEL", "EM", "I", "IMG", "INPUT", "INS", "KBD",
  "MARK", "S", "SPAN", "STRONG", "SUB", "SUP", "U",
]);

export function parseSourcepos(s: string): [number, number] | null {
  const m = /^(\d+):\d+-(\d+):\d+$/.exec(s);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function collectBlocks(root: HTMLElement): Block[] {
  const out: Block[] = [];
  root.querySelectorAll<HTMLElement>("[data-sourcepos]").forEach((el) => {
    if (INLINE.has(el.tagName)) return;
    const pos = parseSourcepos(el.dataset.sourcepos ?? "");
    if (pos) out.push({ start: pos[0], end: pos[1], el });
  });
  return out;
}

/** The deepest block containing `line` (1-based), and how far into it the line sits (0..1). */
export function blockForLine(blocks: Block[], line: number): { block: Block; frac: number } | null {
  let best: Block | null = null;
  for (const b of blocks) {
    if (b.start <= line && b.end >= line && (!best || b.start >= best.start)) best = b;
  }
  if (best) return { block: best, frac: (line - best.start) / (best.end - best.start + 1) };
  let prev: Block | null = null;
  for (const b of blocks) if (b.end < line && (!prev || b.end >= prev.end)) prev = b;
  if (prev) return { block: prev, frac: 1 };
  return blocks.length ? { block: blocks[0], frac: 0 } : null;
}

/** Scroll `container` so source `line` sits at its top. */
export function scrollToLine(container: HTMLElement, blocks: Block[], line: number): void {
  if (line <= 1) {
    container.scrollTop = 0;
    return;
  }
  const hit = blockForLine(blocks, line);
  if (!hit) return;
  const rect = hit.block.el.getBoundingClientRect();
  const top = container.getBoundingClientRect().top;
  container.scrollTop += rect.top - top + hit.frac * rect.height - 12;
}

/** Fractional source line currently at the top of `container`. */
export function lineAtTop(container: HTMLElement, blocks: Block[]): number {
  const top = container.getBoundingClientRect().top + 12;
  let hit: { b: Block; rect: DOMRect } | null = null;
  for (const b of blocks) {
    const rect = b.el.getBoundingClientRect();
    if (rect.top <= top && rect.bottom > top) hit = { b, rect };
    else if (rect.top > top) {
      if (!hit) return b.start;
      break;
    }
  }
  if (!hit) return blocks.length ? blocks[blocks.length - 1].end : 1;
  const frac = hit.rect.height > 0 ? (top - hit.rect.top) / hit.rect.height : 0;
  return hit.b.start + frac * (hit.b.end - hit.b.start + 1);
}
