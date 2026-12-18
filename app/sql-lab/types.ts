/** Tipos compartidos del SQL Lab (navegador y servidor). */
export type SqlValue = string | number | boolean | null;

export type SqlTable = { columns: string[]; rows: SqlValue[][] };
export type SqlTables = Record<string, SqlTable>;

export type SqlEngineError = { code: string; detail: string };

export type SqlResult =
  | { ok: true; columns: string[]; rows: SqlValue[][] }
  | { ok: false; error: SqlEngineError };

export type SqlEngine = { run(sql: string, tables: SqlTables): SqlResult };
