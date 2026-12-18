# Rediseño de la UI: sistema visual, 3D con three.js/GLSL y SQL Lab en Rust

Fecha: 2026-12-18 · Estado: aprobado por el propietario en conversación.

## Intención

El propietario quiere que la interfaz de Lakehouse Lab mejore "muchísimo",
manteniendo todo el contenido. Pidió usar Rust, three.js y otros lenguajes que
complementen la estética. Se acordó no reescribir la UI entera en Rust (coste de
meses para llegar a paridad, peor SEO/primera carga, pruebas y accesibilidad a
rehacer) y usar cada tecnología donde aporta:

- **TypeScript/React/Next.js** siguen como base de rutas, SSR, API y pruebas.
- **CSS** con un sistema de diseño nuevo (tokens, tema claro/oscuro, movimiento).
- **three.js + GLSL** para escenas 3D con shaders propios.
- **Rust → WebAssembly** para un motor SQL real que se ejecuta en el navegador y
  en el servidor (SQL Lab).

Al terminar, la rama se fusiona en `main` (petición explícita del propietario).

## Objetivos

1. Sistema de diseño nuevo aplicado a todas las superficies (portada, temario,
   lecciones, simulacros, Playground, espacio personal), con tema oscuro y
   claro, y selector de tema.
2. Escenas 3D:
   - Portada: lakehouse 3D (almacenamiento → bronze → silver → gold →
     gobierno) con flujos de partículas en GLSL.
   - Lecciones clave: diagrama 3D interactivo según el tema de la lección.
   - Playground: mapa 3D de la plataforma donde el área de la incidencia
     "arde".
3. SQL Lab (`/sql-lab`): editor SQL, datasets sintéticos y retos bilingües,
   ejecutados con un motor escrito en Rust compilado a WASM. La comprobación de
   retos se hace en el servidor con el mismo binario.

## No objetivos

- UI escrita en Rust (Leptos/Dioxus/Yew).
- Cambiar contenido curricular, IDs persistentes, esquema de base de datos,
  sesión, contratos de evaluación o progreso.
- Guardar progreso del SQL Lab (es práctica sin persistencia; se puede añadir
  después con su propia migración).

## Antiobjetivos (fallo aunque "funcione")

- Perder WCAG 2.2 AA: el 3D no puede ser la única vía de la información.
- Penalizar la carga de páginas públicas: three.js y WASM se cargan bajo demanda.
- Enviar soluciones de retos SQL al cliente antes de comprobarlas.
- Romper URLs, pruebas existentes o rebajar sus expectativas.

## Restricciones

- CSP (`next.config.ts`): añadir `'wasm-unsafe-eval'` a `script-src` (solo
  permite compilar WebAssembly, no `eval`). Sin otros orígenes nuevos.
- Vercel no compila Rust en el build: el `.wasm` compilado se versiona en el
  repo, con script de recompilación y toolchain fijado (`rust-toolchain.toml`).
  CI ejecuta `cargo test` y una prueba Node que carga el binario versionado.
- 3D accesible: `<figure>` con descripción textual, canvas `aria-hidden`,
  botón para pausar animación (WCAG 2.2.2), sin animación con
  `prefers-reduced-motion`, alternativa estática si no hay WebGL.
- Rendimiento 3D: import dinámico, render solo en pantalla
  (IntersectionObserver) y con la pestaña visible, `devicePixelRatio ≤ 2`.
- Textos nuevos en ES y EN, siguiendo `app/i18n`.
- Los Route Handlers nuevos son adaptadores finos y validan origen, tipo de
  contenido y tamaño, como los existentes (`app/api/_shared.ts`).

## Enfoques considerados

| Enfoque | Qué implica | Decisión |
|---|---|---|
| A. UI completa en Rust (Leptos/Dioxus) | Reescribir ~8k líneas de UI, SSR en servidor Rust, rehacer pruebas y a11y | Rechazado: meses hasta paridad, sin ganancia visual |
| B. Next.js + nuevo diseño + three.js/GLSL + Rust/WASM localizado | Cada lenguaje donde aporta; el resto intacto | **Elegido** |
| C. Solo rediseño CSS | Barato, pero sin 3D ni Rust | Insuficiente para lo pedido |

## Diseño

### 1. Sistema visual

- Capa de tokens (`app/styles/tokens.css`): color, superficies, bordes,
  radios, sombras, tipografía y movimiento, con `[data-theme="dark"|"light"]`.
  Por defecto sigue `prefers-color-scheme`; el selector guarda la elección en
  `localStorage` (`lakehouse-theme`) y un script inline en `<head>` la aplica
  antes de pintar (evita parpadeo). Es una preferencia de presentación, no de
  identidad ni progreso.
