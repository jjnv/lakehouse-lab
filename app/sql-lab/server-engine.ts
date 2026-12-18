/** Motor SQL para el servidor: lee el WASM versionado una sola vez por instancia. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createSqlEngine } from "./engine";
import type { SqlEngine } from "./types";

let enginePromise: Promise<SqlEngine> | null = null;

export function getServerSqlEngine(): Promise<SqlEngine> {
  enginePromise ??= readFile(path.join(process.cwd(), "public", "wasm", "lakehouse_sql.wasm"))
    .then((bytes) => createSqlEngine(bytes))
    .catch((error) => {
      enginePromise = null;
      throw error;
    });
  return enginePromise;
}
