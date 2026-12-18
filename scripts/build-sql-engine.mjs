// Compila el motor SQL (Rust) a WebAssembly y copia el binario a public/wasm.
// Requiere el toolchain fijado en rust-toolchain.toml (incluye wasm32-unknown-unknown).
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const crate = path.join(root, "engines", "sql-engine");
const target = "wasm32-unknown-unknown";

execFileSync("cargo", ["build", "--release", "--target", target], { cwd: crate, stdio: "inherit" });

const built = path.join(crate, "target", target, "release", "lakehouse_sql.wasm");
const outputDirectory = path.join(root, "public", "wasm");
const output = path.join(outputDirectory, "lakehouse_sql.wasm");
mkdirSync(outputDirectory, { recursive: true });
copyFileSync(built, output);
console.log(`lakehouse_sql.wasm: ${(statSync(output).size / 1024).toFixed(0)} KiB → ${path.relative(root, output)}`);
