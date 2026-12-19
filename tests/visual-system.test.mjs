// Sistema visual: tokens de tema, cookie de preferencia y ausencia de colores fijos en las hojas.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { loadModules } from "./playground/load.mjs";

const STYLESHEETS = ["app/globals.css", "app/public.css", "app/playground/playground.css", "app/styles/carta.css", "app/styles/carta-components.css", "app/styles/carta-app.css", "app/styles/carta-viva.css"];
const { modules, cleanup } = await loadModules(["app/theme.ts"]);
after(cleanup);

test("themeFromValue solo acepta light o dark y la cookie tiene nombre estable", () => {
  const { THEME_COOKIE_NAME, themeFromValue, themeCookie } = modules["app/theme.ts"];
  assert.equal(THEME_COOKIE_NAME, "lakehouse_theme");
  assert.equal(themeFromValue("light"), "light");
  assert.equal(themeFromValue("dark"), "dark");
  for (const garbage of [undefined, null, "", "system", "LIGHT", "dark;", "<script>", 1, {}, ["dark"]]) {
    assert.equal(themeFromValue(garbage), null, `rechaza ${JSON.stringify(garbage)}`);
  }
  assert.match(themeCookie("dark", false), /^lakehouse_theme=dark; Path=\/; Max-Age=31536000; SameSite=Lax$/);
  assert.match(themeCookie("light", true), /; Secure$/);
  assert.match(themeCookie(null, false), /^lakehouse_theme=; Path=\/; Max-Age=0; SameSite=Lax$/);
});

test("los tokens definen la misma paleta en claro y oscuro", async () => {
  const css = await readFile("app/styles/tokens.css", "utf8");
  const block = (selector) => {
    const start = css.indexOf(`${selector} {`);
    assert.notEqual(start, -1, `falta ${selector}`);
    return css.slice(start, css.indexOf("}", start));
  };
  const names = (text) => [...text.matchAll(/--ll-([a-z0-9-]+):/g)].map((match) => match[1]).sort();
  const dark = names(block(':root[data-theme="dark"]'));
  const light = names(block(':root[data-theme="light"]'));
  assert.ok(dark.length >= 30, "paleta oscura completa");
  assert.deepEqual(light, dark, "claro y oscuro declaran los mismos tokens");
  assert.match(css, /@media \(prefers-color-scheme: light\)\s*\{\s*:root:not\(\[data-theme\]\)/, "sin cookie manda el sistema");
});

test("las hojas de la aplicación no fijan colores fuera de los tokens", async () => {
  for (const file of STYLESHEETS) {
    const css = await readFile(file, "utf8");
    const withoutTenantFallbacks = css.replace(/var\(--tenant-[a-z-]+,\s*#[0-9a-f]{3,8}\)/gi, "");
    const leftovers = withoutTenantFallbacks.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? [];
    assert.deepEqual(leftovers, [], `${file} conserva colores fijos`);
  }
});

test("todos los tokens usados existen", async () => {
  const tokens = await readFile("app/styles/tokens.css", "utf8");
  const defined = new Set([...tokens.matchAll(/--ll-([a-z0-9-]+):/g)].map((match) => match[1]));
  for (const file of STYLESHEETS) {
    const css = await readFile(file, "utf8");
    const used = new Set([...css.matchAll(/var\(--ll-([a-z0-9-]+)/g)].map((match) => match[1]));
    const missing = [...used].filter((name) => !defined.has(name));
    assert.deepEqual(missing, [], `${file} usa tokens inexistentes`);
  }
});
