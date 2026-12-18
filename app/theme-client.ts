"use client";

import { themeCookie, themeFromValue, type Theme } from "./theme";

export type ThemePreference = Theme | "system";

const EVENT = "lakehouse-theme-change";

export function readThemePreference(): ThemePreference {
  if (typeof document === "undefined") return "system";
  return themeFromValue(document.documentElement.dataset.theme) ?? "system";
}

/** Tema efectivo: la preferencia guardada o, sin ella, la del sistema operativo. */
export function resolvedTheme(): Theme {
  const preference = readThemePreference();
  if (preference !== "system") return preference;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyThemePreference(preference: ThemePreference) {
  const theme = preference === "system" ? null : preference;
  document.cookie = themeCookie(theme, window.location.protocol === "https:");
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeTheme(callback: () => void): () => void {
  const media = window.matchMedia?.("(prefers-color-scheme: light)");
  window.addEventListener(EVENT, callback);
  media?.addEventListener?.("change", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    media?.removeEventListener?.("change", callback);
  };
}
