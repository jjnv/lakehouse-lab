# Data Engineering Playground

Entorno interactivo para practicar el trabajo diario de un Data Engineer:
investigar, diagnosticar, decidir, recuperar y prevenir. Esta página documenta
la **fase 1** (Production Incident Simulator), su arquitectura, su modelo de
evaluación, su metodología editorial y sus límites.

> Todos los datos, métricas, tiempos y costes son **sintéticos y educativos**.
> El Playground no ejecuta Spark, Kafka, Delta Lake ni Databricks: es una
> *simulación conceptual* basada en reglas deterministas. No es un benchmark.

## Qué incluye la fase 1 (y 1.1)

- `/playground`: dashboard público (sin registro) con continuar última
  actividad, **catálogo agrupado por área** (selector lateral con recuento y
  resueltas; chips horizontales en móvil), filtro por nivel, búsqueda por
  tecnología/síntoma/competencia y «ocultar resueltas». Los filtros son enlaces
  (`?area=streaming&nivel=foundation`) que funcionan sin JavaScript y se
  resuelven en cliente sin recargar. Competencias, historial y próximas fases
  quedan plegados al final para no alargar la página.
- `/playground/scenario/[id]`: workspace con **aviso de guardia** (severidad
  SEV1–SEV3, servicio afectado, hora de la alerta y reloj simulado HH:MM),
  métricas con serie temporal, **consola de acciones por pestañas** (Investigar,
  Mitigar y cambiar, Recuperar, Validar, Comunicar y prevenir, Diagnóstico) con
  recuento de acciones disponibles y riesgo marcado, y un **panel lateral** con
  pestañas: evidencias (plegables, la más reciente abierta, con el comando o
  consulta que las produce en estilo terminal), cronología con los **mensajes
  del canal** de la incidencia y contexto. En móvil se muestra un panel cada
  vez con un conmutador fijo. Al cerrar, informe post mortem descargable en
  Markdown con enlace a la siguiente incidencia.
- Modos: Guiado, Práctica libre, Evaluación y Producción. Experto y
  Repetición comparada quedan para la fase 5 (hoy se puede reiniciar con otra
  semilla y comparar en el historial).

| ID estable | Área · nivel | Problema | Rutas válidas de referencia |
|---|---|---|---|
| `auto-loader-schema-drift` | Ingesta · base | Columna nueva detiene Auto Loader (`addNewColumns`), job sin reintentos y `amount` como texto con coma decimal que acaba en `_rescued_data` | Parsear desde `_rescued_data` y reiniciar; reiniciar y reprocesar silver |
| `kafka-hot-partition` | Streaming · avanzado | Clave `tenant_id` concentra el 71 % en una partición; una tarea por partición; el lag se acerca a la retención; alerta sobre la media | `minPartitions` + escalar; ampliar retención primero |
| `streaming-state-growth` | Streaming · avanzado | `dropDuplicates(["event_id"])` sin event time en la clave: el watermark no expulsa estado | `dropDuplicatesWithinWatermark` con checkpoint nuevo y reconciliación de frontera; MERGE idempotente en el sink |
| `cdc-sequence-ties` | CDC · avanzado | `SEQUENCE BY _ingested_at` (= `current_timestamp()`) empata dentro del microbatch; sincronización CRM a las 12:00 | Pausar la sincronización, `STRUCT(source.ts_ms, source.lsn)` y full refresh solo de silver; corregir antes de la sincronización programada |
| `merge-not-idempotent` | Delta Lake · intermedio | Reintento completo re-añade archivos a Bronze y el MERGE inserta duplicados | Deduplicar en Silver; `RESTORE` + MERGE corregido + reaplicar v413 |
| `expectations-silent-drop` | Calidad · base | `ON VIOLATION DROP ROW` descarta el 31 % por `country_code` en minúsculas sin alerta | Normalizar y full refresh de silver; cuarentena antes de reconstruir |
| `sql-warehouse-queue` | Rendimiento · base | `max_num_clusters = 1` y una consulta ad hoc sin poda: cola de 140 consultas (aquí escalar en número de clusters **sí** es correcto) | Cancelar y escalar; escalar y cancelar |
| `data-skew-join` | Rendimiento · intermedio | Clave `GUEST` con el 31 % de filas en un sort merge join y skew join de AQE desactivado por política | Activar skew join de AQE; separar `GUEST` conservando el left join |
| `broadcast-scd2-fanout` | Rendimiento · intermedio | Error de memoria al hacer broadcast que esconde una dimensión SCD2 sin `is_current`: con más memoria el job publica ventas ×6,2 | Restaurar el filtro y quitar el hint (antes o después del rerun) |
| `finops-idle-all-purpose` | FinOps · base | Job horario sobre un clúster all-purpose sin auto-terminación: 62 h encendido | Auto-terminación + job cluster; hablar antes con el dueño |
| `uc-permissions-run-as` | Gobierno · base | Faltan `USE SCHEMA` y `READ VOLUME` tras migrar el run-as a un service principal (dos causas) | Conceder ambos tras inspeccionar; conceder iterativamente |
| `pii-ctas-mask-bypass` | Gobierno · avanzado | Una CTAS ejecutada por una identidad exenta materializa PII en claro; SELECT heredado del esquema | Máscaras, auditoría, escalado y recrear; contener, linaje y escalar |
| `orchestration-retry-effects` | Orquestación · avanzado | Variable de bundle sin override en prod usa el secret scope de dev; un "Run now" duplicó el ledger | Corregir bundle, deduplicar por `run_id` y reparar solo notify (en cualquier orden, siempre deduplicando antes de notificar) |
| `job-overlap-concurrency` | Orquestación · intermedio | Runs de 22 min cada 15 con `max_concurrent_runs = 3`: MERGE en conflicto, reintentos que duplican y stock que retrocede | Limitar concurrencia, escrituras idempotentes y reparar; además ampliar el intervalo |

