import { useState } from "preact/hooks";

export type Theme = "light" | "dark";

/** The theme that the page shows: the selected theme, or the theme of the system. */
function currentTheme(): Theme {
  const selected = document.documentElement.dataset["theme"];
  if (selected === "light" || selected === "dark") return selected;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Shows a theme and keeps it for the next visit. public/theme.js reads it. */
function select(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;
  try {
    localStorage.setItem("theme", theme);
  } catch {
    // A frame with a sandbox has no store.
  }
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState(currentTheme);
  const change = () => {
    const other = theme === "dark" ? "light" : "dark";
    select(other);
    setTheme(other);
  };
  return [theme, change];
}
