# Lakehouse Lab

Plataforma educativa open source en español para aprender ingeniería de datos sobre Databricks mediante una ruta de 32 módulos, 160 lecciones, laboratorios, evaluaciones, glosario y progreso persistente opcional.

> Proyecto comunitario e independiente. No está afiliado, patrocinado ni avalado por Databricks.

[Explorar el código](https://github.com/jjnv/lakehouse-lab) · [Arquitectura](docs/arquitectura.md) · [Contribuir](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Metodología](https://lakehouse-lab.vercel.app/metodologia) · [Glosario](https://lakehouse-lab.vercel.app/glosario) · [Reportar una incidencia](https://github.com/jjnv/lakehouse-lab/issues)

![Lakehouse Lab: carta batimétrica con la ruta de 32 módulos y la leyenda de las capas del lakehouse](public/og-public.png)

## Qué incluye

- Catálogo, lecciones, laboratorios y notebooks públicos sin registro.
- Rutas de entrada por objetivo: Associate, Professional, Databricks desde cero, streaming/CDC y práctica con laboratorios.
- URLs estables por lección en `/curso/[modulo]/[leccion]`, con compatibilidad para enlaces antiguos con `?lesson=`.
- Metadatos editoriales visibles por módulo y lección: revisión, nivel, dominios, fuentes, estado y reporte de errores.
- Páginas públicas de metodología editorial, changelog de contenido y glosario Databricks.
- Espacio personal anónimo, sin pedir nombre ni correo.
- 160 lecciones, 32 laboratorios y simulacros Associate y Professional.
- Búsqueda global de módulos, lecciones, conceptos, notebooks y términos del glosario.
- Progreso persistente en Turso y repasos espaciados.
- Evaluaciones corregidas en el servidor sin enviar claves de respuesta al cliente.
- Exportación y eliminación del progreso.
- Credenciales de finalización verificables públicamente y exportables en PDF.
- Diseño adaptable y comprobaciones WCAG 2.2 AA.
- **SQL Lab** (`/sql-lab`): nueve retos SQL sobre datasets medallion que se ejecutan en el navegador con un motor escrito en Rust y compilado a WebAssembly; la corrección se hace en el servidor con el mismo motor, sin enviar la solución al cliente.
- **Data Engineering Playground** (`/playground`): simulador de incidencias de producción con motor determinista, catorce escenarios bilingües agrupados en nueve áreas, evaluación en diez dimensiones e informe post mortem. Ver [docs/playground.md](docs/playground.md).

## Diseño

- Identidad visual «Carta batimétrica»: la interfaz se dibuja como una carta náutica (isóbatas, derrotas punteadas, cifras de sonda en serif, cartelas de doble filete), con Newsreader, Instrument Sans y Geist Mono.
- La portada es una carta batimétrica generada en GLSL (WebGL2) con la ruta de aprendizaje como derrota de sondeo. El lago se tiñe por capas del lakehouse (almacenamiento, bronze, silver y gold) con los mismos colores de la leyenda, y el puntero lanza pings de sonar.
- Las lecciones clave y el mapa de cada incidencia del Playground usan grafos planos con three.js y shaders GLSL. Todas las escenas tienen pausa, respetan el movimiento reducido y ofrecen una alternativa SVG sin WebGL.
- «Carta viva»: formas redondeadas, transiciones entre páginas, revelados al hacer scroll y microinteracciones (`app/styles/carta-viva.css`); con movimiento reducido solo quedan las formas, sin animación.
- Tema claro y oscuro basado en tokens de diseño (`app/styles/tokens.css`), que sigue al sistema o a la elección guardada.

<table>
  <tr>
    <td width="50%"><img src="docs/capturas/portada-claro.png" alt="Portada en tema claro: titular, carta batimétrica con la ruta de 32 módulos y leyenda de capas del lakehouse"><br><sub>Portada, tema claro</sub></td>
    <td width="50%"><img src="docs/capturas/portada-oscuro.png" alt="Portada en tema oscuro con el lago teñido por capas"><br><sub>Portada, tema oscuro</sub></td>
  </tr>
  <tr>
    <td><img src="docs/capturas/temario.png" alt="Temario: barra lateral con la derrota de navegación, filtros y módulos numerados"><br><sub>Temario</sub></td>
    <td><img src="docs/capturas/leccion.png" alt="Lección 1 del módulo 1 con el grafo del flujo medallion"><br><sub>Lección con escena three.js</sub></td>
  </tr>
  <tr>
    <td><img src="docs/capturas/playground.png" alt="Playground: incidencia de Auto Loader con mapa de la plataforma, métricas, acciones y evidencias"><br><sub>Playground: incidencia en curso (tema oscuro)</sub></td>
    <td><img src="docs/capturas/sql-lab.png" alt="SQL Lab: reto, editor y resultado de la consulta ejecutada en el navegador"><br><sub>SQL Lab: consulta ejecutada con el motor WebAssembly</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/capturas/movil.png" width="300" alt="Portada en un móvil de 390 px"><br><sub>Móvil, 390 px</sub></td>
  </tr>
</table>

Las capturas y la imagen social se regeneran con `node scripts/capturas.mjs <url>` sobre la aplicación arrancada (ver [docs/arquitectura.md](docs/arquitectura.md#desarrollo-local)).

## Arquitectura

- Next.js 16.2, React 19.2 y TypeScript 5.9.
- Vercel Functions con el runtime de Node.js.
- Turso Serverless SQLite y Drizzle ORM.
- Motor SQL del SQL Lab en Rust (`engines/sql-engine/`) compilado a WebAssembly (`public/wasm/lakehouse_sql.wasm`).
- Escenas WebGL: la carta de la portada en WebGL2 puro y los grafos con three.js; shaders GLSL en `app/visual/shaders/`, cargados como texto por Turbopack. La batimetría (`app/visual/bathymetry.ts`) es TypeScript puro compartido por el shader, el SVG de reserva y las pruebas.
- Sesión anónima mediante una cookie privada, aleatoria, `HttpOnly` y `SameSite`.
- Pruebas de contrato, currículo, renderizado, aislamiento de usuarios y accesibilidad.

Las páginas públicas no requieren identidad. La aplicación solo crea un espacio privado cuando el visitante decide guardar progreso. La identidad anónima se puede recuperar en otro navegador mediante un código privado; ninguna API acepta un correo o `userId` enviado por el cliente.

## Publicar en Vercel

1. Importa `jjnv/lakehouse-lab` desde el panel de Vercel.
2. Añade **Turso Cloud** desde el Marketplace de Vercel y conéctalo al proyecto. La integración crea `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`.
3. Opcionalmente define `NEXT_PUBLIC_SITE_URL` con el dominio definitivo para canonical, sitemap y metadatos sociales.
4. Ejecuta un nuevo despliegue. El proceso aplica las migraciones pendientes y compila la aplicación automáticamente.

La configuración incluida fija el preset de Next.js, la región europea y el flujo de compilación. Los secretos permanecen en Vercel y nunca se guardan en el repositorio. La arquitectura está resumida en [docs/arquitectura.md](docs/arquitectura.md) y la preparación para dominio propio en [docs/seo-dominio.md](docs/seo-dominio.md).

## Desarrollo local

Requisitos: Node.js `>=22.13.0`.

```bash
npm ci
npm run dev
```

Sin variables de Turso se utiliza una base SQLite local dentro de `.data/`. Para trabajar con una base remota:

```dotenv
TURSO_DATABASE_URL=libsql://...
TURSO_AUTH_TOKEN=...
```

## Comprobaciones

```bash
npm run lint
npm run typecheck
npm run build
npm run test:unit
npm run test:e2e
npm run verify:community-previews
(cd engines/sql-engine && cargo test)
```

Si cambias el motor SQL, recompila el WebAssembly con `node scripts/build-sql-engine.mjs` (usa el toolchain de `rust-toolchain.toml`) y confirma el binario de `public/wasm/` junto con el código.

Las mismas comprobaciones se ejecutan en cada pull request mediante GitHub
Actions. Consulta [CONTRIBUTING.md](CONTRIBUTING.md) para el proceso editorial,
el DCO y los requisitos especiales de currículo, evaluaciones y recursos.

## Desarrollo asistido con Codex

El repositorio incluye instrucciones y agentes especializados para trabajar con
Codex sin tener que repetir la arquitectura y los criterios de calidad en cada
tarea:

- `AGENTS.md` define invariantes, propiedad de archivos y comprobaciones.
- `.codex/agents/` contiene perfiles para producto, frontend, backend, datos,
  seguridad, currículo, calidad y release.
- `.codex/config.toml` habilita la coordinación de hasta tres subagentes.

Para cambios pequeños basta con describir el resultado esperado. En cambios de
riesgo alto puedes pedir explícitamente un propietario y revisores, por ejemplo:

```text
Implementa esta mutación con backend_domain_api como propietario. Cuando
termine, haz que security_privacy y quality_engineering revisen el cambio y
consolida los hallazgos con referencias a archivos y pruebas.
```

Consulta la [guía de uso de los agentes](.codex/README.md) para ver flujos,
plantillas y ejemplos completos.

## Comunidad, privacidad y contenido

La lectura pública no guarda progreso. El espacio personal informa de los datos tratados y permite recuperar, exportar o eliminar la actividad. El contenido se redacta de forma original y enlaza documentación oficial; no contiene dumps de exámenes ni promete aprobar una certificación.

- Las decisiones y responsabilidades están en [GOVERNANCE.md](GOVERNANCE.md).
- Las vulnerabilidades se comunican siguiendo [SECURITY.md](SECURITY.md), no mediante una issue pública.
- Las normas de participación están en [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

Versión editorial: **2026.08**. Última revisión: **25 de agosto de 2026**.

## Licencias

El código fuente se publica bajo licencia MIT. El contenido educativo original se distribuye bajo **Creative Commons Attribution-ShareAlike 4.0 International**. Los notebooks y materiales upstream conservan sus propias licencias y no se incorporan automáticamente a la distribución. Consulta [LICENSE](LICENSE), [CONTENT-LICENSE.md](CONTENT-LICENSE.md) y [LICENSES.md](LICENSES.md).
