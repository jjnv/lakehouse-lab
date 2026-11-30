"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import type { IncidentSeverity, PlaygroundLocale, ScenarioCategory, ScenarioDifficulty } from "../../playground/domain/types";
import { SCENARIO_CATEGORIES, SCENARIO_DIFFICULTIES } from "../../playground/domain/types";
import { PLAYGROUND_UI } from "../../playground/i18n/ui";
import { loadAttempt, loadHistory } from "./storage";

/** Resumen serializable de un escenario para el catálogo (sin reglas ni soluciones). */
export type CatalogItem = {
  id: string;
  category: ScenarioCategory;
  difficulty: ScenarioDifficulty;
  severity: IncidentSeverity;
  title: string;
  summary: string;
  service: string;
  minutes: number;
  skills: string[];
  technologies: string[];
};

type Progress = "new" | "inProgress" | "tried" | "solved";
type Area = ScenarioCategory | "all";
type Level = ScenarioDifficulty | "all";

type Props = {
  locale: PlaygroundLocale;
  items: CatalogItem[];
  initialArea: Area;
  initialLevel: Level;
  /** Mejor resultado guardado en el servidor (solo con espacio). */
  saved: Record<string, { best: number; attempts: number; solved: boolean }>;
};

function normalize(value: string) {
  return value.toLocaleLowerCase().normalize("NFD").replace(/[̀-ͯ]/gu, "");
}

function href(area: Area, level: Level) {
  const params = new URLSearchParams();
  if (area !== "all") params.set("area", area);
  if (level !== "all") params.set("nivel", level);
  const query = params.toString();
  return `/playground${query ? `?${query}` : ""}#pg-catalog`;
}

/**
 * Catálogo agrupado por área: selector de áreas con recuento y progreso,
 * filtro por nivel, búsqueda y tarjetas compactas. Los filtros son enlaces
 * (funcionan sin JavaScript) que se resuelven en cliente sin recargar.
 */
