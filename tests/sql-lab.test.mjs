import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { loadModules } from "./playground/load.mjs";

const { modules, cleanup } = await loadModules([
  "app/sql-lab/engine.ts",
  "app/sql-lab/datasets.ts",
  "app/sql-lab/challenges.ts",
  "app/sql-lab/challenges-private.ts",
  "app/sql-lab/compare.ts",
  "app/sql-lab/check-service.ts",
]);
after(cleanup);

const { createSqlEngine } = modules["app/sql-lab/engine.ts"];
const { DATASETS } = modules["app/sql-lab/datasets.ts"];
const { SQL_CHALLENGES } = modules["app/sql-lab/challenges.ts"];
const { referenceSqlFor } = modules["app/sql-lab/challenges-private.ts"];
const { compareResults } = modules["app/sql-lab/compare.ts"];
const { checkSqlChallenge, MAX_SQL_LENGTH } = modules["app/sql-lab/check-service.ts"];

const engine = await createSqlEngine(readFileSync(new URL("../public/wasm/lakehouse_sql.wasm", import.meta.url)));

test("the versioned Rust/WASM engine answers queries", () => {
  const result = engine.run("SELECT country, COUNT(*) AS n FROM customers GROUP BY country ORDER BY n DESC, country LIMIT 1", DATASETS.retail);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(result.columns, ["country", "n"]);
  assert.deepEqual(result.rows, [["ES", 4]]);
  const failure = engine.run("DROP TABLE orders", DATASETS.retail);
  assert.deepEqual(failure, { ok: false, error: { code: "READ_ONLY", detail: "DROP" } });
});

test("every challenge has a bilingual copy and a reference that returns rows", () => {
  assert.ok(SQL_CHALLENGES.length >= 8);
  const ids = new Set();
  for (const challenge of SQL_CHALLENGES) {
    assert.ok(!ids.has(challenge.id), `id duplicado ${challenge.id}`);
    ids.add(challenge.id);
    for (const locale of ["es", "en"]) {
      const copy = challenge.copy[locale];
      assert.ok(copy.title && copy.prompt && copy.hints.length >= 1, `${challenge.id} sin copy ${locale}`);
      assert.ok(challenge.lesson.label[locale]);
    }
    const reference = referenceSqlFor(challenge.id);
    assert.ok(reference, `${challenge.id} sin referencia`);
    const result = engine.run(reference, DATASETS[challenge.datasetId]);
    assert.equal(result.ok, true, `${challenge.id}: ${JSON.stringify(result)}`);
    assert.ok(result.rows.length > 0, `${challenge.id} devuelve filas`);
    assert.equal(result.columns.length, challenge.columns.length, `${challenge.id} columnas`);
    assert.equal(compareResults(result, result, challenge.ordered).equal, true);
    const starter = engine.run(challenge.starter, DATASETS[challenge.datasetId]);
    assert.equal(starter.ok, true, `${challenge.id} starter: ${JSON.stringify(starter)}`);
  }
});

test("compareResults ignores aliases and numeric representation, and checks order only when asked", () => {
  const expected = { columns: ["a", "b"], rows: [[1, "x"], [2, "y"]] };
  assert.deepEqual(compareResults(expected, { columns: ["A", "B"], rows: [[2, "y"], [1.0, "x"]] }, false), { equal: true });
  assert.deepEqual(compareResults(expected, { columns: ["a", "b"], rows: [[2, "y"], [1, "x"]] }, true), { equal: false, reason: "order" });
  assert.deepEqual(compareResults(expected, { columns: ["a"], rows: [[1], [2]] }, false), { equal: false, reason: "columns" });
  assert.deepEqual(compareResults(expected, { columns: ["a", "b"], rows: [[1, "x"]] }, false), { equal: false, reason: "rowCount" });
  assert.deepEqual(compareResults(expected, { columns: ["a", "b"], rows: [[1, "x"], [2, "z"]] }, false), { equal: false, reason: "values" });
});

test("checkSqlChallenge accepts an equivalent solution and explains failures", () => {
  const passed = checkSqlChallenge({
    challengeId: "orphan-orders",
    sql: "SELECT o.order_id, o.customer_id FROM orders o LEFT JOIN customers c ON o.customer_id = c.customer_id WHERE c.customer_id IS NULL",
    locale: "en",
  }, engine);
  assert.equal(passed.status, 200);
  assert.equal(passed.body.passed, true);
  assert.match(passed.body.message, /Correct/);

  const wrongOrder = checkSqlChallenge({
    challengeId: "monthly-revenue",
    sql: "SELECT DATE_TRUNC('month', order_ts) AS m, SUM(amount) FROM orders WHERE status = 'paid' GROUP BY 1 ORDER BY 1 DESC",
  }, engine);
  assert.equal(wrongOrder.status, 200);
  assert.equal(wrongOrder.body.passed, false);
  assert.equal(wrongOrder.body.reason, "order");

  const sqlError = checkSqlChallenge({ challengeId: "orphan-orders", sql: "SELECT missing FROM orders" }, engine);
  assert.equal(sqlError.status, 422);
  assert.equal(sqlError.body.engineCode, "UNKNOWN_COLUMN");
  assert.match(sqlError.body.message, /Columna desconocida: missing/);
});

test("checkSqlChallenge rejects invalid payloads", () => {
  assert.equal(checkSqlChallenge(null, engine).status, 400);
  assert.equal(checkSqlChallenge([], engine).status, 400);
  assert.equal(checkSqlChallenge({ challengeId: "orphan-orders", sql: "   " }, engine).status, 400);
  assert.equal(checkSqlChallenge({ challengeId: "nope", sql: "SELECT 1" }, engine).status, 404);
  assert.equal(checkSqlChallenge({ challengeId: "__proto__", sql: "SELECT 1" }, engine).status, 404);
  const tooLong = checkSqlChallenge({ challengeId: "orphan-orders", sql: `SELECT 1 ${"-".repeat(MAX_SQL_LENGTH)}` }, engine);
  assert.equal(tooLong.status, 413);
});

test("a runaway cross join is stopped by the engine instead of hanging", () => {
  const result = engine.run("SELECT * FROM orders a, orders b, orders c, orders d", DATASETS.retail);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "ROW_LIMIT");
});
