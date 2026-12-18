"use client";

import { useId, useSyncExternalStore } from "react";
import type { Locale } from "../i18n/config";
import { applyThemePreference, readThemePreference, subscribeTheme, type ThemePreference } from "../theme-client";

const OPTIONS: ThemePreference[] = ["system", "light", "dark"];
function ThemeIcon({ option }: { option: ThemePreference }) {
  const common = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: false };
  if (option === "light") {
    return <svg {...common}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
  }
  if (option === "dark") return <svg {...common}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>;
  return <svg {...common}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>;
}
const TEXT: Record<Locale, { label: string; options: Record<ThemePreference, string> }> = {
  es: { label: "Tema", options: { system: "Sistema", light: "Claro", dark: "Oscuro" } },
  en: { label: "Theme", options: { system: "System", light: "Light", dark: "Dark" } },
};

export default function ThemeSwitcher({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const labelId = useId();
  const preference = useSyncExternalStore(subscribeTheme, readThemePreference, () => "system" as ThemePreference);
  const text = TEXT[locale];
  return (
    <div className={`ll-language-switcher ll-theme-switcher ${compact ? "is-compact" : ""}`}>
      <span id={labelId}>{text.label}</span>
      <div role="group" aria-labelledby={labelId}>
        {OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={preference === option}
            aria-label={compact ? text.options[option] : undefined}
            title={compact ? text.options[option] : undefined}
            onClick={() => applyThemePreference(option)}
          >
            {compact ? <ThemeIcon option={option} /> : text.options[option]}
          </button>
        ))}
      </div>
    </div>
  );
}
