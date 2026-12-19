# Arquitectura y desarrollo

Lakehouse Lab es un monolito modular con Next.js App Router, React,
TypeScript, Turso/libSQL y Drizzle. La aplicacion combina lectura publica,
curriculo versionado en codigo y un espacio personal anonimo para guardar
progreso cuando el visitante lo decide.

## Capas principales

- `app/`: paginas, Route Handlers, metadatos, sitemap, robots y estilos.
- `app/components/public/`: shell y componentes de paginas publicas.
- `app/components/enterprise/`: shell de aprendizaje, catalogo, curso,
  evaluaciones, expediente, ajustes y controles con estado cliente.
- `app/enterprise/`: casos de uso, contratos, autenticacion, busqueda,
  proyecciones publicas del curriculo y acceso al store.
- `app/sql-lab/`: datasets, retos, comparación de resultados y servicio de
  corrección del SQL Lab; `challenges-private.ts` (SQL de referencia) solo se
  importa desde el servidor.
- `engines/sql-engine/`: motor SQL en Rust compilado a WebAssembly con una ABI C
  (`alloc`/`dealloc`/`run`); el mismo binario se usa en navegador y servidor.
- `app/visual/`: escenas WebGL, shaders GLSL, batimetría de la portada, grafos
  de lecciones y del Playground y la alternativa SVG sin WebGL.
- `app/styles/tokens.css`: tokens `--ll-*` de color, radio, sombra y
  movimiento para los temas claro y oscuro (incluidos `paper`, `ink`,
  `contour`, `shallow` y `deep` de la carta).
- `app/styles/carta.css`, `carta-components.css` y `carta-app.css`: capa base,
  componentes (pliego, cartela, notas al margen, seleccionables) y aplicación
  (barra lateral, temario y lección) de la identidad «Carta batimétrica».
- `app/styles/carta-viva.css` (la última hoja del layout): formas redondeadas,
  separadores ondulados y todo el movimiento (transiciones entre páginas,
  revelados con `animation-timeline: view()`, microinteracciones). Todo el
  movimiento vive dentro de `prefers-reduced-motion: no-preference`.
- `app/curriculum/`: contenido editorial versionado, bancos de preguntas,
  recursos comunitarios, guias de notebooks y glosario.
- `db/` y `drizzle/`: esquema, cliente y migraciones.
- `tests/` y `tests/e2e/`: pruebas de contenido, contratos, seguridad,
  renderizado, recursos, accesibilidad y flujos end-to-end.

## Rutas publicas

- `/`: portada indexable con entrada a la primera leccion.
- `/ruta`: perfiles de aprendizaje y duracion estimada.
- `/catalogo`: modulos y progreso opcional.
- `/recursos`: notebooks y proyectos enlazados al curriculo.
- `/glosario`: conceptos comunes de Databricks con definiciones, fuentes y
  anclajes.
- `/simulacros`, `/simulacro/associate`, `/simulacro/professional`: simulacros
  internos.
- `/playground` y `/playground/scenario/[id]`: Data Engineering Playground
  (simulacion conceptual en el navegador; ver `docs/playground.md`).
- `/curso/[slug]` y `/curso/[slug]/[lessonId]`: modulos y lecciones con URLs
  estables.
- `/sql-lab` (`?reto=<id>`): retos SQL ejecutados en el navegador con el motor
  WebAssembly; los borradores se guardan solo en `localStorage`.
- `/metodologia`, `/changelog`, `/acerca-de`, `/privacidad`, `/terminos`,
  `/recuperar`: confianza, legal, privacidad y recuperacion.

## Rutas privadas y API

La lectura publica no requiere identidad. El espacio personal se crea mediante
la cookie privada `lakehouse_session`, no con correos ni `userId` enviados por el
navegador.

- `/inicio`, `/mi-aprendizaje`, `/expediente`, `/ajustes`: vistas del espacio
  personal.
- `/api/session`: crea o lee la sesion anonima.
- `/api/me/*`: dashboard, progreso, preferencias, exportacion y codigo de
  recuperacion.
- `/api/assessments/*`: inicio, entrega y correccion de evaluaciones en
  servidor.
- `/api/labs/*`: atestacion de laboratorios.
- `/api/sql-lab/check`: POST publico y sin persistencia que ejecuta la consulta
  y la referencia con el motor en servidor y devuelve el veredicto, el motivo de
  la diferencia y una vista previa del resultado del propio alumno.
- `/api/playground/attempts`: GET resumen privado del Playground; POST guarda
  un intento terminado reproduciendo el motor en servidor.
- `/api/search`: busqueda publica cacheable de modulos, lecciones, conceptos,
  recursos y glosario.
- `/api/resources/[resourceId]/preview`: preview interna de notebooks cuando la
  licencia lo permite.
- `/api/credentials/[id]/pdf`: exportacion PDF de credenciales.

## Datos y persistencia

El curriculo canonico vive en TypeScript bajo `app/curriculum/` y se proyecta a
contratos publicos desde `app/enterprise/curriculum.ts`. No se guarda el temario
en la base de datos. La base persiste sesiones, progreso, preferencias,
recuperacion, intentos de evaluacion, credenciales e intentos terminados del
Playground (`playground_attempts`, migracion `0003`).