Trampas modeladas en los escenarios nuevos (todas con prueba): borrar
checkpoint y schema location duplica Bronze; descartar `_rescued_data` pierde
pedidos; escalar no acelera una única tarea de Kafka y `startingOffsets =
latest` pierde datos; un full refresh de todo el pipeline relee Kafka y pierde
histórico; relajar una expectation a aviso publica datos inválidos; subir la
memoria del driver publica ventas infladas; terminar todos los clústeres para
los pagos; revocar en la tabla no quita un privilegio heredado; reiniciar el
warehouse mata consultas legítimas; activar la cola sin ampliar el intervalo
acumula ejecuciones y `RESTORE` pierde los cambios legítimos del día.

## Arquitectura

```
app/playground/
  domain/        contratos (types.ts), condiciones, semilla, competencias, contrato del intento
  engines/       incident-engine.ts: motor puro estado + entrada -> estado
  evaluation/    evaluate.ts (rúbrica) y report.ts (post mortem)
  scenarios/     catálogo versionado, un archivo por escenario (reglas + textos ES/EN)
  i18n/          textos compartidos de UI y resolución de claves
  curriculum-links.ts  enlaces a lecciones reales (solo servidor)
  page.tsx, scenario/[id]/page.tsx, playground.css
app/components/playground/  workspace, métricas, informe, almacenamiento local
app/enterprise/playground-service.ts  persistencia, reproducción en servidor, exportación y borrado
app/api/playground/attempts/route.ts  GET resumen privado / POST guardar intento
tests/playground/   dominio, catálogo, integridad e i18n (node:test)
tests/e2e/playground.spec.ts  recorridos, accesibilidad, móvil, API y aislamiento
```

- El dominio es TypeScript puro: no importa React, Next ni la base de datos.
  El mismo motor se ejecuta en el navegador (experiencia interactiva, sin
  coste de servidor) y en el servidor (corrección al guardar).
- No hay infraestructura nueva: monolito Next.js + Turso/Drizzle existentes.

### Motor determinista

Cada escenario (`ScenarioDefinition`) declara métricas, flags, dinámicas por
minuto, métricas derivadas (`derive`, función pura), evidencias, acciones con
prerrequisitos, coste temporal y económico, riesgo, efectos condicionales,
valoración pedagógica, diagnóstico (raíz, agravante, síntoma, incorrecta),
objetivos, restricciones (críticas o no), rúbrica y rutas de referencia.

Al aplicar una acción:

1. Se valida disponibilidad (`requires`, no repetible, simulación terminada).
2. Se valora la decisión con el estado **previo** (lo que se sabía al decidir).
3. Avanza el tiempo minuto a minuto aplicando dinámicas con el estado previo.
4. Se aplican los efectos cuya condición se cumple sobre una única
   instantánea (sin dependencia del orden de declaración).
5. Se recalculan métricas derivadas, restricciones, objetivos y expiración.

Los **mensajes del canal** (`messages`) se emiten de forma determinista
cuando el reloj alcanza `atMinute` y su condición `when` se cumple en ese
minuto (por ejemplo, «Finanzas pregunta por el ETA» solo si aún no se le ha
avisado). Añaden presión y contexto realistas, aparecen en la cronología y el
informe, y **no** cambian métricas, flags ni la evaluación (hay una prueba que
lo verifica). El reloj HH:MM se calcula como `incident.startsAt` + minutos
simulados y es solo presentación. Las métricas marcadas `hidden` son internas
del modelo y no se muestran.

