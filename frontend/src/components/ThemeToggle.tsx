"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    const stored = window.localStorage.getItem("nimadea_theme");
    // "system" (set on the Settings page) and unknown values follow the OS.
    const savedTheme: Theme | null = stored === "light" || stored === "dark" ? stored : null;
    const nextTheme = savedTheme || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    // Apply the persisted preference after hydration to keep server and client markup identical.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;

    // The Settings page can change the theme while this header stays mounted.
    const sync = () => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    window.addEventListener("nimadea-theme-changed", sync);
    return () => window.removeEventListener("nimadea-theme-changed", sync);
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    window.localStorage.setItem("nimadea_theme", nextTheme);
    document.documentElement.dataset.theme = nextTheme;
  }

  const other = theme === "dark" ? "light" : "dark";
  const Icon = theme === "dark" ? Sun : Moon;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${other} theme`}
      className="inline-flex min-h-11 items-center gap-2 rounded-[12px] border border-border-strong px-3.5 text-sm font-semibold hover:bg-raised active:scale-[0.98]"
    >
      <Icon className="size-[18px]" aria-hidden="true" />
      <span className="max-[400px]:sr-only">{other === "light" ? "Light" : "Dark"}</span>
    </button>
  );
}
