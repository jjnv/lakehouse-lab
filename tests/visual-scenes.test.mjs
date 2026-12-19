// Escenas 3D: datos de los grafos, asignación por módulo/incidencia y shaders GLSL.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test, { after } from "node:test";
import { loadModules } from "./playground/load.mjs";

const { modules, cleanup } = await loadModules(["app/visual/graphs.ts", "app/playground/domain/types.ts", "app/visual/bathymetry.ts"]);
after(cleanup);
const { LESSON_GRAPHS, PRESET_COPY, PLATFORM_GRAPH, sceneForLesson, sceneForModule, hotNodeFor } = modules["app/visual/graphs.ts"];
const { SCENARIO_CATEGORIES } = modules["app/playground/domain/types.ts"];
const { CHART_BANDS, CHART_MAJOR_EVERY, CHART_ZONES, chartIsolines, chartZoneFills } = modules["app/visual/bathymetry.ts"];

function assertGraph(name, graph) {
  const ids = new Set(graph.nodes.map((node) => node.id));
  assert.equal(ids.size, graph.nodes.length, `${name}: ids duplicados`);
  for (const [from, to] of graph.edges) {
    assert.ok(ids.has(from) && ids.has(to), `${name}: arista ${from}→${to} con nodo inexistente`);
  }
  for (const node of graph.nodes) {
    assert.ok(node.label.es && node.label.en, `${name}/${node.id}: etiqueta bilingüe`);
    assert.ok(node.size > 0 && Number.isFinite(node.x + node.y + node.z), `${name}/${node.id}: geometría válida`);
  }
}

test("cada preset tiene un grafo coherente y texto bilingüe", () => {
  for (const [preset, graph] of Object.entries(LESSON_GRAPHS)) {
    assertGraph(preset, graph);
    for (const locale of ["es", "en"]) {
      assert.ok(PRESET_COPY[preset][locale].title && PRESET_COPY[preset][locale].description.length > 40, `${preset}/${locale}`);
    }
  }
  assertGraph("platform", PLATFORM_GRAPH);
});

test("los módulos clave tienen escena y el resto no inventa una", () => {
  assert.equal(sceneForModule("m01"), "medallion");
  assert.equal(sceneForModule("m02"), "compute");
  assert.equal(sceneForModule("m06"), "delta-log");
  assert.equal(sceneForModule("m13"), "streaming");
  assert.equal(sceneForModule("m11"), "unity-catalog");
  assert.equal(sceneForLesson("m07-l3"), "medallion");
  for (const unknown of ["m03", "m99", "", "__proto__", "constructor"]) assert.equal(sceneForModule(unknown), null, unknown);
});

test("toda categoría de incidencia señala un nodo del mapa de plataforma", () => {
  const ids = new Set(PLATFORM_GRAPH.nodes.map((node) => node.id));
  for (const category of SCENARIO_CATEGORIES) assert.ok(ids.has(hotNodeFor(category)), category);
  assert.equal(hotNodeFor("governance"), "catalog");
});

test("los shaders GLSL declaran su punto de entrada y las salidas obligatorias", async () => {
  const directory = new URL("../app/visual/shaders/", import.meta.url);
  const files = (await readdir(directory)).filter((name) => name.endsWith(".glsl"));
  assert.ok(files.length >= 6);
  for (const file of files) {
    const source = await readFile(new URL(file, directory), "utf8");
    assert.match(source, /void main\(\)/, file);
    if (file.includes(".vert.")) assert.match(source, /gl_Position\s*=/, file);
    else if (/^#version 300 es/m.test(source)) {
      // GLSL ES 3.00: la salida se declara con `out vec4` y debe asignarse.
      const output = source.match(/^out\s+vec4\s+(\w+);/m)?.[1];
      assert.ok(output, `${file}: falta la salida out vec4`);
      assert.match(source, new RegExp(`\\b${output}\\s*=`), file);
    } else assert.match(source, /gl_FragColor\s*=/, file);
    const opens = (source.match(/\{/g) ?? []).length;
    assert.equal(opens, (source.match(/\}/g) ?? []).length, `${file}: llaves desbalanceadas`);
  }
});

test("el lago se tiñe con las mismas capas que muestra la leyenda de la portada", async () => {
  // Una fuente para WebGL y SVG: capas en orden de profundidad, con tinte válido.
  assert.deepEqual(CHART_ZONES.map((zone) => zone.tone), ["storage", "bronze", "silver", "gold"]);
  for (let index = 1; index < CHART_ZONES.length; index += 1) assert.ok(CHART_ZONES[index].band > CHART_ZONES[index - 1].band);
  for (const zone of CHART_ZONES) {
    assert.ok(zone.band >= 1 && zone.band < CHART_BANDS, `${zone.tone}: banda fuera de la carta`);
    assert.ok(zone.tint > 0 && zone.tint <= 1, `${zone.tone}: tinte`);
  }

  // El SVG de respaldo dibuja una zona cerrada por capa, en el mismo orden.
  const fills = chartZoneFills();
  assert.deepEqual(fills.map((fill) => fill.tone), CHART_ZONES.map((zone) => zone.tone));
  for (const fill of fills) assert.match(fill.d, /^M[\d.]+ [\d.]+L.*Z/, `${fill.tone}: contorno sin cerrar`);

  // Las curvas maestras van cada CHART_MAJOR_EVERY bandas.
  const isolines = chartIsolines();
  assert.ok(isolines.some((line) => line.major) && isolines.some((line) => !line.major));
  for (const line of isolines) assert.equal(line.major, Math.round(line.level * CHART_BANDS) % CHART_MAJOR_EVERY === 0);

  // El shader recibe una banda y un tinte por capa (vec4).
  const shader = await readFile(new URL("../app/visual/shaders/chart.frag.glsl", import.meta.url), "utf8");
  assert.match(shader, /uniform vec4 u_zoneBands;/);
  assert.equal(CHART_ZONES.length, 4);

  // La leyenda (ES y EN) nombra esas capas más el gobierno, y cada muestra usa el tinte del lago.
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/public.css", import.meta.url), "utf8");
  const legendTones = [...page.matchAll(/tone: "(\w+)"/g)].map((match) => match[1]);
  const expected = ["governance", ...CHART_ZONES.map((zone) => zone.tone).reverse()];
  assert.deepEqual(legendTones, [...expected, ...expected]);
  for (const { tone } of CHART_ZONES) {
    assert.match(css, new RegExp(`\\.carta-chart-zone\\.is-${tone} \\{ fill: var\\(--zone-${tone}\\); \\}`));
    assert.match(css, new RegExp(`li\\[data-tone="${tone}"\\] \\{ --layer: var\\(--zone-${tone}\\); \\}`));
  }
});
