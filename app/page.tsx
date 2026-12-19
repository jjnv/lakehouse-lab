import type { CSSProperties } from "react";
import Link from "next/link";
import PublicShell from "./components/public/PublicShell";
import { modules } from "./course-data";
import { getRequestLocale } from "./i18n/server";
import { localizeModule } from "./i18n/curriculum";
import type { Locale } from "./i18n/config";
import { getSessionUser, sessionStartPath } from "./session-auth";
import HomeChart from "./components/public/HomeChart";
import { LEARNING_PHASES, moduleSummaries } from "./enterprise/curriculum";

export const dynamic = "force-dynamic";

const homeText: Record<Locale, {
  accountProgress: string;
  accountSave: string;
  kicker: string;
  title: string;
  lead: string;
  layersCaption: string;
  layers: { name: string; body: string; tone: string }[];
  firstLessonLabel: string;
  facts: { modules: string; glossary: string; languages: string; price: string; priceValue: string };
  duration: (minutes: number) => string;
  level: string;
  startLesson: string;
  chooseGoal: string;
  independence: string;
  fromScratch: string;
  fromScratchLink: string;
  howHeading: string;
  howSteps: { href: string; title: string; body: string }[];
  phasesHeading: string;
  phasesLead: string;
  phaseRange: (first: number, last: number) => string;
  project: string;
  firstLessonLine: (minutes: number) => string;
}> = {
  es: {
    accountProgress: "Mi progreso",
    accountSave: "Guardar progreso",
    kicker: "Curso abierto de ingeniería de datos",
    title: "Empieza con fundamentos de ingeniería de datos.",
    lead: "Empieza con una lección breve sobre la arquitectura lakehouse y decide el siguiente paso después de leerla.",
    duration: (minutes) => `${minutes} min aprox.`,
    level: "Nivel inicial",
    layersCaption: "Lo que vas a entender: las capas de un lakehouse",
    layers: [
      { name: "Gobierno", body: "Catálogo, permisos y linaje: las líneas de la carta", tone: "governance" },
      { name: "Gold", body: "Métricas listas para negocio", tone: "gold" },
      { name: "Silver", body: "Datos limpios y validados", tone: "silver" },
      { name: "Bronze", body: "Ingesta en bruto, sin perder nada", tone: "bronze" },
      { name: "Almacenamiento abierto", body: "Archivos Delta y Parquet", tone: "storage" },
    ],
    firstLessonLabel: "Primera lección",
    facts: { modules: "Módulos", glossary: "Términos de glosario", languages: "Idiomas", price: "Lectura", priceValue: "Libre" },
    startLesson: "Empezar la primera lección",
    chooseGoal: "Elegir otro objetivo",
    independence: "Proyecto independiente de Databricks. Puedes leer sin registrarte.",
    fromScratch: "¿Empiezas desde cero?",
    fromScratchLink: "Lee antes los fundamentos de datos",
    howHeading: "Cómo aprender aquí",
    howSteps: [
      { href: "/fundamentos", title: "Fundamentos", body: "Datos, archivos, SQL, Spark y lakehouse explicados desde cero, con analogías y autocomprobación." },
      { href: "/catalogo", title: "Temario por módulos", body: "32 módulos con lecciones ordenadas: lo esencial, la idea, cómo funciona, un caso práctico y código." },
      { href: "/glosario", title: "Glosario", body: "Más de 130 términos con definición llana, ejemplo y términos relacionados, en español e inglés." },
      { href: "/simulacros", title: "Practica", body: "Laboratorios guiados y simulacros para comprobar lo aprendido antes de certificarte." },
    ],
    phasesHeading: "El temario, de la orilla a lo profundo",
    phasesLead: "Los números son los módulos, igual que los sondeos de la carta. Síguelos en orden o entra directamente por el que necesites.",
    phaseRange: (first, last) => (first === last ? `módulo ${first}` : `módulos ${first} a ${last}`),
    project: "proyecto",
    firstLessonLine: (minutes) => `${minutes} min aprox., nivel inicial`,
  },
  en: {
    accountProgress: "My progress",
    accountSave: "Save progress",
    kicker: "An open data engineering course",
    title: "Start with data engineering fundamentals.",
    lead: "Start with a short lesson on lakehouse architecture, then choose your next step after reading it.",
    duration: (minutes) => `About ${minutes} min`,
    level: "Beginner level",
    layersCaption: "What you will understand: the layers of a lakehouse",
    layers: [
      { name: "Governance", body: "Catalog, permissions and lineage: the lines on the chart", tone: "governance" },
      { name: "Gold", body: "Business-ready metrics", tone: "gold" },
      { name: "Silver", body: "Clean, validated data", tone: "silver" },
      { name: "Bronze", body: "Raw ingestion, nothing lost", tone: "bronze" },
      { name: "Open storage", body: "Delta and Parquet files", tone: "storage" },
    ],
    firstLessonLabel: "First lesson",
    facts: { modules: "Modules", glossary: "Glossary terms", languages: "Languages", price: "Reading", priceValue: "Free" },
    startLesson: "Start the first lesson",
    chooseGoal: "Choose another goal",
    independence: "Independent from Databricks. You can read without signing up.",
    fromScratch: "Starting from scratch?",
    fromScratchLink: "Read the data foundations first",
    howHeading: "How to learn here",
    howSteps: [
      { href: "/fundamentos", title: "Foundations", body: "Data, files, SQL, Spark and the lakehouse explained from scratch, with analogies and self-checks." },
      { href: "/catalogo", title: "Curriculum by module", body: "32 modules with ordered lessons: the essentials, the idea, how it works, a worked example and code." },
      { href: "/glosario", title: "Glossary", body: "Over 130 terms with a plain definition, an example and related terms, in Spanish and English." },
      { href: "/simulacros", title: "Practice", body: "Guided labs and practice exams to check what you learned before certifying." },
    ],
    phasesHeading: "The curriculum, from the shore to deep water",
    phasesLead: "The numbers are the modules, just like the soundings on the chart. Follow them in order or go straight to the one you need.",
    phaseRange: (first, last) => (first === last ? `module ${first}` : `modules ${first} to ${last}`),
    project: "project",
    firstLessonLine: (minutes) => `about ${minutes} min, beginner level`,
  },
};

