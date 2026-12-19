/**
 * Carta batimétrica de la portada: campo de profundidad, ruta de sondeos y curvas de nivel.
 *
 * Es TypeScript puro (sin DOM ni WebGL) para que lo compartan tres capas que deben coincidir:
 * el shader GLSL que pinta las bandas, el SVG que dibuja la ruta y las curvas de respaldo que
 * se renderizan en el servidor cuando no hay WebGL.
 */

/** Sistema de coordenadas de la carta, en unidades del `viewBox` del SVG. */
export const CHART_WIDTH = 1000;
export const CHART_HEIGHT = 520;
/**
 * Encaje de la carta en su caja: completa y centrada (`preserveAspectRatio="xMidYMid meet"`).
 * El shader prolonga el campo fuera del viewBox, así que nunca quedan franjas vacías.
 */
export const CHART_ANCHOR = { x: 0.5, y: 0.5 } as const;
export const CHART_ASPECT = "xMidYMid meet";
/** Número de bandas de profundidad. */
export const CHART_BANDS = 13;

/** Cada tercera curva va en tinta: son los límites entre capas. */
export const CHART_MAJOR_EVERY = 3;

export type ChartZoneTone = "storage" | "bronze" | "silver" | "gold";

/**
 * Capas del lakehouse como zonas de profundidad, de la orilla al fondo: banda en la que empieza
 * cada una y fuerza del tinte de su color sobre el papel. Lo leen el shader, el SVG de respaldo
 * y la leyenda, así que el color de cada capa es el mismo en los tres.
 */
export const CHART_ZONES: readonly { tone: ChartZoneTone; band: number; tint: number }[] = [
  { tone: "storage", band: 1, tint: 0.85 },
  { tone: "bronze", band: 3, tint: 0.3 },
  { tone: "silver", band: 6, tint: 0.32 },
  { tone: "gold", band: 9, tint: 0.36 },
];

/** Cuánto se intensifica el tinte en cada banda dentro de una misma zona. */
export const CHART_ZONE_STEP = 0.07;
/** Por debajo de esta profundidad se considera tierra (papel sin curvas). */
export const CHART_SHORE = 0.06;

/** Cuencas gaussianas: centro y radio normalizados, y peso. */
export const CHART_BASINS: readonly (readonly [cx: number, cy: number, rx: number, ry: number, weight: number])[] = [
  [0.68, 0.53, 0.34, 0.32, 1],
  [0.82, 0.40, 0.17, 0.21, 0.55],
  [0.57, 0.76, 0.15, 0.15, 0.35],
  [0.93, 0.80, 0.12, 0.13, 0.3],
];

/** Ondulación del fondo: amplitudes y frecuencias por unidad de carta. */
export const CHART_RIPPLE = { a1: 0.035, fx1: 0.0181, fy1: 0.0081, a2: 0.025, fx2: -0.0056, fy2: 0.0229 } as const;
/** La costa: suavizado entre estas fracciones del ancho. */
export const CHART_COAST = { from: 0.42, width: 0.12 } as const;

function rawDepth(x: number, y: number, tide: number): number {
  const u = x / CHART_WIDTH;
  const v = y / CHART_HEIGHT;
  let depth = 0;
  for (const [cx, cy, rx, ry, weight] of CHART_BASINS) {
    const dx = (u - cx) / rx;
    const dy = (v - cy) / ry;
    depth += weight * Math.exp(-(dx * dx + dy * dy));
  }
  const r = CHART_RIPPLE;
  depth += r.a1 * Math.sin(x * r.fx1 + y * r.fy1 + tide) + r.a2 * Math.cos(x * r.fx2 + y * r.fy2 - tide * 0.7);
  const s = Math.min(1, Math.max(0, (u - CHART_COAST.from) / CHART_COAST.width));
  return depth * s * s * (3 - 2 * s);
}

/** Factor que lleva la profundidad máxima de la carta a ~0,96. Se calcula una vez. */
export const CHART_DEPTH_SCALE = (() => {
  let max = 0;
  for (let y = 0; y <= CHART_HEIGHT; y += 4) {
    for (let x = 0; x <= CHART_WIDTH; x += 4) max = Math.max(max, rawDepth(x, y, 0));
  }
  return 0.96 / max;
})();

