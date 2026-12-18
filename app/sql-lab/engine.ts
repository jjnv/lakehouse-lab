/**
 * Cargador del motor SQL escrito en Rust (`engines/sql-engine`) y compilado a
 * WebAssembly. Funciona igual en el navegador y en Node: el anfitrión copia la
 * petición JSON en la memoria del módulo, llama a `run` y lee la respuesta.
 */
import type { SqlEngine, SqlResult, SqlTables } from "./types";

type EngineExports = {
  memory: WebAssembly.Memory;
  alloc(length: number): number;
  dealloc(pointer: number, length: number): void;
  run(pointer: number, length: number): bigint;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export async function createSqlEngine(bytes: BufferSource): Promise<SqlEngine> {
  const compiled = await WebAssembly.compile(bytes);
  let exports = (await WebAssembly.instantiate(compiled, {})).exports as unknown as EngineExports;

  async function reset() {
    exports = (await WebAssembly.instantiate(compiled, {})).exports as unknown as EngineExports;
  }

  return {
    run(sql: string, tables: SqlTables): SqlResult {
      const input = encoder.encode(JSON.stringify({ sql, tables }));
      try {
        const pointer = exports.alloc(input.length);
        new Uint8Array(exports.memory.buffer, pointer, input.length).set(input);
        const packed = exports.run(pointer, input.length);
        exports.dealloc(pointer, input.length);
        const outPointer = Number(packed >> BigInt(32));
        const outLength = Number(packed & BigInt(0xffffffff));
        if (!outPointer || !outLength) return { ok: false, error: { code: "INTERNAL", detail: "sin respuesta" } };
        const text = decoder.decode(new Uint8Array(exports.memory.buffer, outPointer, outLength));
        exports.dealloc(outPointer, outLength);
        return JSON.parse(text) as SqlResult;
      } catch (error) {
        // Un trap deja la instancia en estado desconocido: se recrea para la siguiente consulta.
        void reset();
        return { ok: false, error: { code: "INTERNAL", detail: error instanceof Error ? error.message : "trap" } };
      }
    },
  };
}
