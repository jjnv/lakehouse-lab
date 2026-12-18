import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const assetsUrl = new URL(".next/static/", root);
const serverUrl = new URL(".next/server/", root);
const assetNames = await readdir(assetsUrl, { recursive: true });
const serverNames = await readdir(serverUrl, { recursive: true });
const javascriptAssets = assetNames.filter((name) => name.endsWith(".js"));
const stylesheetAssets = assetNames.filter((name) => name.endsWith(".css"));
const serverAssets = serverNames.filter((name) => name.endsWith(".js"));
const assetUrl = (name) => new URL(name.replaceAll("\\", "/"), assetsUrl);
const serverAssetUrl = (name) => new URL(name.replaceAll("\\", "/"), serverUrl);

const clientJavaScript = (await Promise.all(
  javascriptAssets.map((name) => readFile(assetUrl(name), "utf8")),
)).join("\n");
const clientStyles = (await Promise.all(
  stylesheetAssets.map((name) => readFile(assetUrl(name), "utf8")),
)).join("\n");
const serverJavaScript = (await Promise.all(
  serverAssets.map((name) => readFile(serverAssetUrl(name), "utf8")),
)).join("\n");

test("the compiled v2 client contains the real-route enterprise shell", () => {
  assert.ok(javascriptAssets.length > 0, "the production build must emit client JavaScript");
  assert.ok(stylesheetAssets.length > 0, "the production build must emit client styles");
  for (const route of ["/inicio", "/mi-aprendizaje", "/catalogo", "/expediente", "/ajustes"]) {
    assert.ok(clientJavaScript.includes(route), `compiled navigation is missing ${route}`);
  }
  for (const contract of ["Saltar al contenido", "main-content", "aria-current", "aria-modal"]) {
    assert.ok(clientJavaScript.includes(contract), `compiled shell is missing ${contract}`);
  }
  assert.ok(
    clientJavaScript.includes("Language") &&
      clientJavaScript.includes("English") &&
      clientJavaScript.includes("Español"),
    "compiled shell is missing the language switcher",
  );
  assert.doesNotMatch(clientJavaScript, /codex-preview/iu);
});

test("the compiled client does not contain server-only curriculum banks or answer keys", () => {
  for (const privateIdentifier of [
    "answerKeyJson",
    "assessment-private",
    "associateExamBank",
    "professionalExamBank",
    "buildExamQuestions",
    "course-data",
  ]) {
    assert.ok(!clientJavaScript.includes(privateIdentifier), `client bundle exposes ${privateIdentifier}`);
  }

  // These sentinels prove the private material still exists in the trusted
  // server artifact, so the negative client assertions are meaningful.
  assert.ok(serverJavaScript.includes("answerKeyJson"));
  assert.ok(serverJavaScript.includes("PDFDocument"));
  assert.ok(serverJavaScript.includes("legacyImports"));
});

test("the compiled UI retains keyboard, announcement and high-contrast affordances", () => {
  for (const semanticContract of ["module-contents", "Lecciones y actividades", "progressbar", "aria-live", "showModal", "Escape"]) {
    assert.ok(clientJavaScript.includes(semanticContract), `compiled interaction is missing ${semanticContract}`);
  }
  assert.match(clientStyles, /\.ent-shell\{/u);
  assert.match(clientStyles, /\.ent-skip-link/u);
  assert.match(clientStyles, /:focus-visible/u);
  assert.match(clientStyles, /min-height:\s*44px/u);
  assert.match(clientStyles, /@media\s*\(prefers-reduced-motion:\s*reduce\)/u);
  assert.match(clientStyles, /@media\s*\(forced-colors:\s*active\)/u);
  assert.match(clientStyles, /@media\s*\((?:max-width:\s*700px|width<=700px)\)/u);
});

test("the server bundle contains the complete public launch surface", () => {
  for (const contract of [
    "Empieza con fundamentos|Start with data engineering fundamentals",
    "Associate",
    "Professional",
    "Simulacros",
    "Condiciones de uso",
    "Proyecto independiente|PreparaciÃ³n independiente",
    "og-public.png",
  ]) {
    assert.ok(new RegExp(contract, "u").test(serverJavaScript), `public launch surface is missing ${contract}`);
  }
});

test("el SQL Lab llega al cliente sin sus soluciones de referencia", async () => {
  assert.ok(clientJavaScript.includes("/sql-lab"), "la navegación compilada debe enlazar /sql-lab");
  assert.ok(clientJavaScript.includes("lakehouse_sql.wasm"), "el cliente carga el motor WASM");
  const privateSource = await readFile(new URL("app/sql-lab/challenges-private.ts", root), "utf8");
  const references = [...privateSource.matchAll(/"([a-z-]+)": `([\s\S]*?)`/g)];
  assert.ok(references.length >= 9, "se esperaban las referencias de los 9 retos");
  for (const [, id, sql] of references) {
    const longestLine = sql.split("\n").map((line) => line.trim()).sort((a, b) => b.length - a.length)[0];
    assert.ok(longestLine.length > 20, `${id} necesita una línea distintiva`);
    assert.equal(clientJavaScript.includes(longestLine), false, `la solución de ${id} aparece en el bundle cliente`);
  }
});