/** Profundidad normalizada (0 orilla, ~1 fondo) en coordenadas de carta. `tide` desplaza la ondulación. */
export function depthAt(x: number, y: number, tide = 0): number {
  return Math.max(0, rawDepth(x, y, tide) * CHART_DEPTH_SCALE);
}

export type ChartPoint = { x: number; y: number };

/**
 * Ruta de sondeos: una espiral que baja desde la orilla hasta la zona más profunda
 * (cerca de 764, 234). El punto n corresponde al módulo n + 1 del temario.
 */
export function soundingRoute(count = 32): ChartPoint[] {
  // Espiral densa y después remuestreo a igual longitud de arco: los sondeos quedan equiespaciados.
  const samples: ChartPoint[] = [];
  const [startX, startY] = [660, 260];
  const [endX, endY] = [764, 234];
  const steps = 480;
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const pull = Math.pow(t, 0.8);
    const angle = Math.PI + t * Math.PI * 1.75;
    const radius = 1 - t * 0.6;
    samples.push({
      x: startX + (endX - startX) * pull + 200 * radius * Math.cos(angle),
      y: startY + (endY - startY) * pull + 150 * radius * Math.sin(angle),
    });
  }
  const lengths = [0];
  for (let index = 1; index < samples.length; index += 1) {
    lengths.push(lengths[index - 1] + Math.hypot(samples[index].x - samples[index - 1].x, samples[index].y - samples[index - 1].y));
  }
  const total = lengths[lengths.length - 1];
  const points: ChartPoint[] = [];
  let cursor = 0;
  for (let index = 0; index < count; index += 1) {
    const target = count === 1 ? 0 : (total * index) / (count - 1);
    while (cursor < lengths.length - 2 && lengths[cursor + 1] < target) cursor += 1;
    const span = lengths[cursor + 1] - lengths[cursor] || 1;
    const t = Math.min(1, Math.max(0, (target - lengths[cursor]) / span));
    const a = samples[cursor];
    const b = samples[cursor + 1];
    points.push({ x: round(a.x + (b.x - a.x) * t), y: round(a.y + (b.y - a.y) * t) });
  }
  return points;
}

/** Ruta como atributo `d` de SVG con una curva suave que pasa por todos los sondeos. */
export function routePath(points: ChartPoint[]): string {
  if (points.length === 0) return "";
  const parts = [`M${points[0].x} ${points[0].y}`];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 2] ?? points[index - 1];
    const from = points[index - 1];
    const to = points[index];
    const next = points[index + 1] ?? to;
    const c1x = from.x + (to.x - previous.x) / 6;
    const c1y = from.y + (to.y - previous.y) / 6;
    const c2x = to.x - (next.x - from.x) / 6;
    const c2y = to.y - (next.y - from.y) / 6;
    parts.push(`C${round(c1x)} ${round(c1y)} ${round(c2x)} ${round(c2y)} ${to.x} ${to.y}`);
  }
  return parts.join("");
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export type Isoline = { level: number; major: boolean; d: string };

type Sample = (i: number, j: number) => number;

/**
 * Marching squares de un nivel sobre las celdas [i0, i1) × [j0, j1) de una rejilla de `step`
 * unidades. Devuelve el atributo `d` con las curvas encadenadas (cerradas con Z si lo son).
 */
