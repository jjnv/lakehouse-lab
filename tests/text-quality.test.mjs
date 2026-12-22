// Texto visible: ni UTF-8 mal decodificado ni requisitos de evaluación que no coincidan con el servidor.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test, { after } from "node:test";
import { loadModules } from "./playground/load.mjs";

const { modules, cleanup } = await loadModules(["app/components/enterprise/assessment-requirements.ts"]);
after(cleanup);
const { ASSOCIATE_CORE_MODULES, moduleQuizRequirement, simulatorRequirement } = modules["app/components/enterprise/assessment-requirements.ts"];

async function sources(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && /\.(?:tsx?|css|mjs)$/u.test(entry.name)).map((entry) => join(entry.parentPath, entry.name));
}

test("ningún texto de la aplicación llega con la codificación rota", async () => {
  // «ó» leída como Latin-1 da Ã seguida de un carácter de U+0080–U+00BF; «→» y «·» dan â€ y Â·.
  const mojibake = /\u00c3[\u0080-\u00bf]|\u00c2[\u0080-\u00bf]|\u00e2[\u0080-\u00bf\u20ac\u2020]/u;
  const files = await sources("app");
  assert.ok(files.length > 100, "se recorren las fuentes de la aplicación");
  for (const file of files) {
    const lines = (await readFile(file, "utf8")).split("\n");
    const broken = lines.findIndex((line) => mojibake.test(line));
    assert.equal(broken, -1, `${file}:${broken + 1} contiene texto mal decodificado`);
  }
});

const dashboard = (total, passed) => ({
  modules: Array.from({ length: total }, (_, index) => ({ id: `m${String(index + 1).padStart(2, "0")}` })),
  progress: Array.from({ length: total }, (_, index) => ({ moduleId: `m${String(index + 1).padStart(2, "0")}`, completed: passed.includes(index + 1) })),
});
const range = (count) => Array.from({ length: count }, (_, index) => index + 1);

test("el requisito mostrado de cada simulacro es el que exige el servidor", async () => {
  assert.deepEqual(simulatorRequirement(dashboard(32, []), "associate"), { completed: 0, required: 12, met: false });
  assert.deepEqual(simulatorRequirement(dashboard(32, [...range(11), 13, 14]), "associate"), { completed: 11, required: 12, met: false }, "los módulos posteriores no cuentan");
  assert.equal(simulatorRequirement(dashboard(32, range(12)), "associate").met, true);
  assert.deepEqual(simulatorRequirement(dashboard(32, range(31)), "professional"), { completed: 31, required: 32, met: false });
  assert.equal(simulatorRequirement(dashboard(32, range(32)), "professional").met, true);

  const service = await readFile("app/enterprise/learning-service.ts", "utf8");
  assert.match(service, new RegExp(`"associate-simulator" \\? modules\\.slice\\(0, ${ASSOCIATE_CORE_MODULES}\\)`, "u"));
});

test("el test de módulo pide todas las lecciones y el laboratorio", () => {
  assert.deepEqual(moduleQuizRequirement(undefined, 5), { completed: 0, required: 6, met: false });
  assert.equal(moduleQuizRequirement({ completedLessonIds: range(5), labAttested: false }, 5).met, false);
  assert.equal(moduleQuizRequirement({ completedLessonIds: range(4), labAttested: true }, 5).met, false);
  assert.equal(moduleQuizRequirement({ completedLessonIds: range(5), labAttested: true }, 5).met, true);
});