La única fuente de variación es una semilla `uint32` (mulberry32) que modula
la deriva de dinámicas marcadas con `jitter`. Misma semilla + mismas entradas
= mismo estado. Las consecuencias nunca son aleatorias: se derivan de reglas y
estado. El incidente se cierra explícitamente (`close`): cumplir objetivos no
basta, se espera validar y documentar antes.

### Evaluación

Diez dimensiones ponderadas por escenario, cada una con su motivo:
diagnóstico, uso de evidencias (antes del primer cambio), orden (investigar →
diagnosticar → cambiar → validar), tiempo, coste, riesgo, integridad y
seguridad, SLA, validación, y prevención/comunicación.

- Penalización explícita de 30 puntos por cada flag de integridad (pérdida,
  duplicados publicados, privilegios excesivos aunque se revoquen, identidad
  personal, pagos dobles…). Las pruebas verifican que una resolución rápida con
  pérdida puntúa al menos 30 puntos menos que una ruta segura más lenta.
- Techo de 40 puntos si el incidente no se recupera.
- Producción reduce el tiempo límite (×0,75) y las referencias de tiempo y
  coste (×0,8). Práctica libre no genera evidencias de competencia; Guiado
  las pondera ×0,7.
- La puntuación es **orientativa**, no una medición oficial de competencia.

## Persistencia, privacidad y seguridad

- Sin cuenta: todo funciona en el navegador; el intento en curso y un
  historial breve se guardan en `localStorage` (con `try/catch`; si falla, el
  Playground sigue funcionando). No se guarda ningún dato personal.
- Con espacio anónimo: `POST /api/playground/attempts` recibe **solo** escenario,
  versión, modo, semilla, entradas y clave de idempotencia. El servidor valida
  estrictamente el payload (rechaza campos extra como `score` o `userId`),
  reproduce el motor, exige un intento terminado y calcula la evaluación.
- Tabla `playground_attempts` (migración `0003`, aditiva): un registro por
  intento terminado, no por interacción. Unicidad `(user_id, idempotency_key)`:
  repetición idéntica → 200 con el mismo intento; misma clave y otro payload →
  409. Límite de 500 intentos guardados por persona (429). Coste guardado en
  centésimas (`cost_units`).
- Las evidencias de competencia se derivan de `evaluation_json`; no hay tabla
  aparte en fase 1. Diseños guardados, preferencias específicas e historial de
  recomendaciones se añadirán con las fases que los necesiten.
- Los datos se incluyen en `/api/me/export` (`playground.attempts`) y se
  eliminan con el borrado de progreso. Respuestas privadas con
  `cache-control: private, no-store`.
- Límites: 80 entradas por intento, 4 hipótesis por diagnóstico, payload
  limitado por `readJson`, sin ejecución de código, sin URLs externas, sin
  secretos.

### Exposición de soluciones

El motor se ejecuta en el cliente, por lo que las reglas (incluida la causa
raíz) forman parte del bundle del navegador, como el propio repositorio open
source. La interfaz no muestra la causa raíz, las valoraciones ni las
alternativas hasta cerrar el incidente. Esto evita la exposición accidental
durante la actividad; **no** ofrece garantías de integridad académica. Un modo
de evaluación con reglas privadas en servidor requeriría ejecutar cada paso en
el servidor y queda fuera de la fase 1.

## Metodología editorial

Cada escenario declara autoría, versión semántica, fecha de revisión,
tecnologías, compatibilidad, fuentes oficiales (Databricks, Apache Spark),
supuestos, limitaciones, estado de revisión, competencias y referencias
curriculares (módulo y lección). El estado actual es `internal-review`: **no se
declara revisión independiente**. Las pruebas verifican que las fuentes son
HTTPS de dominios oficiales y que los módulos y lecciones referenciados existen.

Puntos técnicos verificados contra la documentación al redactar:

- La deduplicación en streaming solo puede expulsar estado con watermark si la
  clave incluye la columna de event time; `dropDuplicatesWithinWatermark`
  (Spark 3.5+) deduplica por clave dentro del umbral.
- Cambiar o eliminar un operador stateful no es compatible con el checkpoint
  existente; borrar el checkpoint no es una recuperación segura.
- En Delta, `MERGE` falla si varias filas de origen coinciden con la misma fila
  destino; filas de origen duplicadas sin coincidencia se insertan ambas.
