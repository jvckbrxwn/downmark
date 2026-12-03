import { describe, expect, it } from "vitest";
import { basename, classifyLink, dirname, isLocalSrc, resolvePath } from "../src/lib/paths";

describe("paths", () => {
  it("basename / dirname for POSIX and Windows", () => {
    expect(basename("/a/b/c.md")).toBe("c.md");
    expect(dirname("/a/b/c.md")).toBe("/a/b");
    expect(basename("C:\\docs\\x.md")).toBe("x.md");
    expect(dirname("C:\\docs\\x.md")).toBe("C:\\docs");
    expect(dirname("C:\\x.md")).toBe("C:\\");
    expect(dirname("/x.md")).toBe("/");
  });

  it("resolves relative paths with . and ..", () => {
    expect(resolvePath("/a/b", "../img/./p.png")).toBe("/a/img/p.png");
    expect(resolvePath("/a/b", "/abs/x.md")).toBe("/abs/x.md");
    expect(resolvePath("C:\\docs\\sub", "..\\img\\p.png")).toBe("C:\\docs\\img\\p.png");
    expect(resolvePath("C:\\docs", "img/p.png")).toBe("C:\\docs\\img\\p.png");
    expect(resolvePath("/a", "my%20file.md")).toBe("/a/my file.md");
    expect(resolvePath("/a", "file:///etc/x.md")).toBe("/etc/x.md");
  });

  it("classifies links", () => {
    const doc = "/notes/readme.md";
    expect(classifyLink("#intro", doc)).toEqual({ kind: "anchor", id: "intro" });
    expect(classifyLink("https://x.dev", doc)).toEqual({ kind: "external", url: "https://x.dev" });
    expect(classifyLink("mailto:a@b.c", doc)).toEqual({ kind: "external", url: "mailto:a@b.c" });
    expect(classifyLink("guide/setup.md#run", doc)).toEqual({
      kind: "doc",
      path: "/notes/guide/setup.md",
      id: "run",
    });
    expect(classifyLink("../spec.pdf", doc)).toEqual({ kind: "file", path: "/spec.pdf" });
    expect(classifyLink("javascript:alert(1)", doc)).toBeNull();
    expect(classifyLink("other.md", null)).toBeNull();
  });

  it("detects local image sources", () => {
    expect(isLocalSrc("img/a.png")).toBe(true);
    expect(isLocalSrc("/Users/me/a.png")).toBe(true);
    expect(isLocalSrc("https://x/a.png")).toBe(false);
    expect(isLocalSrc("data:image/png;base64,xx")).toBe(false);
  });
});
