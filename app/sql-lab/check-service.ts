/**
 * Comprobación de retos SQL en el servidor. Ejecuta la consulta del usuario y la
 * de referencia con el mismo motor WASM y compara los resultados. No guarda nada.
 */
import { isLocale, type Locale } from "../i18n/config";
import { sqlChallengeById } from "./challenges";
import { referenceSqlFor } from "./challenges-private";
import { compareResults, type CompareReason } from "./compare";
import { DATASETS } from "./datasets";
import { formatEngineError, SQL_LAB_UI } from "./i18n";
import type { SqlEngine, SqlValue } from "./types";

export const MAX_SQL_LENGTH = 4_000;
export const MAX_PREVIEW_ROWS = 50;

export type SqlCheckBody =
  | { passed: true; message: string; columns: string[]; rows: SqlValue[][]; totalRows: number }
  | { passed: false; reason: CompareReason; message: string; columns: string[]; rows: SqlValue[][]; totalRows: number }
  | { code: string; message: string; retryable: false; engineCode?: string };

export type SqlCheckResponse = { status: number; body: SqlCheckBody };

function invalid(status: number, code: string, message: string): SqlCheckResponse {
  return { status, body: { code, message, retryable: false } };
}

export function checkSqlChallenge(input: unknown, engine: SqlEngine): SqlCheckResponse {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return invalid(400, "INVALID_PAYLOAD", "El cuerpo debe ser un objeto JSON.");
  }
  const { challengeId, sql, locale: rawLocale } = input as Record<string, unknown>;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "es";
  if (typeof challengeId !== "string" || challengeId.length === 0 || challengeId.length > 80) {
    return invalid(400, "INVALID_CHALLENGE", "challengeId no es válido.");
  }
  if (typeof sql !== "string" || sql.trim().length === 0) {
    return invalid(400, "INVALID_SQL", "sql debe ser un texto no vacío.");
  }
  if (sql.length > MAX_SQL_LENGTH) {
    return invalid(413, "SQL_TOO_LONG", `La consulta supera ${MAX_SQL_LENGTH} caracteres.`);
  }
  const challenge = sqlChallengeById(challengeId);
  const reference = referenceSqlFor(challengeId);
  if (!challenge || !reference) return invalid(404, "UNKNOWN_CHALLENGE", "El reto no existe.");

  const tables = DATASETS[challenge.datasetId];
  const actual = engine.run(sql, tables);
  if (!actual.ok) {
    return { status: 422, body: { code: "SQL_ERROR", engineCode: actual.error.code, message: formatEngineError(actual.error, locale), retryable: false } };
  }
  const expected = engine.run(reference, tables);
  if (!expected.ok) return { status: 500, body: { code: "REFERENCE_FAILED", message: "La solución de referencia no se pudo ejecutar.", retryable: false } };

  const comparison = compareResults(expected, actual, challenge.ordered);
  const preview = { columns: actual.columns, rows: actual.rows.slice(0, MAX_PREVIEW_ROWS), totalRows: actual.rows.length };
  const copy = SQL_LAB_UI[locale];
  if (comparison.equal) return { status: 200, body: { passed: true, message: copy.passed, ...preview } };
  const reason = comparison.reason ?? "values";
  return { status: 200, body: { passed: false, reason, message: copy.failed[reason], ...preview } };
}
