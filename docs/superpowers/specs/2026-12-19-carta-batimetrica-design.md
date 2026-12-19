# Rediseño visual «Carta batimétrica»

Estado: aprobado por el propietario (dirección A de tres maquetas, 2026-12-19).

## Intención

La interfaz anterior era una plantilla genérica: fondo casi negro con un único
acento naranja, todo dentro de tarjetas con borde, etiquetas en mayúsculas y
monoespaciadas, flechas en cada botón. El rediseño da a Lakehouse Lab una
identidad propia tomada de su tema: el lakehouse como un lago cartografiado.

## Objetivos

- Identidad de carta náutica/batimétrica: curvas de nivel, profundidad como
  progreso, rótulos de agua en serif cursiva (convención cartográfica).
- Lectura cómoda: 160 lecciones de texto largo con una columna serif de menos
  de 80 caracteres.
- Tema claro («carta») por defecto y tema oscuro («carta nocturna»), ambos
  WCAG 2.2 AA.

## No objetivos

- Cambiar contenido, IDs curriculares, rutas, APIs, contratos o el titular de la
  portada fijado por pruebas y SEO.
- Reescribir la lógica de los componentes con estado.

## Antiobjetivos

- Volver a los tópicos de plantilla: crema + terracota, negro + acento único,
  tarjetas idénticas con sombra, etiquetas en mayúsculas, «→» en botones.
- Animación decorativa constante; la carta se mueve muy poco y se detiene con
  movimiento reducido.

## Sistema

- Color claro: niebla `#e9efec`, papel `#f4f7f5`, tinta `#10273a`, salvia
  `#7fa6a0`, aguas someras `#d5e3df`, profundo `#2e5a66`; metales bronze
  `#8e5226`, silver `#5f6c78`, gold `#8a6508`.
- Color oscuro: noche `#0e1b26`, superficie `#142838`, texto `#d6e2e0`, acento
  vidrio de mar `#8fc7c0`, curvas `#3f6f74`.
- Tipografía: Newsreader (titulares, lectura, rótulos en cursiva, números de
  módulo) e Instrument Sans (interfaz). Geist Mono solo para código.
- Estructura: filetes y alineación en lugar de cajas; radio 4–6 px; sin sombras
  decorativas; numeración solo donde hay secuencia (módulos, lecciones).

## Piezas

- Portada: carta batimétrica en GLSL (WebGL2 sin three.js), ruta de 32 sondeos
  con «Estás aquí», cartucho con las capas, tramos del temario y lección de
  muestra. Sin WebGL, la misma carta se dibuja en canvas 2D.
- Shell público y de la aplicación: cabecera en papel, navegación en sans con
  subrayado de tinta, marca nueva (curvas + tejado).
- Temario: módulos como sondeos agrupados por tramo.
- Lección: columna serif, indicador de profundidad (lección n de 5).
- Diagramas 3D de lecciones y Playground: estilo carta (anillos planos, filetes
  discontinuos) en lugar de esferas de vidrio.

## Enfoque elegido

Sistema de tokens + hoja `carta.css` cargada al final + limpieza programática
de degradados, sombras y mayúsculas en las hojas existentes, y reescritura
completa de las superficies más visibles. Alternativas descartadas: reescribir
los ~190 KB de CSS selector a selector (inviable sin regresiones en una pasada)
o solo cambiar tokens (lo que ya se hizo y no cambió la estética).
