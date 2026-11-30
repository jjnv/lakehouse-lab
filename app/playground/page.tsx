import type { Metadata } from "next";
import AppShell from "../components/enterprise/AppShell";
import { getOptionalEnterprisePageContext } from "../components/enterprise/getShellContext";
import PlaygroundResume from "../components/playground/PlaygroundResume";
import ScenarioCatalog, { type CatalogItem } from "../components/playground/ScenarioCatalog";
import { getPlaygroundOverview } from "../enterprise/playground-service";
import { getRequestLocale } from "../i18n/server";
import { SKILL_LABELS, isSkillId } from "./domain/skills";
import { SCENARIO_CATEGORIES, SCENARIO_DIFFICULTIES, type ScenarioCategory, type ScenarioDifficulty } from "./domain/types";
import { PLAYGROUND_ROADMAP, PLAYGROUND_UI } from "./i18n/ui";
import { PLAYGROUND_SCENARIOS } from "./scenarios";
import "./playground.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return {
    title: "Data Engineering Playground",
    description: locale === "en"
      ? "Interactive production incident simulator for data engineers: investigate, decide, recover, and get an evidence-based postmortem."
      : "Simulador interactivo de incidencias de producción para Data Engineers: investiga, decide, recupera y recibe un post mortem basado en evidencias.",
    alternates: { canonical: "/playground" },
  };
}

type PlaygroundSearchParams = Promise<{ area?: string | string[]; nivel?: string | string[] }>;

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | "all" {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && (allowed as readonly string[]).includes(candidate) ? candidate as T : "all";
}

export default async function PlaygroundPage({ searchParams }: { searchParams: PlaygroundSearchParams }) {
  const requested = await searchParams;
  const initialArea = pick<ScenarioCategory>(requested.area, SCENARIO_CATEGORIES);
  const initialLevel = pick<ScenarioDifficulty>(requested.nivel, SCENARIO_DIFFICULTIES);
  const context = await getOptionalEnterprisePageContext();
  const locale = context.locale;
  const ui = PLAYGROUND_UI[locale];
  const label = ui.labels;
  const overview = context.learner ? await getPlaygroundOverview(context.learner) : null;
  const saved: Record<string, { best: number; attempts: number; solved: boolean }> = {};
  for (const attempt of overview?.attempts ?? []) {
    const current = saved[attempt.scenarioId] ?? { best: 0, attempts: 0, solved: false };
    saved[attempt.scenarioId] = { best: Math.max(current.best, attempt.score), attempts: current.attempts + 1, solved: current.solved || attempt.status === "recovered" };
  }
  const authenticated = Boolean(context.learner);
  // Solo se envía al cliente lo necesario para elegir: nunca reglas ni soluciones.
  const items: CatalogItem[] = PLAYGROUND_SCENARIOS.map(({ definition, copy }) => ({
    id: definition.id,
    category: definition.category,
    difficulty: definition.difficulty,
    severity: definition.incident.severity,
    title: copy[locale].title,
    summary: copy[locale].summary,
    service: copy[locale].service,
    minutes: definition.rubric.referenceMinutes,
    skills: definition.skills.map((skill) => SKILL_LABELS[locale][skill]),
    technologies: definition.technologies,
  }));

  return <AppShell active="playground" title="Playground" variant={authenticated ? "workspace" : "explore"} authenticated={authenticated} brand={context.brand} userDisplayName={context.userDisplayName} locale={locale}>
    <div className="ent-page-stack pg-page">
      <section className="ent-page-intro">
        <div>
          <p className="ent-kicker">{label.heroKicker}</p>
          <h2>{label.heroTitle}</h2>
          <p>{label.heroLead}</p>
        </div>
      </section>
      <p className="pg-synthetic" role="note">{label.syntheticNotice}</p>

      <PlaygroundResume locale={locale} />

      <ScenarioCatalog locale={locale} items={items} initialArea={initialArea} initialLevel={initialLevel} saved={saved} />

      <div className="pg-secondary">
        <details className="ent-section pg-fold">
          <summary><span className="pg-fold-title">{label.skillsAndHistory}</span></summary>
          <p className="pg-muted">{label.skillsNote}</p>
          {overview && overview.skills.length ? <table className="pg-skills">
            <caption className="pg-sr">{label.skills}</caption>
            <thead><tr><th scope="col">{label.skills}</th><th scope="col">{label.attempts}</th><th scope="col">{label.solved}</th><th scope="col">%</th></tr></thead>
            <tbody>{overview.skills.map((skill) => <tr key={skill.skillId}>
              <th scope="row">{isSkillId(skill.skillId) ? SKILL_LABELS[locale][skill.skillId] : skill.skillId}</th>
              <td>{skill.attempts}</td><td>{skill.solved}</td><td>{Math.round(skill.averageStrength * 100)}</td>
            </tr>)}</tbody>
          </table> : <p>{authenticated ? label.noHistory : label.saveNeedsSession}</p>}
          {overview && overview.attempts.length ? <>
            <h3>{label.recentHistory}</h3>
            <ul className="pg-history">{overview.attempts.slice(0, 8).map((attempt) => {
              const scenario = PLAYGROUND_SCENARIOS.find((item) => item.definition.id === attempt.scenarioId);
              return <li key={attempt.id}>{scenario?.copy[locale].title ?? attempt.scenarioId} · {ui.statuses[attempt.status]} · {attempt.score}/100 · {attempt.durationMinutes} {label.minutes}</li>;
            })}</ul>
          </> : null}
        </details>

        <details className="ent-section pg-fold">
          <summary><span className="pg-fold-title">{label.roadmap}</span></summary>
          <p className="pg-muted">{label.roadmapLead}</p>
          <ul className="pg-roadmap">{PLAYGROUND_ROADMAP[locale].map((item) => <li key={item.id}><span>{item.phase}</span> {item.title}</li>)}</ul>
        </details>
      </div>
    </div>
  </AppShell>;
}