Sin `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`, el desarrollo local usa SQLite en
`.data/`. Con esas variables, el mismo cliente usa Turso/libSQL remoto.

## Seguridad y privacidad

- La sesion se resuelve en servidor con `lakehouse_session`.
- Las mutaciones usan revision optimista e identificador idempotente.
- Las claves de evaluaciones se mantienen en el servidor hasta la correccion.
- Las respuestas privadas se sirven sin cache compartida.
- Las rutas mutables validan origen, tipo de contenido y payload.
- El usuario puede recuperar, exportar y eliminar su actividad.
- El SQL de referencia del SQL Lab no llega al bundle cliente (prueba en
  `tests/rendered-html.test.mjs`).
- La CSP permite `'wasm-unsafe-eval'` para instanciar WebAssembly; no añade
  origenes externos.
- `lakehouse_theme` (`light`/`dark`, sin `HttpOnly` porque la escribe el
  selector) solo guarda la preferencia visual; el servidor la lee para fijar
  `data-theme` sin parpadeo y descarta valores desconocidos.

## Contenido editorial

La version editorial actual es `2026.08` y la revision global es
`25 de agosto de 2026`. El contenido enlaza fuentes oficiales de Databricks,
Delta Lake o Apache Spark cuando corresponde. El glosario se mantiene en
`app/curriculum/glossary.ts` y se expone en `/glosario`, sitemap y busqueda
global.

- **Glosario bilingüe**: `app/curriculum/glossary.ts` define tipos, categorías
  y niveles (`fundamentos`, `intermedio`, `avanzado`); las entradas viven en
  `app/curriculum/glossary-entries/` con texto español en primer nivel y su
  versión inglesa en `en`. Los `id` son anclas públicas persistentes
  (`/glosario#id`) y `related` enlaza IDs de otras entradas. El filtrado en
  cliente está en `app/components/public/GlossaryExplorer.tsx`.
- **Lo esencial por lección**: `app/curriculum/lesson-essentials/` contiene,
  por ID persistente de lección (`m01-l1`…), una explicación llana, una
  analogía, la conexión con lo aprendido antes y términos del glosario, en
  español e inglés. `course-data.ts` y `i18n/curriculum.ts` lo proyectan como
  `lesson.essentials`.
- **Secuencia de la lección**: `CourseWorkspace.tsx` muestra cada lección en
  nueve pasos numerados (lo esencial, la idea, conceptos clave, cómo funciona,
  caso práctico, código, errores comunes, autocomprobación y resumen).
- **Fundamentos**: `app/curriculum/foundations.ts` alimenta la página pública
  `/fundamentos`, un recorrido previo al módulo 1 cuyos capítulos son anclas
  referenciadas desde el glosario.

## Desarrollo local

Requisitos:

```bash
npm ci
npm run dev
```

Comandos habituales:

```bash
npm run lint
npm run typecheck
npm run build
npm run test:unit
npm run test:e2e
npm run db:migrate
```

Motor SQL (requiere el toolchain de `rust-toolchain.toml`):

```bash
(cd engines/sql-engine && cargo test)
node scripts/build-sql-engine.mjs   # recompila public/wasm/lakehouse_sql.wasm
```

Escenas WebGL: los shaders viven en `app/visual/shaders/*.glsl` y Turbopack los
importa como texto con `raw-loader` (`next.config.ts`). La portada dibuja la
carta batimétrica con WebGL2 sin dependencias (`scenes/chart.ts`,
`chart.frag.glsl`): el campo de profundidad sale de `bathymetry.ts`, que también
genera las isóbatas y la derrota del SVG superpuesto, así que la carta se ve
igual sin WebGL. `CHART_ZONES` tiñe el lago por capas (almacenamiento, bronze,
silver, gold) en el shader y en el SVG (`chartZoneFills`), y la leyenda de la
portada usa esos mismos tintes; el gobierno son las líneas de la carta. El
puntero lanza pings de sonar sobre la portada (`data-sonar-surface`).

Transiciones entre páginas: las del área de aplicación (`AppShell`, enlaces
`<a>`) son View Transitions entre documentos (`@view-transition`). Las del sitio
público usan un puente en `PublicShell`: Next 16.2 no llama a
`startViewTransition` con `<ViewTransition>`, así que el clic abre la
transición, navega con `router.push` y la cierra al montar la página nueva (o a
los 2,5 s). Sin soporte o con movimiento reducido, la navegación es la normal. Los grafos de lecciones y del Playground (`scenes/graph.ts`)
usan three.js con cámara ortográfica y los shaders `mark` (símbolo de nodo) y
`packet` (sondas que recorren las aristas). Cada escena se carga de forma
diferida al entrar en pantalla, empieza en pausa con movimiento reducido y
muestra un diagrama SVG equivalente si no hay WebGL2.

`npm test` ejecuta build y las pruebas unitarias `tests/*.test.mjs`. Para
cambios de esquema o migraciones, ejecuta tambien `npm run db:migrate` sobre una
base vacia, una existente y una segunda ejecucion.

## Despliegue

Vercel ejecuta `node scripts/migrate.mjs && next build` mediante
`npm run vercel-build`. La URL canonica se calcula desde
`NEXT_PUBLIC_SITE_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL` o el
dominio temporal. La preparacion de dominio propio esta en
[`docs/seo-dominio.md`](seo-dominio.md).