- Dirección estética "observatorio de datos": fondos tinta profundos con
  superficies translúcidas por capas, gradiente aurora con los colores
  medallion (bronze, silver, gold) y el acento de marca naranja, grano sutil,
  tipografía Geist con escala de display más marcada y Geist Mono para datos.
  El tema claro usa papel cálido con el mismo sistema.
- Las hojas existentes (`globals.css`, `public.css`, `playground.css`) pasan a
  consumir los tokens. Se cambian marcado y clases solo donde el diseño lo
  necesita, conservando roles, `aria-*`, landmarks y textos que cubren las
  pruebas.

### 2. 3D con three.js y GLSL

- Módulo `app/visual/`: utilidades de ciclo de vida (crear/destruir renderer,
  pausa por visibilidad, reduced motion, detección de WebGL) y tres escenas.
- Shaders en archivos `.glsl` (`app/visual/shaders/`) importados como texto
  con `raw-loader` vía `turbopack.rules`.
- `LakehouseHero`: plataformas translúcidas apiladas y partículas GPU que suben
  entre capas; al pasar o enfocar una capa de la lista HTML existente se
  resalta su plataforma. La lista sigue siendo el equivalente accesible.
- `LessonScene`: presets (medallion, streaming, Delta log, compute planes,
  jerarquía Unity Catalog) asignados a lecciones en
  `app/visual/lesson-scenes.ts` (mapa `lessonId → preset`), con descripción
  textual bilingüe.
- `PlatformMap3D`: topología fuentes → ingesta → bronze → silver → gold →
  consumo; el nodo del área del escenario pulsa con el color de severidad.
- Todas: `<figure>` + `<figcaption>`, botón pausar/reanudar, estático con
  reduced motion, fallback sin WebGL.

### 3. SQL Lab con Rust → WASM

- Crate `engines/sql-engine` (Rust, `cdylib`): `sqlparser` para el parseo y un
  ejecutor propio en memoria. Soporta `SELECT`, `DISTINCT`, alias,
  expresiones aritméticas y lógicas, `CASE`, `WHERE`, `INNER/LEFT JOIN`,
  `GROUP BY` con `COUNT/SUM/AVG/MIN/MAX` (y `COUNT(DISTINCT)`), `HAVING`,
  `ORDER BY`, `LIMIT`, `WITH` (CTE) y `ROW_NUMBER/RANK/DENSE_RANK OVER
  (PARTITION BY … ORDER BY …)`, más funciones escalares comunes (`COALESCE`,
  `LOWER`, `UPPER`, `ROUND`, `ABS`, `LENGTH`, `TRIM`, `SUBSTRING`, `CAST`).
  Solo lectura; límite de filas intermedias para evitar explosiones.
- ABI mínima sin `wasm-bindgen` (`alloc`, `dealloc`, `run` con JSON de entrada
  y salida), con un cargador TS que funciona igual en navegador y Node.
- Binario versionado en `public/wasm/lakehouse_sql.wasm`; el servidor lo lee
  desde disco (`outputFileTracingIncludes` para la función).
- Datasets sintéticos deterministas en TS (`app/sql-lab/datasets.ts`):
  pedidos, clientes, productos y eventos bronze con duplicados y nulos.
- Retos bilingües en `app/sql-lab/challenges.ts` (enunciado, pistas, dataset)
  y soluciones solo en servidor (`app/sql-lab/challenges-private.ts`).
- `POST /api/sql-lab/check` `{ challengeId, sql }`: ejecuta la consulta del
  usuario y la de referencia con el mismo WASM y compara resultados (sin
  importar el orden salvo que el reto lo exija). Sin sesión ni persistencia;
  valida origen, `content-type` y tamaño (≤ 4.000 caracteres).
- Página `/sql-lab`: lista de retos, esquema de tablas, editor con resaltado,
  ejecución local inmediata, resultados en tabla accesible y botón
  "Comprobar".

## Verificación

- `cargo test` del motor.
- Pruebas Node: el WASM versionado ejecuta consultas; cada reto se resuelve con
  su solución; las soluciones no aparecen en el bundle cliente; la API rechaza
  payloads inválidos.
- Pruebas existentes (`lint`, `typecheck`, `build`, `test:unit`, `test:e2e`)
  en verde sin rebajar expectativas.
- E2E nuevas: portada con escena y botón de pausa, SQL Lab ejecuta y comprueba,
  axe sin violaciones en temas claro y oscuro.

## Decisiones del implementador (marcadas como propias)

- three.js sin React Three Fiber: menos dependencias y control total del ciclo
  de vida con shaders propios.
- `/sql-lab` como ruta (marca en inglés, como `/playground`).
- Selector de tema en `localStorage`, sin cookie ni servidor.
- Resaltado SQL ligero propio, sin editor de terceros.
