# Arquitectura y desarrollo

Lakehouse Lab es un monolito modular con Next.js App Router, React,
TypeScript, Turso/libSQL y Drizzle. La aplicación combina lectura pública,
currículo versionado en código y un espacio personal anónimo para guardar
progreso cuando el visitante lo decide.

## Capas principales

- `app/`: páginas, Route Handlers, metadatos, sitemap, robots y estilos.
- `app/components/public/`: shell y componentes de páginas públicas.
- `app/components/enterprise/`: shell de aprendizaje, catálogo, curso,
  evaluaciones, expediente, ajustes y controles con estado cliente.
- `app/enterprise/`: casos de uso, contratos, autenticación, búsqueda,
  proyecciones públicas del currículo y acceso al store.
- `app/sql-lab/`: datasets, retos, comparación de resultados y servicio de
  corrección del SQL Lab; `challenges-private.ts` (SQL de referencia) solo se
  importa desde el servidor.
- `app/playground/`: dominio, motores, escenarios y evaluación del Data
  Engineering Playground (ver [`docs/playground.md`](playground.md)).
- `engines/sql-engine/`: motor SQL en Rust compilado a WebAssembly con una ABI C
  (`alloc`/`dealloc`/`run`); el mismo binario se usa en navegador y servidor.
- `app/visual/`: escenas WebGL, shaders GLSL, batimetría de la portada, grafos
  de lecciones y del Playground y la alternativa SVG sin WebGL.
