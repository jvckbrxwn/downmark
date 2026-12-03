import { describe, expect, it } from "vitest";
import { blockForLine, collectBlocks, parseSourcepos, type Block } from "../src/lib/scrollsync";
import { findRanges } from "../src/lib/find";

const el = () => document.createElement("div");
const b = (start: number, end: number): Block => ({ start, end, el: el() });

describe("scrollsync", () => {
  it("parses sourcepos", () => {
    expect(parseSourcepos("3:1-5:10")).toEqual([3, 5]);
    expect(parseSourcepos("12:4-12:9")).toEqual([12, 12]);
    expect(parseSourcepos("garbage")).toBeNull();
  });

  it("picks the deepest block containing the line, with a fraction", () => {
    const blocks = [b(1, 1), b(3, 10), b(3, 3), b(4, 7), b(12, 12)];
    expect(blockForLine(blocks, 1)).toEqual({ block: blocks[0], frac: 0 });
    expect(blockForLine(blocks, 5)).toEqual({ block: blocks[3], frac: 0.25 });
    expect(blockForLine(blocks, 9)).toEqual({ block: blocks[1], frac: 0.75 });
  });

  it("falls back to the bottom of the previous block between blocks", () => {
    const blocks = [b(1, 1), b(3, 4)];
    expect(blockForLine(blocks, 2)).toEqual({ block: blocks[0], frac: 1 });
    expect(blockForLine(blocks, 99)).toEqual({ block: blocks[1], frac: 1 });
    expect(blockForLine([], 3)).toBeNull();
  });

  it("collects block elements only, in document order", () => {
    const root = el();
    root.innerHTML =
      '<p data-sourcepos="1:1-1:9">a <em data-sourcepos="1:3-1:5">b</em></p>' +
      '<ul data-sourcepos="3:1-4:3"><li data-sourcepos="3:1-3:3">x</li></ul>';
    const blocks = collectBlocks(root);
    expect(blocks.map((x) => [x.el.tagName, x.start, x.end])).toEqual([
      ["P", 1, 1],
      ["UL", 3, 4],
      ["LI", 3, 3],
    ]);
  });
});

describe("find", () => {
  it("finds case-insensitive matches across text nodes", () => {
    const root = el();
    root.innerHTML = "<p>Hello <b>hello</b> HELLO</p><pre>say hello</pre>";
    const ranges = findRanges(root, "hello");
    expect(ranges).toHaveLength(4);
    expect(ranges.map((r) => r.toString())).toEqual(["Hello", "hello", "HELLO", "hello"]);
  });

  it("returns nothing for an empty query", () => {
    const root = el();
    root.textContent = "abc";
    expect(findRanges(root, "")).toEqual([]);
  });
});
