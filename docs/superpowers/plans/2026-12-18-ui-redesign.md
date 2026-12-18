# Rediseño de UI (sistema visual, three.js/GLSL, SQL Lab en Rust) — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nueva estética con tema claro/oscuro, escenas 3D con shaders GLSL y un SQL Lab cuyo motor está escrito en Rust y compilado a WASM, sin tocar contenido, IDs ni contratos.

**Architecture:** Next.js sigue sirviendo rutas, SSR y API. Los tokens CSS gobiernan ambos temas. `app/visual/` aloja three.js y los `.glsl`, cargados bajo demanda. `engines/sql-engine` (Rust) produce `public/wasm/lakehouse_sql.wasm`, que usan igual el navegador y el Route Handler de comprobación.

**Tech Stack:** Next.js 16.2, React 19.2, TypeScript 5.9, CSS, three.js, GLSL ES 3.0, Rust 1.97 (`wasm32-unknown-unknown`, `sqlparser`, `serde_json`), node:test, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-18-ui-redesign-design.md`

## Global Constraints

- No cambiar contenido curricular, IDs, esquema de BD, sesión ni contratos de evaluación.
- WCAG 2.2 AA en ambos temas; 3D con `<figure>`/`<figcaption>`, canvas `aria-hidden="true"`, botón pausar/reanudar, estático con `prefers-reduced-motion`, fallback sin WebGL.
- three.js y WASM solo por `import()` dinámico en cliente; `devicePixelRatio` máx. 2; render solo visible.
- CSP: `script-src` añade `'wasm-unsafe-eval'`; nada más.
- Textos nuevos en `es` y `en`.
- Cookie de tema: `lakehouse_theme` = `light` | `dark`; ausente o inválida = sistema.
- SQL enviado a la API ≤ 4.000 caracteres; filas intermedias del motor ≤ 100.000.
- Soluciones SQL solo en `app/sql-lab/challenges-private.ts`, nunca importadas desde cliente.
- No rebajar ninguna prueba existente.

## Review Focus

- SQL con error de sintaxis o función no soportada → mensaje claro en ES/EN, nunca excepción sin capturar (Task 5 `rejects_unsupported`, Task 7 `422`).
- `CROSS JOIN` o join explosivo → error `ROW_LIMIT`, no cuelga la pestaña ni la función (Task 5 `row_limit`).
- Navegador sin WebGL o con reduced motion → fallback estático visible y sin errores en consola (Task 2 e2e).
- Cookie `lakehouse_theme` con basura → se ignora (Task 1 unit).
- Locale `en` en `/sql-lab` y escenas → sin textos en español (Task 8 e2e).

---

### Task 1: Tokens, tema claro/oscuro y restyling

**Files:**
- Create: `app/styles/tokens.css`, `app/theme.ts`, `app/components/ThemeSwitcher.tsx`
- Modify: `app/layout.tsx`, `app/globals.css`, `app/public.css`, `app/playground/playground.css`, `app/components/public/PublicShell.tsx`, `app/components/enterprise/AppShell.tsx`, `app/i18n/dictionaries.ts`
- Test: `tests/visual-system.test.mjs`, `tests/e2e/enterprise-accessibility.spec.ts`

**Interfaces:**
- Produces: `THEME_COOKIE_NAME = "lakehouse_theme"`, `type Theme = "light" | "dark"`, `themeFromValue(value: unknown): Theme | null` en `app/theme.ts`; `<ThemeSwitcher locale compact? />`; `<html data-theme>` solo si hay cookie válida; tokens `--ll-*` (`--ll-bg`, `--ll-surface`, `--ll-surface-2`, `--ll-text`, `--ll-muted`, `--ll-border`, `--ll-accent`, `--ll-bronze`, `--ll-silver`, `--ll-gold`, `--ll-danger`, `--ll-success`, `--ll-radius-*`, `--ll-shadow-*`).

- [ ] Test `visual-system.test.mjs`: `tokens.css` define `[data-theme="light"]` y `[data-theme="dark"]` y bloque `prefers-color-scheme`; `themeFromValue("dark") === "dark"`, `themeFromValue("x") === null`; build cliente contiene `lakehouse_theme`.
- [ ] Ejecutar `node --test tests/visual-system.test.mjs` → FAIL.
- [ ] Implementar tokens, `theme.ts`, switcher (escribe cookie 1 año, `samesite=lax`, actualiza `dataset.theme`), layout y reescritura de hojas sobre tokens.
- [ ] e2e: repetir el barrido axe con `colorScheme: "dark"`.
- [ ] `npm run lint && npm run typecheck && npm run build && npm run test:unit` → PASS. Commit.

### Task 2: Infraestructura 3D, GLSL y escena de portada

**Files:**
- Create: `app/visual/runtime.ts`, `app/visual/SceneFigure.tsx`, `app/visual/scenes/lakehouse.ts`, `app/visual/shaders/{particles.vert,particles.frag,layer.vert,layer.frag}.glsl`, `app/visual/glsl.d.ts`, `app/visual/LakehouseHero.tsx`
- Modify: `next.config.ts` (`turbopack.rules['*.glsl']` → `raw-loader`), `package.json` (`three`, `@types/three`, `raw-loader`), `app/page.tsx`
- Test: `tests/visual-scenes.test.mjs`, `tests/e2e/visual.spec.ts`

**Interfaces:**
- Produces: `type SceneController = { start(): void; stop(): void; dispose(): void; highlight?(id: string | null): void }`; `type SceneFactory = (canvas: HTMLCanvasElement, options: { reducedMotion: boolean; theme: "light" | "dark" }) => SceneController`; `supportsWebGL(): boolean`; `<SceneFigure load={() => Promise<SceneFactory>} caption fallback labels highlight? />` con botón `aria-pressed` pausar/reanudar.

- [ ] Test unit: build cliente contiene los textos de pausa ES/EN y no hay `three` en el chunk de layout raíz; los `.glsl` existen y declaran `void main`.
- [ ] e2e `visual.spec.ts`: portada muestra `figure` con `figcaption`; botón pausa alterna `aria-pressed`; con `reducedMotion: "reduce"` no hay botón de pausa y sí canvas estático; con WebGL deshabilitado (`--disable-gl`… o `getContext` stub) se ve el fallback.
- [ ] Implementar runtime (IntersectionObserver + `visibilitychange`), escena lakehouse (5 plataformas, partículas GPU) y enlazar hover/focus de la lista de capas con `highlight`.
- [ ] Verificar y commit.

### Task 3: Escenas en lecciones

**Files:**
- Create: `app/visual/lesson-scenes.ts`, `app/visual/scenes/presets.ts`, `app/visual/LessonScene.tsx`
- Modify: `app/components/enterprise/CourseWorkspace.tsx` (bajo la cabecera de la lección)
- Test: `tests/visual-scenes.test.mjs`

**Interfaces:**
- Produces: `type ScenePreset = "medallion" | "compute" | "delta-log" | "streaming" | "unity-catalog"`; `sceneForLesson(lessonId: string): ScenePreset | null` (por prefijo de módulo: m01,m07→medallion; m02→compute; m06→delta-log; m13,m15,m16→streaming; m11,m30→unity-catalog); `presetCopy[preset][locale] = { title, description }`.

- [ ] Test: `sceneForLesson("m07-l3") === "medallion"`, `("m99-l1") === null`; cada preset tiene copy ES y EN no vacío.
- [ ] Implementar y verificar en `/curso/arquitectura-medallion-calidad-y-modelado/m07-l1`. Commit.

### Task 4: Mapa 3D del Playground

**Files:**
- Create: `app/visual/scenes/platform-map.ts`, `app/visual/PlatformMap3D.tsx`
- Modify: `app/playground/scenario/[id]/page.tsx`
- Test: `tests/visual-scenes.test.mjs`

**Interfaces:**
- Consumes: `ScenarioCategory`, `IncidentSeverity`.
- Produces: `hotNodeFor(category: ScenarioCategory): PlatformNode` con `PlatformNode = "sources" | "ingest" | "bronze" | "silver" | "gold" | "serving" | "orchestrator" | "catalog" | "compute"`.

- [ ] Test: las 9 categorías tienen nodo; `hotNodeFor("governance") === "catalog"`.
- [ ] Implementar (nodo caliente pulsa en color de severidad) y verificar. Commit.

### Task 5: Motor SQL en Rust

**Files:**
- Create: `engines/sql-engine/{Cargo.toml,src/lib.rs,src/value.rs,src/eval.rs,src/exec.rs,src/abi.rs}`, `rust-toolchain.toml`, `scripts/build-sql-engine.mjs`, `public/wasm/lakehouse_sql.wasm`
- Test: `engines/sql-engine/tests/engine.rs`

**Interfaces:**
- Produces (Rust): `run(request_json: &str) -> String` con entrada `{ "tables": { name: { "columns": [..], "rows": [[..]] } }, "sql": "..." }` y salida `{ "ok": true, "columns": [..], "rows": [[..]] }` o `{ "ok": false, "error": { "code": "PARSE"|"UNSUPPORTED"|"UNKNOWN_TABLE"|"UNKNOWN_COLUMN"|"ROW_LIMIT"|"TYPE"|"READ_ONLY", "message": "..." } }`. Exports WASM: `alloc(len) -> ptr`, `dealloc(ptr, len)`, `run(ptr, len) -> u64` (ptr<<32 | len del JSON de salida).

- [ ] Tests: select/where/order/limit; joins inner/left con nulos; group by + having + count distinct; CTE; `ROW_NUMBER() OVER (PARTITION BY k ORDER BY ts DESC)`; CASE/COALESCE/ROUND; `rejects_unsupported` (`INSERT`→`READ_ONLY`, función desconocida→`UNSUPPORTED`); `row_limit` (cross join 400×400 → `ROW_LIMIT`).
- [ ] `cargo test` → FAIL; implementar; `cargo test` → PASS.
- [ ] `node scripts/build-sql-engine.mjs` genera el `.wasm` (release, `opt-level="z"`, `lto`). Commit.

### Task 6: Cargador WASM, datasets y retos

**Files:**
- Create: `app/sql-lab/engine.ts`, `app/sql-lab/datasets.ts`, `app/sql-lab/challenges.ts`, `app/sql-lab/challenges-private.ts`, `app/sql-lab/compare.ts`
- Test: `tests/sql-lab.test.mjs`

**Interfaces:**
- Produces: `createSqlEngine(bytes: BufferSource): Promise<{ run(sql: string, tables: SqlTables): SqlResult }>`; `type SqlResult = { ok: true; columns: string[]; rows: SqlValue[][] } | { ok: false; error: { code: string; message: string } }`; `DATASETS: Record<DatasetId, SqlTables>`; `CHALLENGES: SqlChallenge[]` (`id`, `datasetId`, `ordered: boolean`, `copy: Record<Locale, { title, prompt, hints: string[] }>`); `referenceSqlFor(id): string | null`; `compareResults(expected, actual, ordered): { equal: boolean; reason?: "columns" | "rowCount" | "values" }`.

- [ ] Tests: el WASM versionado responde; cada reto con su referencia da filas > 0 y `compareResults(ref, ref) .equal`; `compareResults` detecta orden cuando `ordered`; ninguna referencia aparece en `.next/static`.
- [ ] Implementar 8 retos (deduplicación, agregado por país, huérfanos con LEFT JOIN, nulos con COALESCE, top‑N por grupo, filtro de calidad, watermark incremental, último registro por clave). Commit.

### Task 7: API de comprobación

**Files:**
- Create: `app/api/sql-lab/check/route.ts`, `app/sql-lab/check-service.ts`
- Modify: `next.config.ts` (`outputFileTracingIncludes`)
- Test: `tests/sql-lab-api.test.mjs`

**Interfaces:**
- Produces: `POST /api/sql-lab/check` `{ challengeId, sql, locale? }` → 200 `{ passed: boolean; reason?: string; message: string; columns?, rows? (máx. 50) }`; 404 reto desconocido; 413 SQL > 4.000; 415/403 según `readJson`; 422 error del motor (con `code`).

- [ ] Tests del servicio (`checkSqlChallenge`) con éxito, fallo de valores, SQL inválido, reto inexistente, SQL > 4.000.
- [ ] Implementar y verificar. Commit.

### Task 8: Página `/sql-lab`

**Files:**
- Create: `app/sql-lab/page.tsx`, `app/components/sql-lab/SqlLabWorkspace.tsx`, `app/components/sql-lab/highlight.ts`, `app/sql-lab/sql-lab.css`, `app/sql-lab/i18n.ts`
- Modify: navegación en `PublicShell.tsx` y `AppShell.tsx`, `app/sitemap.ts`
- Test: `tests/e2e/sql-lab.spec.ts`

- [ ] e2e: ejecutar consulta muestra tabla con `<caption>`; "Comprobar" con la solución correcta anuncia éxito en `role="status"`; consulta errónea anuncia error; en `en` los textos están en inglés; axe sin violaciones.
- [ ] Implementar (WASM cargado bajo demanda, `Ctrl/Cmd+Enter` ejecuta) y verificar. Commit.

### Task 9: CSP, CI y documentación

**Files:**
- Modify: `next.config.ts`, `.github/workflows/ci.yml`, `README.md`, `docs/arquitectura.md`, `ROADMAP.md`
- Test: `tests/visual-system.test.mjs` (CSP contiene `'wasm-unsafe-eval'`)

- [ ] Job `rust` en CI: toolchain fijado, `cargo test`. Documentar recompilación del WASM. Commit.

### Task 10: Verificación completa y merge

- [ ] `npm run lint && npm run typecheck && npm run build && npm run test:unit && npm run test:e2e` y `cargo test` → todo PASS.
- [ ] Capturas antes/después.
- [ ] Push de la rama, merge en `main` y push de `main`.
