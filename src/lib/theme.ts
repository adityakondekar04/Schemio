import type { MutableRefObject } from "react";

export type ThemePreference = "system" | "light" | "dark";

export function applyColorSchemeMeta(pref: ThemePreference) {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  if (meta) {
    meta.content = pref === "system" ? "light dark" : pref;
  }
}

export function readStoredTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem("color-scheme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Ignore blocked storage
  }
  return "system";
}

export function toggleThemeWithTransition(
  isDarkRendered: boolean,
  systemDark: boolean,
  activeTransitionRef: MutableRefObject<{ finished: Promise<void> } | null>,
  onCommit: (nextPref: ThemePreference, target: "light" | "dark") => void
) {
  const target: "light" | "dark" = isDarkRendered ? "light" : "dark";
  const osScheme: "light" | "dark" = systemDark ? "dark" : "light";
  const nextPref: ThemePreference = target === osScheme ? "system" : target;

  const commit = () => {
    applyColorSchemeMeta(nextPref);
    try {
      if (nextPref === "system") {
        localStorage.removeItem("color-scheme");
      } else {
        localStorage.setItem("color-scheme", nextPref);
      }
    } catch {
      // Ignore blocked storage
    }
    onCommit(nextPref, target);
  };

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };

  if (typeof doc.startViewTransition === "function") {
    const root = document.documentElement;
    root.setAttribute("data-theme-vt", "");
    const transition = doc.startViewTransition(commit);
    activeTransitionRef.current = transition;
    transition.finished.finally(() => {
      if (activeTransitionRef.current === transition) {
        activeTransitionRef.current = null;
        root.removeAttribute("data-theme-vt");
      }
    });
  } else {
    commit();
  }
}
