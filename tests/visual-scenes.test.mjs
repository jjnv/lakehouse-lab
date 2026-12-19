// Escenas 3D: datos de los grafos, asignación por módulo/incidencia y shaders GLSL.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test, { after } from "node:test";
import { loadModules } from "./playground/load.mjs";

const { modules, cleanup } = await loadModules(["app/visual/graphs.ts", "app/playground/domain/types.ts"]);
after(cleanup);
const { LESSON_GRAPHS, PRESET_COPY, PLATFORM_GRAPH, sceneForLesson, sceneForModule, hotNodeFor } = modules["app/visual/graphs.ts"];
const { SCENARIO_CATEGORIES } = modules["app/playground/domain/types.ts"];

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
