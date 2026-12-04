import { describe, expect, it } from "vitest";
import { DEFAULTS, LIMITS, cssVars, normalizeSettings } from "../src/lib/settings";

describe("settings", () => {
  it("falls back to defaults for missing or non-object input", () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULTS);
    expect(normalizeSettings(null)).toEqual(DEFAULTS);
    expect(normalizeSettings("serif")).toEqual(DEFAULTS);
    expect(normalizeSettings({})).toEqual(DEFAULTS);
  });

  it("keeps valid stored values", () => {
    const stored = {
      readerFont: "serif",
      readerSize: 19,
      lineHeight: 1.9,
      fullWidth: true,
      readerWidth: 1000,
      wrapCode: true,
      editorSize: 15.5,
      lineNumbers: false,
      restoreTabs: false,
      autoUpdate: false,
    };
    expect(normalizeSettings(stored)).toEqual(stored);
  });

  it("clamps numbers to their limits and rejects junk", () => {
    const s = normalizeSettings({ readerSize: 99, lineHeight: 0, readerWidth: "wide", editorSize: NaN });
    expect(s.readerSize).toBe(LIMITS.readerSize.max);
    expect(s.lineHeight).toBe(LIMITS.lineHeight.min);
    expect(s.readerWidth).toBe(DEFAULTS.readerWidth);
    expect(s.editorSize).toBe(DEFAULTS.editorSize);
  });

  it("only accepts real booleans and known fonts", () => {
    const s = normalizeSettings({ lineNumbers: "false", restoreTabs: null, readerFont: "comic" });
    expect(s.lineNumbers).toBe(true);
    expect(s.restoreTabs).toBe(true);
    expect(s.readerFont).toBe("sans");
    expect(normalizeSettings({ readerFont: "toString" }).readerFont).toBe("sans");
  });

  it("drops unknown keys", () => {
    expect(normalizeSettings({ extra: 1 })).not.toHaveProperty("extra");
  });

  it("maps settings to CSS variables", () => {
    const v = cssVars({ ...DEFAULTS, readerFont: "mono", readerSize: 18, lineHeight: 1.5, editorSize: 14 });
    expect(v["--reader-font"]).toBe("var(--font-mono)");
    expect(v["--reader-size"]).toBe("18px");
    expect(v["--reader-line"]).toBe("1.5");
    expect(v["--reader-width"]).toBe("820px");
    expect(v["--editor-size"]).toBe("14px");
  });
});
