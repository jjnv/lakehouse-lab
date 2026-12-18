import assert from "node:assert/strict";
import test, { after } from "node:test";
import { loadModules } from "./playground/load.mjs";

const { modules, cleanup } = await loadModules(["app/components/sql-lab/highlight.ts"]);
after(cleanup);
const { tokenizeSql } = modules["app/components/sql-lab/highlight.ts"];

test("tokenizeSql conserva el texto exacto y clasifica los tokens", () => {
  const sql = "-- top\nSELECT c.country, SUM(o.amount) AS revenue\nFROM orders o /* x */ WHERE o.status = 'paid''s' AND o.id >= 5001.5\nGROUP BY ALL";
  const tokens = tokenizeSql(sql);
  assert.equal(tokens.map((token) => token.text).join(""), sql);
  const kinds = (kind) => tokens.filter((token) => token.kind === kind).map((token) => token.text);
  assert.deepEqual(kinds("comment"), ["-- top", "/* x */"]);
  assert.deepEqual(kinds("string"), ["'paid''s'"]);
  assert.deepEqual(kinds("number"), ["5001.5"]);
  assert.deepEqual(kinds("function"), ["SUM"]);
  for (const keyword of ["SELECT", "AS", "FROM", "WHERE", "AND", "GROUP", "BY", "ALL"]) assert.ok(kinds("keyword").includes(keyword), keyword);
  assert.ok(kinds("identifier").includes("country"));
});

test("tokenizeSql tolera entradas incompletas", () => {
  for (const sql of ["", "'sin cerrar", "/* sin cerrar", "`col", "SELECT\t*\r\nFROM t"]) {
    assert.equal(tokenizeSql(sql).map((token) => token.text).join(""), sql);
  }
});