function traceLevel(level: number, at: Sample, i0: number, i1: number, j0: number, j1: number, step: number): string {
  // Cada segmento une dos aristas de celda, identificadas por clave para encadenarlos sin ambigüedad.
  const point = new Map<string, ChartPoint>();
  const links = new Map<string, string[]>();
  const edgePoint = (key: string, ax: number, ay: number, av: number, bx: number, by: number, bv: number) => {
    if (!point.has(key)) {
      const t = (level - av) / (bv - av);
      point.set(key, { x: round((ax + (bx - ax) * t) * step), y: round((ay + (by - ay) * t) * step) });
    }
    return key;
  };
  const link = (a: string, b: string) => {
    links.set(a, [...(links.get(a) ?? []), b]);
    links.set(b, [...(links.get(b) ?? []), a]);
  };

  for (let j = j0; j < j1; j += 1) {
    for (let i = i0; i < i1; i += 1) {
      const tl = at(i, j);
      const tr = at(i + 1, j);
      const br = at(i + 1, j + 1);
      const bl = at(i, j + 1);
      const code = (tl >= level ? 8 : 0) | (tr >= level ? 4 : 0) | (br >= level ? 2 : 0) | (bl >= level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = () => edgePoint(`h${i},${j}`, i, j, tl, i + 1, j, tr);
      const bottom = () => edgePoint(`h${i},${j + 1}`, i, j + 1, bl, i + 1, j + 1, br);
      const left = () => edgePoint(`v${i},${j}`, i, j, tl, i, j + 1, bl);
      const right = () => edgePoint(`v${i + 1},${j}`, i + 1, j, tr, i + 1, j + 1, br);
      const centre = (tl + tr + br + bl) / 4 >= level;
      switch (code) {
        case 1: case 14: link(left(), bottom()); break;
        case 2: case 13: link(bottom(), right()); break;
        case 3: case 12: link(left(), right()); break;
        case 4: case 11: link(top(), right()); break;
        case 6: case 9: link(top(), bottom()); break;
        case 7: case 8: link(left(), top()); break;
        case 5:
          if (centre) { link(left(), top()); link(bottom(), right()); } else { link(left(), bottom()); link(top(), right()); }
          break;
        case 10:
          if (centre) { link(left(), bottom()); link(top(), right()); } else { link(left(), top()); link(bottom(), right()); }
          break;
      }
    }
  }

  const visited = new Set<string>();
  const commands: string[] = [];
  const walk = (startKey: string) => {
    const chain = [startKey];
    visited.add(startKey);
    let current = startKey;
    for (;;) {
      const next = (links.get(current) ?? []).find((candidate) => !visited.has(candidate));
      if (!next) break;
      visited.add(next);
      chain.push(next);
      current = next;
    }
    const closed = chain.length > 2 && (links.get(current) ?? []).includes(startKey);
    const coordinates = chain.map((key) => point.get(key)!).map(({ x, y }) => `${x} ${y}`);
    commands.push(`M${coordinates[0]}L${coordinates.slice(1).join(" ")}${closed ? "Z" : ""}`);
  };
  // Primero las curvas abiertas (empiezan en un extremo), después los anillos cerrados.
  for (const [key, neighbours] of links) if (neighbours.length === 1 && !visited.has(key)) walk(key);
  for (const key of links.keys()) if (!visited.has(key)) walk(key);
  return commands.join("");
}

/** Profundidad muestreada en los nodos de la rejilla, con un nodo de margen a cada lado. */
function depthGrid(step: number) {
  const columns = Math.ceil(CHART_WIDTH / step);
  const rows = Math.ceil(CHART_HEIGHT / step);
  const field: number[] = [];
  for (let j = 0; j <= rows; j += 1) {
    for (let i = 0; i <= columns; i += 1) field.push(depthAt(Math.min(CHART_WIDTH, i * step), Math.min(CHART_HEIGHT, j * step)));
  }
  const at: Sample = (i, j) => field[j * (columns + 1) + i];
  // Fuera de la carta todo es tierra: así cada zona queda cerrada y se puede rellenar.
  const padded: Sample = (i, j) => (i < 0 || j < 0 || i > columns || j > rows ? 0 : at(i, j));
  return { columns, rows, at, padded };
}

/**
 * Curvas de nivel por marching squares sobre una rejilla de `step` unidades.
 * Se usan como carta estática cuando no hay WebGL y como primera pintura.
 */
export function chartIsolines(step = 10): Isoline[] {
  const { columns, rows, at } = depthGrid(step);
  const isolines: Isoline[] = [];
  for (let band = 1; band < CHART_BANDS; band += 1) {
    const level = band / CHART_BANDS;
    if (level < CHART_SHORE) continue;
    const d = traceLevel(level, at, 0, columns, 0, rows, step);
    if (d) isolines.push({ level, major: band % CHART_MAJOR_EVERY === 0, d });
  }
  return isolines;
}

export type ChartZoneFill = { tone: ChartZoneTone; d: string };

/**
 * Contorno de cada capa (todo lo que es al menos tan profundo como su primera banda), cerrado
 * para rellenarlo con `fill-rule: evenodd`. Pintadas en orden, la más profunda queda encima.
 */
export function chartZoneFills(step = 10): ChartZoneFill[] {
  const { columns, rows, padded } = depthGrid(step);
  return CHART_ZONES.map((zone) => ({
    tone: zone.tone,
    d: traceLevel(zone.band / CHART_BANDS, padded, -1, columns + 1, -1, rows + 1, step),
  })).filter((zone) => zone.d);
}