- `RESTORE` revierte también escrituras posteriores legítimas.
- El skew join de AQE divide particiones sesgadas; escalar o aumentar
  particiones no divide una única clave caliente.
- Unity Catalog exige `USE CATALOG` y `USE SCHEMA` además del privilegio sobre
  el objeto; leer de un volume requiere `READ VOLUME`.
- Repair run reejecuta solo tareas fallidas y omitidas; "Run now" repite todas.
- Auto Loader con `addNewColumns` (por defecto) falla con
  `UnknownFieldException` tras fusionar la columna nueva en el schema location
  y continúa al reiniciar; los tipos existentes no evolucionan y los valores que
  no encajan van al rescued data column. Se recomienda ejecutarlo en jobs que
  reinicien automáticamente.
- La fuente Kafka asigna por defecto una tarea por partición; `minPartitions`
  divide particiones grandes. `failOnDataLoss = false` evita el fallo cuando
  faltan offsets (la pérdida se vuelve silenciosa).
- AUTO CDC ordena por `SEQUENCE BY`; para desempatar se usa un `STRUCT` de
  varias columnas. `current_timestamp()` es igual para todo un microbatch.
- `ON VIOLATION DROP ROW` descarta registros y solo lo anota en las métricas;
  un full refresh de una streaming table la vacía y reprocesa lo que su fuente
  conserve (`pipelines.reset.allowed` lo impide).
- Un hint `BROADCAST` tiene prioridad sobre `spark.sql.autoBroadcastJoinThreshold`.
- La cola de un SQL warehouse se absorbe con más clusters (máximo de clusters);
  el tamaño ayuda a consultas grandes o con spill.
- Con `max_concurrent_runs` alcanzado y sin cola, Lakeflow Jobs salta la
  ejecución; con cola, espera.
- Las máscaras de columna se definen por tabla; en Unity Catalog los
  privilegios se heredan y no hay DENY.

Los modelos numéricos (p. ej. duración del microbatch lineal con el estado)
son simplificaciones documentadas en cada archivo de escenario.

### Añadir un escenario

1. Crea `app/playground/scenarios/<id>.ts` con `ScenarioDefinition` y textos
   ES/EN con las mismas claves; regístralo en `scenarios/index.ts` respetando
   el orden de áreas (`SCENARIO_CATEGORIES`). Declara `incident` (severidad y
   hora `HH:MM`), `service`, los `messages` del canal con su texto en ambos
   idiomas y, cuando aporte realismo, el `command` de cada evidencia.
2. Define al menos dos `referencePaths` válidas, una acción peligrosa, hipótesis
   incorrectas plausibles y fuentes oficiales.
3. `npm run test:unit` valida integridad, i18n, resolubilidad y que las acciones
   peligrosas no se recompensen. Añade pruebas específicas de sus trampas.
4. Cambiar reglas de un escenario publicado exige subir su versión: los
   intentos guardados con otra versión no se reproducen (409).

## Pruebas

- `tests/playground/engine.test.mjs`: determinismo, inmutabilidad, rutas de
  referencia, consecuencias (escalar no corrige estado, despliegue sin plan de
  checkpoint falla, pérdida rápida < recuperación segura, pagos dobles
  críticos…), prerrequisitos y contrato del payload.
- `tests/playground/catalog.test.mjs`: integridad referencial, metadatos,
  currículo real, paridad ES/EN, resolución de todos los textos emitidos,
  mensajes del canal, severidad, hora de alerta y reloj simulado.
- `tests/e2e/playground.spec.ts`: acceso público sin cookie, WCAG 2.2 AA (axe)
  en catálogo, workspace tras interactuar e informe, filtros del catálogo por
  área/nivel/búsqueda y URL, mensajes del canal,
  investigación, recuperación local, resolución completa, informe, guardado
  idempotente, exportación, navegación a lecciones, payload manipulado,
  intento sin terminar, aislamiento entre identidades, 401 anónimo, móvil sin
  scroll horizontal e inglés.

## Limitaciones conocidas

- Simulación conceptual: no reproduce un motor distribuido ni sus tiempos.
- Un único idioma activo por sesión (preferencia existente de Lakehouse Lab).
- En `next dev`, `request.url` se normaliza a `localhost`; el control
  same-origin existente rechaza POST del navegador si se navega por
  `127.0.0.1`. En producción no aplica. La prueba e2e de guardado navega por
  `localhost`.
- Las fases 2–5 (laboratorios, builder, FinOps, SQL con DuckDB-Wasm, proyectos,
  reto diario y motor adaptativo) no están implementadas.
