import { cookies } from "next/headers";
import { THEME_COOKIE_NAME, themeFromValue, type Theme } from "./theme";

export async function getRequestTheme(): Promise<Theme | null> {
  const store = await cookies();
  return themeFromValue(store.get(THEME_COOKIE_NAME)?.value);
}
