import { describe, expect, it, beforeEach, vi } from "vitest";
import { readTheme, resolvesToDark, applyTheme, setTheme } from "./theme";

/**
 * These tests pin the two things that actually break a theme feature:
 * the stored choice being ignored, and "system" not following the OS.
 * The DOM is stubbed rather than mounted — the logic is what matters here,
 * and the real rendering is covered by the route screenshots.
 */

function stubMatchMedia(prefersDark: boolean) {
  const impl = (query: string) => ({
    matches: query.includes("dark") ? prefersDark : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  // The module reads window.matchMedia, so the stub has to live on window —
  // stubbing only the bare global leaves window.matchMedia undefined and the
  // "system" branch silently falls back to light.
  vi.stubGlobal("matchMedia", impl);
  const existing = (globalThis as unknown as { window?: Record<string, unknown> }).window ?? {};
  vi.stubGlobal("window", { ...existing, matchMedia: impl });
}

function stubDocument() {
  const classes = new Set<string>();
  const style: Record<string, string> = {};
  vi.stubGlobal("document", {
    documentElement: {
      classList: {
        toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
        contains: (name: string) => classes.has(name),
      },
      style,
    },
  });
  return { classes, style };
}

function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  // Preserve anything already on window (matchMedia from stubMatchMedia) —
  // replacing window wholesale would drop it and change what the test measures.
  const existing = (globalThis as unknown as { window?: Record<string, unknown> }).window ?? {};
  vi.stubGlobal("window", {
    ...existing,
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
  });
  return store;
}

describe("theme", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to system on a first visit", () => {
    stubStorage();
    expect(readTheme()).toBe("system");
  });

  it("returns a stored explicit choice", () => {
    stubStorage({ "atf-theme": "dark" });
    expect(readTheme()).toBe("dark");
  });

  it("ignores a corrupt stored value rather than trusting it", () => {
    stubStorage({ "atf-theme": "purple" });
    expect(readTheme()).toBe("system");
  });

  it("resolves an explicit dark choice to dark even when the OS is light", () => {
    stubMatchMedia(false);
    expect(resolvesToDark("dark")).toBe(true);
  });

  it("resolves an explicit light choice to light even when the OS is dark", () => {
    stubMatchMedia(true);
    expect(resolvesToDark("light")).toBe(false);
  });

  it("follows the OS when the choice is system", () => {
    stubMatchMedia(true);
    expect(resolvesToDark("system")).toBe(true);
    stubMatchMedia(false);
    expect(resolvesToDark("system")).toBe(false);
  });

  it("puts the dark class on <html> and sets color-scheme", () => {
    stubMatchMedia(false);
    const { classes, style } = stubDocument();
    applyTheme("dark");
    expect(classes.has("dark")).toBe(true);
    expect(style.colorScheme).toBe("dark");
  });

  it("removes the dark class when switching back to light", () => {
    stubMatchMedia(false);
    const { classes } = stubDocument();
    applyTheme("dark");
    applyTheme("light");
    expect(classes.has("dark")).toBe(false);
  });

  it("persists the choice so it survives a reload", () => {
    stubMatchMedia(false);
    stubDocument();
    const store = stubStorage();
    setTheme("dark");
    expect(store.get("atf-theme")).toBe("dark");
  });
});
