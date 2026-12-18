/** Comparación de resultados SQL tolerante a tipos numéricos y, opcionalmente, al orden. */
import type { SqlValue } from "./types";

export type CompareReason = "columns" | "rowCount" | "values" | "order";
export type ComparableResult = { columns: string[]; rows: SqlValue[][] };

function normalizeCell(value: SqlValue): string {
  if (value === null) return "null";
  if (typeof value === "number") return `n:${Math.round(value * 1e6) / 1e6}`;
  if (typeof value === "boolean") return `b:${value}`;
  return `s:${value}`;
}

function rowKey(row: SqlValue[]) {
  return row.map(normalizeCell).join("\u0001");
}

/**
 * Compara por posición de columna (los alias no importan, el número sí).
 * Si `ordered`, el orden de filas también cuenta.
 */
export function compareResults(expected: ComparableResult, actual: ComparableResult, ordered: boolean): { equal: boolean; reason?: CompareReason } {
  if (expected.columns.length !== actual.columns.length) return { equal: false, reason: "columns" };
  if (expected.rows.length !== actual.rows.length) return { equal: false, reason: "rowCount" };
  const expectedKeys = expected.rows.map(rowKey);
  const actualKeys = actual.rows.map(rowKey);
  const sortedExpected = [...expectedKeys].sort();
  const sortedActual = [...actualKeys].sort();
  if (sortedExpected.some((key, index) => key !== sortedActual[index])) return { equal: false, reason: "values" };
  if (ordered && expectedKeys.some((key, index) => key !== actualKeys[index])) return { equal: false, reason: "order" };
  return { equal: true };
}
