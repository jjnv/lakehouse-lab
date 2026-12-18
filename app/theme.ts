/** Preferencia visual. No es dato privado: solo decide `data-theme` al renderizar. */
export const THEME_COOKIE_NAME = "lakehouse_theme";
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export type Theme = "light" | "dark";

export function themeFromValue(value: unknown): Theme | null {
  return value === "light" || value === "dark" ? value : null;
}

/** Cabecera `document.cookie`; `null` borra la preferencia para seguir al sistema. */
export function themeCookie(theme: Theme | null, secure: boolean): string {
  const base = theme
    ? `${THEME_COOKIE_NAME}=${theme}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`
    : `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
  return secure ? `${base}; Secure` : base;
}
