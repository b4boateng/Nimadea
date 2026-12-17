export type ThemeChoice = "system" | "dark" | "light";

export const THEME_KEY = "nimadea_theme";
export const THEME_CHANGED_EVENT = "nimadea-theme-changed";

export function storedTheme(): ThemeChoice | null {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === "system" || value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

/** Applies a theme straight away and remembers it, using the same storage key as the header switch. */
export function applyTheme(choice: ThemeChoice): void {
  const resolved =
    choice === "system" ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : choice;
  document.documentElement.dataset.theme = resolved;
  try {
    window.localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* the theme still applies for this visit */
  }
  window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
}
