/**
 * Theme handling for the class-based dark mode defined in index.css.
 *
 * The `dark` class goes on <html>, which is what the `@custom-variant dark`
 * rule in index.css keys off. Three states matter:
 *
 *   "light" / "dark" — the user picked it explicitly; it wins over the OS.
 *   "system"         — follow the OS, and keep following it if it changes.
 *
 * The choice is stored in localStorage so it survives a reload. The FIRST paint
 * is handled by a tiny inline script in index.html, not by this module: React
 * mounts after the browser has already painted, so applying the class here
 * would show a white flash to a dark-mode user on every load.
 */

export type Theme = "light" | "dark" | "system";

const STORAGE_KEY = "atf-theme";

/** The OS preference, or light when the browser cannot tell us. */
function systemPrefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

/** What the user chose, defaulting to "system" for a first visit. */
export function readTheme(): Theme {
  if (typeof window === "undefined") return "system";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    // localStorage can throw in private mode or when storage is disabled.
    // A theme preference is not worth breaking the page over.
  }
  return "system";
}

/** Whether a given choice resolves to dark right now. */
export function resolvesToDark(theme: Theme): boolean {
  return theme === "dark" || (theme === "system" && systemPrefersDark());
}

/** Put the resolved theme on <html>. */
export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const dark = resolvesToDark(theme);
  document.documentElement.classList.toggle("dark", dark);
  // Tells the browser to render native widgets (scrollbars, date pickers,
  // form controls) in the matching scheme. Without it a dark page still gets
  // a white date picker popup.
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

/** Persist a choice and apply it. */
export function setTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Not fatal: the theme still applies for this page view.
  }
  applyTheme(theme);
}

/**
 * Watch the OS preference so "system" stays live — a user whose machine flips
 * to dark at sunset should not have to reload. Returns an unsubscribe function.
 */
export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => onChange();
  mq.addEventListener("change", handler);
  return () => mq.removeEventListener("change", handler);
}