export default function ScenarioCatalog({ locale, items, initialArea, initialLevel, saved }: Props) {
  const ui = PLAYGROUND_UI[locale];
  const label = ui.labels;
  const [area, setArea] = useState<Area>(initialArea);
  const [level, setLevel] = useState<Level>(initialLevel);
  const [query, setQuery] = useState("");
  const [hideSolved, setHideSolved] = useState(false);
  const [local, setLocal] = useState<Record<string, { progress: Progress; best?: number }>>({});

  // El progreso local solo existe en el navegador: se lee tras hidratar.
  useEffect(() => {
    const history = loadHistory();
    const next: Record<string, { progress: Progress; best?: number }> = {};
    for (const item of items) {
      const runs = history.filter((entry) => entry.scenarioId === item.id);
      const best = runs.length ? Math.max(...runs.map((entry) => entry.score)) : undefined;
      const attempt = loadAttempt(item.id);
      const open = Boolean(attempt && attempt.inputs.length > 0 && !attempt.inputs.some((input) => input.type === "close"));
      const progress: Progress = runs.some((entry) => entry.status === "recovered") ? "solved" : open ? "inProgress" : runs.length ? "tried" : "new";
      next[item.id] = { progress, best };
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo puede leerse tras hidratar.
    setLocal(next);
  }, [items]);

  const progressOf = (id: string): { progress: Progress; best?: number } => {
    const server = saved[id];
    const browser = local[id] ?? { progress: "new" as Progress };
    if (server?.solved || browser.progress === "solved") return { progress: "solved", best: Math.max(server?.best ?? 0, browser.best ?? 0) };
    if (browser.progress === "inProgress") return browser;
    if (server || browser.progress === "tried") return { progress: "tried", best: Math.max(server?.best ?? 0, browser.best ?? 0) };
    return browser;
  };

  const select = (event: MouseEvent<HTMLAnchorElement>, nextArea: Area, nextLevel: Level) => {
    event.preventDefault();
    setArea(nextArea);
    setLevel(nextLevel);
    try {
      window.history.replaceState(null, "", href(nextArea, nextLevel));
    } catch {
      // Sin History API: el filtro sigue funcionando en memoria.
    }
  };

  const needle = normalize(query.trim());
  const matchesText = (item: CatalogItem) => !needle || normalize([item.title, item.summary, item.service, ...item.skills, ...item.technologies, ui.categories[item.category]].join(" ")).includes(needle);
  const matchesSolved = (item: CatalogItem) => !hideSolved || progressOf(item.id).progress !== "solved";
  const base = items.filter((item) => matchesText(item) && matchesSolved(item));
  const visible = base.filter((item) => (area === "all" || item.category === area) && (level === "all" || item.difficulty === level));

  const areaStats = useMemo(() => {
    const stats = new Map<Area, { total: number; solved: number }>();
    for (const item of items) {
      for (const key of ["all", item.category] as Area[]) {
        const current = stats.get(key) ?? { total: 0, solved: 0 };
        current.total += 1;
        if ((saved[item.id]?.solved) || local[item.id]?.progress === "solved") current.solved += 1;
        stats.set(key, current);
      }
    }
    return stats;
  }, [items, local, saved]);

  const shownIn = (candidate: Area) => base.filter((item) => (candidate === "all" || item.category === candidate) && (level === "all" || item.difficulty === level)).length;
  const areas: Area[] = ["all", ...SCENARIO_CATEGORIES.filter((category) => items.some((item) => item.category === category))];
  const filtered = area !== "all" || level !== "all" || Boolean(needle) || hideSolved;

  return <section id="pg-catalog" className="ent-section pg-catalog" aria-labelledby="pg-incidents-heading">
    <div className="pg-catalog-head">
      <div>
        <h2 id="pg-incidents-heading">{label.incidents}</h2>
        <p className="pg-muted">{label.incidentsLead}</p>
      </div>
      <div className="pg-catalog-tools" role="group" aria-label={label.catalogFilters}>
        <label className="pg-search">
          <span className="pg-sr">{label.search}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={label.searchPlaceholder} />
        </label>
        <label className="pg-toggle"><input type="checkbox" checked={hideSolved} onChange={(event) => setHideSolved(event.target.checked)} /> {label.onlyPending}</label>
      </div>
    </div>

    <div className="pg-catalog-body">
      <nav className="pg-areas" aria-label={label.areas}>
        <ul>
          {areas.map((candidate) => {
            const stats = areaStats.get(candidate) ?? { total: 0, solved: 0 };
            const name = candidate === "all" ? label.allAreas : ui.categories[candidate];
            return <li key={candidate}>
              <a href={href(candidate, level)} aria-current={area === candidate ? "true" : undefined} onClick={(event) => select(event, candidate, level)} data-area={candidate}>
                <span>{name}</span>
                <small>
                  <span aria-hidden="true">{shownIn(candidate)}{stats.solved ? ` · ✓ ${stats.solved}` : ""}</span>
                  <span className="pg-sr">{label.areaCount.replace("{count}", String(shownIn(candidate)))}{stats.solved ? `, ${label.areaSolved.replace("{count}", String(stats.solved))}` : ""}</span>
                </small>
              </a>
            </li>;
          })}
        </ul>
      </nav>

      <div className="pg-catalog-results">
        <div className="pg-levels" role="group" aria-label={label.difficulty}>
          {(["all", ...SCENARIO_DIFFICULTIES] as Level[]).map((candidate) => <a key={candidate} href={href(area, candidate)} aria-current={level === candidate ? "true" : undefined} onClick={(event) => select(event, area, candidate)}>
            {candidate === "all" ? label.allLevels : ui.difficulties[candidate]}
          </a>)}
          <p className="pg-muted pg-count" role="status">{label.showing.replace("{shown}", String(visible.length)).replace("{total}", String(items.length))}</p>
        </div>

        {visible.length ? <ul className="pg-scenarios">
          {visible.map((item) => {
            const { progress, best } = progressOf(item.id);
            const statusLabel = progress === "solved" ? label.statusSolved : progress === "inProgress" ? label.inProgress : progress === "tried" ? label.statusTried : label.statusNew;
            return <li key={item.id} data-category={item.category}>
              <article className={`pg-card is-${progress}`}>
                <p className="pg-card-top">
                  <span className={`pg-sev pg-sev-${item.severity}`}>SEV{item.severity}</span>
                  <span>{ui.categories[item.category]} · {ui.difficulties[item.difficulty]}</span>
                </p>
                <h3><a href={`/playground/scenario/${item.id}`}>{item.title}</a></h3>
                <p className="pg-card-summary">{item.summary}</p>
                <p className="pg-card-meta">
                  <span>{label.estimate.replace("{minutes}", String(item.minutes))}</span>
                  <span className={`pg-progress is-${progress}`}>{progress === "solved" ? "✓ " : ""}{statusLabel}{best !== undefined && best > 0 ? ` · ${best}/100` : ""}</span>
                </p>
              </article>
            </li>;
          })}
        </ul> : <div className="pg-empty-results">
          <p>{label.noResults}</p>
          {filtered ? <a className="ent-secondary-action" href={href("all", "all")} onClick={(event) => { setQuery(""); setHideSolved(false); select(event, "all", "all"); }}>{label.clearFilters}</a> : null}
        </div>}
      </div>
    </div>
  </section>;
}
