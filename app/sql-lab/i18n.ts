import type { Locale } from "../i18n/config";
import type { SqlChallengeLevel } from "./challenges";
import type { CompareReason } from "./compare";
import type { DatasetId } from "./datasets";
import type { SqlEngineError } from "./types";

type SqlLabCopy = {
  kicker: string;
  title: string;
  lead: string;
  engineBadge: string;
  engineNote: string;
  challenges: string;
  levels: Record<SqlChallengeLevel, string>;
  datasets: Record<DatasetId, string>;
  expectedColumns: string;
  orderMatters: string;
  orderFree: string;
  hints: string;
  relatedLesson: string;
  schema: string;
  sample: string;
  editorLabel: string;
  editorHelp: string;
  run: string;
  check: string;
  reset: string;
  resetDone: string;
  undo: string;
  loadingEngine: string;
  engineReady: string;
  engineFailed: string;
  running: string;
  checking: string;
  results: string;
  resultCaption: (rows: number, ms: number) => string;
  truncated: (shown: number, total: number) => string;
  emptyResult: string;
  noResultYet: string;
  passed: string;
  failed: Record<CompareReason, string>;
  checkFailed: string;
  errorPrefix: string;
  errors: Record<string, string>;
};

export const SQL_LAB_UI: Record<Locale, SqlLabCopy> = {
  es: {
    kicker: "SQL Lab · Motor en Rust + WebAssembly",
    title: "Practica SQL de ingeniería de datos en tu navegador.",
    lead: "Datasets sintéticos con nulos, huérfanos, reentregas y CDC. Ejecuta al instante en tu navegador y comprueba tu solución: el servidor la corrige con el mismo motor.",
    engineBadge: "Motor SQL escrito en Rust y compilado a WebAssembly",
    engineNote: "Dialecto compatible con un subconjunto de Databricks SQL: SELECT, JOIN, GROUP BY (incluido ALL), ventanas, QUALIFY, CTE y subconsultas. Solo lectura.",
    challenges: "Retos",
    levels: { foundation: "Base", intermediate: "Intermedio", advanced: "Avanzado" },
    datasets: { retail: "Ventas", streaming: "Eventos IoT", cdc: "CDC de clientes" },
    expectedColumns: "Columnas esperadas",
    orderMatters: "El orden de las filas cuenta.",
    orderFree: "El orden de las filas no cuenta.",
    hints: "Pistas",
    relatedLesson: "Lección relacionada",
    schema: "Tablas disponibles",
    sample: "Muestra",
    editorLabel: "Consulta SQL",
    editorHelp: "Ctrl + Enter (⌘ + Enter en Mac) ejecuta la consulta.",
    run: "Ejecutar",
    check: "Comprobar solución",
    reset: "Restaurar consulta inicial",
    resetDone: "Se ha restaurado la consulta inicial.",
    undo: "Deshacer",
    loadingEngine: "Cargando el motor Rust/WebAssembly…",
    engineReady: "Motor listo.",
    engineFailed: "No se pudo cargar el motor en este navegador. Puedes seguir comprobando soluciones en el servidor.",
    running: "Ejecutando…",
    checking: "Comprobando en el servidor…",
    results: "Resultado",
    resultCaption: (rows, ms) => `${rows} ${rows === 1 ? "fila" : "filas"} · ${ms} ms en tu navegador`,
    truncated: (shown, total) => `Se muestran ${shown} de ${total} filas.`,
    emptyResult: "La consulta no devolvió filas.",
    noResultYet: "Ejecuta la consulta para ver aquí sus filas.",
    passed: "¡Correcto! Tu consulta produce exactamente el resultado esperado.",
    failed: {
      columns: "Aún no: el número de columnas no coincide con las esperadas.",
      rowCount: "Aún no: devuelves un número distinto de filas.",
      values: "Aún no: hay filas con valores distintos de los esperados.",
      order: "Casi: los valores son correctos, pero el orden no.",
    },
    checkFailed: "No se pudo comprobar la solución. Inténtalo de nuevo.",
    errorPrefix: "Error",
    errors: {
      PARSE: "La consulta no se puede analizar",
      UNSUPPORTED: "Elemento no soportado por el motor del laboratorio",
      UNKNOWN_TABLE: "Tabla desconocida",
      UNKNOWN_COLUMN: "Columna desconocida",
      AMBIGUOUS_COLUMN: "Columna ambigua: califícala con el alias de la tabla",
      GROUP_BY: "La columna debe aparecer en GROUP BY o dentro de una agregación",
      ROW_LIMIT: "La consulta genera demasiadas filas o trabajo (¿falta una condición de JOIN?)",
      READ_ONLY: "El laboratorio es de solo lectura",
      TYPE: "Tipo de dato incompatible",
      DIVIDE_BY_ZERO: "División por cero",
      MULTIPLE_STATEMENTS: "Escribe una sola consulta",
      NON_DETERMINISTIC: "Función no determinista no permitida",
      COLUMN_COUNT: "El número de columnas no coincide",
      ARITY: "Número de argumentos incorrecto",
      ORDINAL: "Posición de columna fuera de rango",
      SCALAR_SUBQUERY: "La subconsulta escalar devuelve más de una fila",
      INPUT: "Entrada no válida",
      INTERNAL: "Error interno del motor",
    },
  },
  en: {
    kicker: "SQL Lab · Rust + WebAssembly engine",
    title: "Practice data engineering SQL in your browser.",
    lead: "Synthetic datasets with nulls, orphans, redeliveries, and CDC. Run instantly in your browser and check your solution: the server grades it with the same engine.",
    engineBadge: "SQL engine written in Rust and compiled to WebAssembly",
    engineNote: "Dialect compatible with a subset of Databricks SQL: SELECT, JOIN, GROUP BY (including ALL), windows, QUALIFY, CTEs, and subqueries. Read only.",
    challenges: "Challenges",
    levels: { foundation: "Foundation", intermediate: "Intermediate", advanced: "Advanced" },
    datasets: { retail: "Sales", streaming: "IoT events", cdc: "Customer CDC" },
    expectedColumns: "Expected columns",
    orderMatters: "Row order matters.",
    orderFree: "Row order does not matter.",
    hints: "Hints",
    relatedLesson: "Related lesson",
    schema: "Available tables",
    sample: "Sample",
    editorLabel: "SQL query",
    editorHelp: "Ctrl + Enter (⌘ + Enter on Mac) runs the query.",
    run: "Run",
    check: "Check solution",
    reset: "Restore starter query",
    resetDone: "The starter query has been restored.",
    undo: "Undo",
    loadingEngine: "Loading the Rust/WebAssembly engine…",
    engineReady: "Engine ready.",
    engineFailed: "The engine could not load in this browser. You can still check solutions on the server.",
    running: "Running…",
    checking: "Checking on the server…",
    results: "Result",
    resultCaption: (rows, ms) => `${rows} ${rows === 1 ? "row" : "rows"} · ${ms} ms in your browser`,
    truncated: (shown, total) => `Showing ${shown} of ${total} rows.`,
    emptyResult: "The query returned no rows.",
    noResultYet: "Run the query to see its rows here.",
    passed: "Correct! Your query produces exactly the expected result.",
    failed: {
      columns: "Not yet: the number of columns does not match the expected ones.",
      rowCount: "Not yet: you return a different number of rows.",
      values: "Not yet: some rows have values different from the expected ones.",
      order: "Almost: the values are right, but the order is not.",
    },
    checkFailed: "The solution could not be checked. Please try again.",
    errorPrefix: "Error",
    errors: {
      PARSE: "The query cannot be parsed",
      UNSUPPORTED: "Not supported by the lab engine",
      UNKNOWN_TABLE: "Unknown table",
      UNKNOWN_COLUMN: "Unknown column",
      AMBIGUOUS_COLUMN: "Ambiguous column: qualify it with the table alias",
      GROUP_BY: "The column must appear in GROUP BY or inside an aggregate",
      ROW_LIMIT: "The query produces too many rows or too much work (missing JOIN condition?)",
      READ_ONLY: "The lab is read only",
      TYPE: "Incompatible data type",
      DIVIDE_BY_ZERO: "Division by zero",
      MULTIPLE_STATEMENTS: "Write a single query",
      NON_DETERMINISTIC: "Non-deterministic function not allowed",
      COLUMN_COUNT: "Column count does not match",
      ARITY: "Wrong number of arguments",
      ORDINAL: "Column position out of range",
      SCALAR_SUBQUERY: "The scalar subquery returns more than one row",
      INPUT: "Invalid input",
      INTERNAL: "Internal engine error",
    },
  },
};

export function formatEngineError(error: SqlEngineError, locale: Locale): string {
  const copy = SQL_LAB_UI[locale];
  const label = copy.errors[error.code] ?? copy.errors.INTERNAL;
  return error.detail ? `${label}: ${error.detail}` : label;
}