- `app/styles/`: tokens y hojas de la identidad visual (ver
  [Interfaz](#interfaz)).
- `app/curriculum/`: contenido editorial versionado, bancos de preguntas,
  recursos comunitarios, guías de notebooks y glosario.
- `db/` y `drizzle/`: esquema, cliente y migraciones.
- `tests/` y `tests/e2e/`: pruebas de contenido, contratos, seguridad,
  renderizado, recursos, accesibilidad y flujos end-to-end.

## Rutas públicas

- `/`: portada indexable con entrada a la primera lección.
- `/ruta`: perfiles de aprendizaje y duración estimada.
- `/associate` y `/professional`: preparación por certificación, con módulos,
  laboratorios y simulacro.
- `/fundamentos`: recorrido previo al módulo 1.
- `/catalogo`: temario de módulos y recursos, con progreso opcional.
- `/recursos`: notebooks y proyectos enlazados al currículo.
- `/glosario`: conceptos comunes de Databricks con definiciones, fuentes y
  anclajes.
- `/simulacros`, `/simulacro/associate`, `/simulacro/professional`: simulacros
  internos.
- `/playground` y `/playground/scenario/[id]`: Data Engineering Playground
  (simulación conceptual en el navegador).
- `/curso/[slug]` y `/curso/[slug]/[lessonId]`: módulos y lecciones con URLs
  estables.
- `/sql-lab` (`?reto=<id>`): retos SQL ejecutados en el navegador con el motor
  WebAssembly; los borradores se guardan solo en `localStorage`.
- `/certificados/[id]`: verificación pública de una credencial.
- `/metodologia`, `/changelog`, `/acerca-de`, `/privacidad`, `/terminos`,
  `/recuperar`: confianza, legal, privacidad y recuperación.
- `/offline`: aviso sin conexión (excluido de robots).
- `/demo`: redirección permanente a `/catalogo` para enlaces antiguos.

## Rutas privadas y API

La lectura pública no requiere identidad. El espacio personal se crea mediante
la cookie privada `lakehouse_session`, no con correos ni `userId` enviados por el
navegador.

- `/inicio`, `/mi-aprendizaje`, `/expediente`, `/ajustes`: vistas del espacio
  personal.
- `/entrar` (`?return_to=`): crea la sesión si no existe y vuelve a una ruta
  relativa segura. `/salir` solo redirige a la portada para enlaces antiguos:
  el espacio anónimo sigue ligado a su cookie hasta que se elimina.
- `/api/session`: crea o lee la sesión anónima.
- `/api/me/*`: dashboard, progreso, preferencias, exportación y código de
  recuperación.
- `/api/lessons/[moduleId]/[lessonId]/review`: registra el repaso espaciado de
  una lección.
- `/api/progress/import`: importa al espacio personal el progreso guardado
  antes en el navegador.
- `/api/locale`: guarda el idioma elegido.
- `/api/assessments/*`: inicio, entrega y corrección de evaluaciones en
  servidor.
- `/api/labs/*`: atestación de laboratorios.
- `/api/sql-lab/check`: POST público y sin persistencia que ejecuta la consulta
  y la referencia con el motor en servidor y devuelve el veredicto, el motivo de
  la diferencia y una vista previa del resultado del propio alumno.
- `/api/playground/attempts`: GET resumen privado del Playground; POST guarda
  un intento terminado reproduciendo el motor en servidor.
- `/api/search`: búsqueda pública cacheable de módulos, lecciones, conceptos,
  recursos y glosario.
- `/api/resources/[resourceId]/preview`: vista previa interna de notebooks
  cuando la licencia lo permite.
- `/api/credentials/[id]/pdf`: exportación PDF de credenciales.

## Datos y persistencia

El currículo canónico vive en TypeScript bajo `app/curriculum/` y se proyecta a
contratos públicos desde `app/enterprise/curriculum.ts`. No se guarda el temario
en la base de datos. La base persiste sesiones, progreso, preferencias,
recuperación, intentos de evaluación, credenciales e intentos terminados del
Playground (`playground_attempts`, migración `0003`).

Sin `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`, el desarrollo local usa SQLite en
`.data/`. Con esas variables, el mismo cliente usa Turso/libSQL remoto. En
producción `TURSO_DATABASE_URL` es obligatoria.

## Seguridad y privacidad

- La sesión se resuelve en servidor con `lakehouse_session`. La cabecera
  `x-lakehouse-test-session` de las pruebas solo se acepta fuera de producción.
- Las mutaciones usan revisión optimista e identificador idempotente.
- Las claves de evaluaciones se mantienen en el servidor hasta la corrección.
- Las respuestas privadas se sirven sin caché compartida.
- Las rutas mutables validan origen, tipo de contenido y payload.
- El usuario puede recuperar, exportar y eliminar su actividad.
- El SQL de referencia del SQL Lab no llega al bundle cliente (prueba en
  `tests/rendered-html.test.mjs`).
- La CSP permite `'wasm-unsafe-eval'` para instanciar WebAssembly; no añade
  orígenes externos.
- `lakehouse_theme` (`light`/`dark`, sin `HttpOnly` porque la escribe el
  selector) solo guarda la preferencia visual; el servidor la lee para fijar
  `data-theme` sin parpadeo y descarta valores desconocidos.

## Contenido editorial

La versión editorial actual es `2026.08` y la revisión global es
`25 de agosto de 2026` (`app/project-info.ts`). El contenido enlaza fuentes
oficiales de Databricks, Delta Lake o Apache Spark cuando corresponde.

- **Glosario bilingüe**: `app/curriculum/glossary.ts` define tipos, categorías
  y niveles (`fundamentos`, `intermedio`, `avanzado`); las entradas viven en
  `app/curriculum/glossary-entries/` con texto español en primer nivel y su
  versión inglesa en `en`. Los `id` son anclas públicas persistentes
  (`/glosario#id`) y `related` enlaza IDs de otras entradas. El glosario se
  expone en `/glosario`, el sitemap y la búsqueda global; el filtrado en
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
  `/fundamentos`, cuyos capítulos son anclas referenciadas desde el glosario.

## Interfaz

La identidad visual es «Carta batimétrica»: la interfaz se dibuja como una
carta náutica, con Newsreader, Instrument Sans y Geist Mono.

- `app/styles/tokens.css`: tokens `--ll-*` de color, radio, sombra y
  movimiento para los temas claro y oscuro (incluidos `paper`, `ink`,
  `contour`, `shallow` y `deep` de la carta, y `bronze`, `silver` y `gold`).
- `app/styles/carta.css`, `carta-components.css` y `carta-app.css`: capa base,
  componentes (pliego, cartela, notas al margen, seleccionables) y aplicación
  (barra lateral, temario y lección).
- `app/styles/carta-viva.css`, la última hoja del layout: formas redondeadas,
  separadores ondulados y todo el movimiento (transiciones entre páginas,
  revelados con `animation-timeline: view()`, microinteracciones). El
  movimiento vive dentro de `prefers-reduced-motion: no-preference`; con
  movimiento reducido solo quedan las formas.
- Las hojas de ruta (`app/playground/playground.css`, `app/sql-lab/sql-lab.css`)
  se cargan después del layout, por eso las reglas de la Carta que las ajustan
  llevan el prefijo `:root`. `tests/visual-system.test.mjs` prohíbe colores
  hexadecimales en estas hojas y exige que cada `var(--ll-*)` exista.

Escenas WebGL: los shaders viven en `app/visual/shaders/*.glsl` y Turbopack los
importa como texto con `raw-loader` (`next.config.ts`).

- La portada dibuja la carta batimétrica con WebGL2 sin dependencias
  (`scenes/chart.ts`, `chart.frag.glsl`). El campo de profundidad sale de
  `bathymetry.ts`, que también genera las isóbatas y la derrota del SVG
  superpuesto, así que la carta se ve igual sin WebGL.
- `CHART_ZONES` tiñe el lago por capas (almacenamiento, bronze, silver, gold)
  en el shader y en el SVG (`chartZoneFills`); la leyenda de la portada usa los
  mismos tintes y el gobierno son las líneas de la carta.
  `tests/visual-scenes.test.mjs` comprueba que zonas, CSS y leyenda coinciden.
- El puntero lanza pings de sonar sobre la portada (`data-sonar-surface`) solo
  mientras la animación está activa.
- Los grafos de lecciones y del Playground (`scenes/graph.ts`) usan three.js
  con cámara ortográfica y los shaders `mark` (símbolo de nodo) y `packet`
  (sondas que recorren las aristas).
- Cada escena se carga de forma diferida al entrar en pantalla, tiene botón de
  pausa, empieza en pausa con movimiento reducido y muestra un diagrama SVG
  equivalente si no hay WebGL2.

Transiciones entre páginas: las del área de aplicación (`AppShell`, enlaces
`<a>`) son View Transitions entre documentos (`@view-transition`). Las del sitio
público usan un puente en `PublicShell`: Next 16.2 no llama a
`startViewTransition` con `<ViewTransition>`, así que el clic abre la
transición, navega con `router.push` y la cierra al montar la página nueva (o a
los 2,5 s). Sin soporte o con movimiento reducido, la navegación es la normal.

## Desarrollo local

Requisitos: Node.js `>=22.13.0`.

```bash
npm ci
npm run dev
```

Comandos habituales:

```bash
npm run lint
npm run typecheck
npm run build
npm run test:unit                   # tests/*.test.mjs y tests/playground/*.test.mjs
npm run test:e2e
npm run verify:community-previews   # enlaces y vistas previas de recursos
npm run db:migrate
```

`npm test` ejecuta el build y después las pruebas unitarias; `npm run ci`
encadena lint, typecheck, build y unitarias, como la integración continua.

`npm run test:e2e` arranca `next dev` con una base nueva en `.data/e2e.db`.
Para reutilizar un servidor ya arrancado, define `E2E_BASE_URL`; contra un build
de producción, las vistas privadas necesitan una sesión real, porque allí se
ignora la cabecera de sesión de pruebas.

Para cambios de esquema o migraciones, ejecuta también `npm run db:migrate`
sobre una base vacía, una existente y una segunda ejecución.

Motor SQL (requiere el toolchain de `rust-toolchain.toml`):

```bash
(cd engines/sql-engine && cargo test)
node scripts/build-sql-engine.mjs   # recompila public/wasm/lakehouse_sql.wasm
```

Capturas del README e imagen social: con la aplicación arrancada (mejor el
build de producción), `node scripts/capturas.mjs http://127.0.0.1:3000`
regenera `docs/capturas/*.png` y `public/og-public.png`. Si el Chromium de
Playwright no está instalado, indica otro con `CHROMIUM_PATH`.

## Despliegue

Vercel ejecuta `node scripts/migrate.mjs && next build` mediante
`npm run vercel-build`. La URL canónica se calcula desde
`NEXT_PUBLIC_SITE_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL` o el
dominio temporal. La preparación de dominio propio está en
[`docs/seo-dominio.md`](seo-dominio.md).
