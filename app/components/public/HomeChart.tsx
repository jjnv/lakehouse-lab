import type { Locale } from "../../i18n/config";
import SceneStage from "../../visual/SceneStage";
import { CHART_ASPECT, CHART_HEIGHT, CHART_WIDTH, chartIsolines, routePath, soundingRoute, type Isoline } from "../../visual/bathymetry";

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

// Las curvas no dependen de la petición: se calculan una vez por proceso.
let isolineCache: Isoline[] | null = null;
const isolines = () => (isolineCache ??= chartIsolines(10));

/**
 * Carta batimétrica de la portada. El SVG (ruta, sondeos y curvas de respaldo) se pinta en el
 * servidor; encima, SceneStage añade las bandas de profundidad en GLSL cuando hay WebGL2.
 */
export default function HomeChart({ locale, layers, moduleCount }: { locale: Locale; layers: Layer[]; moduleCount: number }) {
  const text = chartText[locale];
  const route = soundingRoute(moduleCount);
  const [start] = route;

  return (
    <figure className="carta-chart" aria-labelledby="carta-chart-legend" aria-describedby="carta-chart-description">
      <div className="carta-chart-sheet">
        <SceneStage scene={{ kind: "chart" }} locale={locale} className="carta-chart-stage" />
        <svg className="carta-chart-overlay" viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio={CHART_ASPECT} aria-hidden="true" focusable="false">
          <g className="carta-chart-contours">
            {isolines().map((line) => <path key={line.level} d={line.d} className={line.major ? "is-major" : undefined} />)}
          </g>
          <path className="carta-chart-route" d={routePath(route)} />
          <g className="carta-chart-soundings">
            {route.slice(1).map((point, index) => (
              <text key={index} x={point.x} y={point.y}>{index + 2}</text>
            ))}
          </g>
          <g className="carta-chart-start">
            <circle cx={start.x} cy={start.y} r="5" />
            <circle cx={start.x} cy={start.y} r="10" className="is-ring" />
            <text x={start.x - 6} y={start.y + 30}>{`1 ${text.start}`}</text>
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
