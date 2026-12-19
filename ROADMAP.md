# Roadmap

Este roadmap expresa prioridades, no fechas ni compromisos de entrega. Las
decisiones concretas se debaten en incidencias y pull requests.

## P0 · Proyecto abierto y gobernado

- [x] Código bajo licencia MIT.
- [x] Contenido educativo propio bajo `CC BY-SA 4.0`.
- [x] Mapa explícito de licencias y preservación de materiales de terceros.
- [x] Guías de contribución, conducta, seguridad y gobernanza.
- [x] Plantillas para incidencias y pull requests.
- [x] Exploración pública del catálogo y los módulos sin crear progreso.
- [x] Separación formal entre currículo canónico y extensiones comunitarias.
- [x] Documentación actualizada de arquitectura, despliegue y flujo local.
- [x] Glosario público de conceptos comunes de Databricks integrado con la
      búsqueda.

## P1 · Contribución sostenible

- [ ] Dividir el currículo en unidades por módulo con un manifiesto central.
- [ ] Unificar versión, fecha, runtime, changelog y compatibilidad editorial.
- [x] Añadir comprobaciones rápidas de contenido, enlaces, licencias y previews.
- [x] Publicar CI para lint, tipos, pruebas, build y accesibilidad.
- [ ] Registrar reproducciones independientes de laboratorios por cloud y runtime.
- [x] Formalizar la propuesta y revisión periódica de recursos comunitarios.
- [x] Documentar arquitectura y despliegue autocontenido además de Vercel.

## P2 · Ecosistema

- [ ] Admitir rutas y colecciones comunitarias instalables.
- [ ] Añadir traducciones sin duplicar IDs ni progreso.
- [ ] Mostrar atribución y contribuciones por módulo.
- [ ] Publicar releases editoriales descargables y notas de compatibilidad por
      versión.
- [ ] Facilitar datasets sintéticos y laboratorios reproducibles.
- [x] Mejorar descubrimiento, comparación y seguimiento de recursos.

## Data Engineering Playground

Detalle en [docs/playground.md](docs/playground.md).

- [x] Fase 1: contratos, motor determinista, evaluación, dashboard, workspace
      y cinco incidencias completas (streaming, MERGE, skew, permisos,
      orquestación) con retrospectiva, currículo, ES/EN y pruebas.
- [x] Fase 1.1: catálogo de 14 incidencias en nueve áreas (ingesta, streaming,
      CDC, Delta, calidad, rendimiento, FinOps, gobierno, orquestación) con
      filtros por área y nivel; aviso de guardia con severidad y reloj
      simulado, mensajes del canal y consola de acciones por pestañas.
- [x] SQL Lab (`/sql-lab`): nueve retos SQL sobre datasets medallion con un
      motor en Rust/WebAssembly en el navegador y corrección en servidor.
- [x] Mapa de la plataforma en cada incidencia (grafo plano con three.js + GLSL).
- [ ] Fase 2: Streaming & CDC Lab, Delta Lake Lab y Spark Performance Lab.
- [ ] Fase 3: Pipeline Builder, Architecture Design Studio, Governance Lab y
      FinOps Simulator.
- [ ] Fase 4: PySpark guiado y proyectos integrales (los SQL Challenges con
      ejecución en navegador ya están disponibles en el SQL Lab).
- [ ] Fase 5: motor adaptativo, panel de competencias ampliado, Daily
      Engineering Challenge y modos Experto/Repetición comparada.

## Cómo participar

Consulta [CONTRIBUTING.md](CONTRIBUTING.md), busca una incidencia existente y
propón un cambio acotado. Las correcciones de contenido, verificaciones de
laboratorios y aclaraciones de licencias son buenos primeros aportes.