export default async function RootPage() {
  const locale = await getRequestLocale();
  const text = homeText[locale];
  const user = await getSessionUser();
  const accountHref = user ? "/inicio" : sessionStartPath("/inicio");
  const accountLabel = user ? text.accountProgress : text.accountSave;
  const firstModule = localizeModule(modules[0], locale);
  const firstLesson = firstModule.lessons[0];
  const firstLessonHref = `/curso/${firstModule.slug}/${firstLesson.id}`;
  const firstLessonMinutes = Math.max(12, Math.round((firstModule.minutes * 0.5) / firstModule.lessons.length));
  const summaries = moduleSummaries(locale);
  const kindById = new Map(modules.map((module) => [module.id, module.kind]));
  const phases = LEARNING_PHASES.map((phase) => ({
    id: phase.id,
    modules: summaries.filter((summary) => summary.phaseId === phase.id),
  })).filter((phase) => phase.modules.length > 0);

  return (
    <PublicShell accountHref={accountHref} accountLabel={accountLabel} active="home" locale={locale}>
      <main id="public-main" className="carta-home" tabIndex={-1}>
        <section className="carta-hero" aria-labelledby="home-heading" data-sonar-surface>
          <div className="carta-hero-copy">
            <p className="public-kicker">{text.kicker}</p>
            <h1 id="home-heading">{text.title}</h1>
            <p className="carta-hero-lead">{text.lead}</p>
            <div className="public-actions">
              <Link className="public-primary" href={firstLessonHref}>{text.startLesson}</Link>
              <Link className="carta-quiet-link" href="/ruta">{text.chooseGoal}</Link>
            </div>
            <p className="carta-hero-first">
              <span>{text.firstLessonLabel}</span>
              <Link href={firstLessonHref}>{firstLesson.title}</Link>
              <small>{text.firstLessonLine(firstLessonMinutes)}</small>
            </p>
            <p className="public-trust">{text.fromScratch} <Link href="/fundamentos">{text.fromScratchLink}</Link>.</p>
          </div>
          <HomeChart locale={locale} layers={text.layers} moduleCount={modules.length} />
        </section>

        <dl className="carta-facts">
          <div><dt>{text.facts.modules}</dt><dd>{modules.length}</dd></div>
          <div><dt>{text.facts.glossary}</dt><dd>130+</dd></div>
          <div><dt>{text.facts.languages}</dt><dd>ES / EN</dd></div>
          <div><dt>{text.facts.price}</dt><dd>{text.facts.priceValue}</dd></div>
        </dl>

        <section className="carta-phases" aria-labelledby="home-phases-heading">
          <header>
            <h2 id="home-phases-heading">{text.phasesHeading}</h2>
            <p>{text.phasesLead}</p>
          </header>
          <ol>
            {phases.map((phase, index) => {
              const first = Number(phase.modules[0].number);
              const last = Number(phase.modules[phase.modules.length - 1].number);
              return (
                <li key={phase.id} style={{ "--carta-depth": index / Math.max(1, phases.length - 1) } as CSSProperties}>
                  <div className="carta-phase-name">
                    <h3>{phase.modules[0].phase}</h3>
                    <p>{text.phaseRange(first, last)}</p>
                  </div>
                  <ol>
                    {phase.modules.map((summary) => (
                      <li key={summary.id}>
                        <Link href={`/curso/${summary.slug}`}>
                          <em>{Number(summary.number)}</em>
                          <span>
                            {summary.title}
                            {kindById.get(summary.id) !== "standard" ? <small>{text.project}</small> : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="carta-steps" aria-labelledby="home-steps-heading">
          <h2 id="home-steps-heading">{text.howHeading}</h2>
          <ol>
            {text.howSteps.map((step) => (
              <li key={step.href}>
                <Link href={step.href}>{step.title}</Link>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>
        <p className="public-trust carta-independence">{text.independence}</p>
      </main>
    </PublicShell>
  );
}
