import type { Metadata } from "next";
import AppShell from "../components/enterprise/AppShell";
import { getOptionalEnterprisePageContext } from "../components/enterprise/getShellContext";
import SqlLabWorkspace from "../components/sql-lab/SqlLabWorkspace";
import { getRequestLocale } from "../i18n/server";
import { SQL_CHALLENGES, sqlChallengeById } from "./challenges";
import { SQL_LAB_UI } from "./i18n";
import "./sql-lab.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return {
    title: "SQL Lab",
    description: locale === "en"
      ? "Practice data engineering SQL in your browser with a read-only engine written in Rust and compiled to WebAssembly."
      : "Practica SQL de ingeniería de datos en tu navegador con un motor de solo lectura escrito en Rust y compilado a WebAssembly.",
    alternates: { canonical: "/sql-lab" },
  };
}

type SqlLabSearchParams = Promise<{ reto?: string | string[] }>;

export default async function SqlLabPage({ searchParams }: { searchParams: SqlLabSearchParams }) {
  const requested = await searchParams;
  const candidate = Array.isArray(requested.reto) ? requested.reto[0] : requested.reto;
  const initialChallengeId = (candidate ? sqlChallengeById(candidate)?.id : undefined) ?? SQL_CHALLENGES[0].id;
  const context = await getOptionalEnterprisePageContext();
  const locale = context.locale;
  const ui = SQL_LAB_UI[locale];
  const authenticated = Boolean(context.learner);

  return <AppShell active="sql-lab" title="SQL Lab" variant={authenticated ? "workspace" : "explore"} authenticated={authenticated} brand={context.brand} userDisplayName={context.userDisplayName} locale={locale}>
    <div className="ent-page-stack sql-lab-page">
      <section className="ent-page-intro">
        <div>
          <p className="ent-kicker">{ui.kicker}</p>
          <h2>{ui.title}</h2>
          <p>{ui.lead}</p>
        </div>
      </section>
      <p className="sql-lab-engine" role="note"><strong>{ui.engineBadge}.</strong> {ui.engineNote}</p>
      <SqlLabWorkspace locale={locale} initialChallengeId={initialChallengeId} />
    </div>
  </AppShell>;
}
