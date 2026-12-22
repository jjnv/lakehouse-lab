import type { CSSProperties } from "react";
import type { Locale } from "../../i18n/config";
import SceneStage from "../../visual/SceneStage";
import {
  CHART_ASPECT,
  CHART_HEIGHT,
  CHART_WIDTH,
  CHART_ZONES,
  chartIsolines,
  chartZoneFills,
  routePath,
  soundingRoute,
  type ChartZoneFill,
  type Isoline,
} from "../../visual/bathymetry";

type Layer = { name: string; body: string; tone: string };

const chartText: Record<Locale, { start: string; water: string; legend: string; description: string }> = {
  es: {
    start: "Empieza aquí",
    water: "Lago de datos",
    legend: "Capas del lakehouse",
    description: "Carta del temario: una ruta de sondeos recorre los 32 módulos desde la orilla hasta la zona más profunda.",
  },
  en: {
    start: "Start here",
    water: "Data lake",
    legend: "Lakehouse layers",
    description: "Curriculum chart: a line of soundings runs through the 32 modules from the shore to the deepest water.",
  },
};

// Las curvas y las zonas no dependen de la petición: se calculan una vez por proceso.
let isolineCache: Isoline[] | null = null;
let zoneCache: ChartZoneFill[] | null = null;
const isolines = () => (isolineCache ??= chartIsolines(10));
const zones = () => (zoneCache ??= chartZoneFills(10));

/** El tinte de cada capa sale de CHART_ZONES: el shader, el SVG y la leyenda pintan el mismo color. */
const zoneTints = Object.fromEntries(CHART_ZONES.map((zone) => [`--zone-${zone.tone}-tint`, `${Math.round(zone.tint * 100)}%`])) as CSSProperties;

/**
 * Carta batimétrica de la portada. El SVG (ruta, sondeos y curvas de respaldo) se pinta en el
 * servidor; encima, SceneStage añade las bandas de profundidad en GLSL cuando hay WebGL2.
 */
export default function HomeChart({ locale, layers, moduleCount }: { locale: Locale; layers: Layer[]; moduleCount: number }) {
  const text = chartText[locale];
  const route = soundingRoute(moduleCount);
  const [start] = route;
  const routeD = routePath(route);

  return (
    <figure className="carta-chart" style={zoneTints} aria-labelledby="carta-chart-legend" aria-describedby="carta-chart-description">
      <div className="carta-chart-sheet">
        <SceneStage scene={{ kind: "chart" }} locale={locale} className="carta-chart-stage" />
        <svg className="carta-chart-overlay" viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio={CHART_ASPECT} aria-hidden="true" focusable="false">
          <defs>
            <clipPath id="carta-chart-clip">
              <rect width={CHART_WIDTH} height={CHART_HEIGHT} />
            </clipPath>
            {/* La máscara dibuja la derrota al cargar; sin animación queda entera. */}
            <mask id="carta-route-reveal" maskUnits="userSpaceOnUse" x="0" y="0" width={CHART_WIDTH} height={CHART_HEIGHT}>
              <path className="carta-chart-route-reveal" d={routeD} pathLength={1} />
            </mask>
          </defs>
          <g className="carta-chart-contours">
            <g clipPath="url(#carta-chart-clip)">
              {zones().map((zone) => <path key={zone.tone} d={zone.d} className={`carta-chart-zone is-${zone.tone}`} fillRule="evenodd" />)}
            </g>
            {isolines().map((line) => <path key={line.level} d={line.d} className={line.major ? "is-major" : undefined} />)}
          </g>
          <path className="carta-chart-route" d={routeD} mask="url(#carta-route-reveal)" />
          <g className="carta-chart-soundings">
            {route.slice(1).map((point, index) => (
              <text key={index} x={point.x} y={point.y} style={{ "--i": index } as CSSProperties}>{index + 2}</text>
            ))}
          </g>
          <g className="carta-chart-start">
            <circle cx={start.x} cy={start.y} r="5" />
            <circle cx={start.x} cy={start.y} r="10" className="is-ring" />
            <text x={start.x - 6} y={start.y + 30}>1<tspan dx="7">{text.start}</tspan></text>
          </g>
          <text className="carta-chart-water" x="912" y="70" textAnchor="end">{text.water}</text>
        </svg>
      </div>
      <figcaption className="carta-chart-cartouche">
        <strong id="carta-chart-legend">{text.legend}</strong>
        <span id="carta-chart-description" className="carta-visually-hidden">{text.description}</span>
        <ol className="public-home-layers">
          {layers.map((layer) => (
            <li key={layer.tone} data-tone={layer.tone}>
              <i aria-hidden="true" />
              <span><strong>{layer.name}</strong> {layer.body}</span>
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}
