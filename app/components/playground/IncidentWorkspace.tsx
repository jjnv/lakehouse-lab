"use client";

import { useEffect, useState } from "react";
import { clockAt } from "../../playground/domain/clock";
import { evaluateCondition } from "../../playground/domain/conditions";
import type { ActionKind, LearningMode, PlaygroundLocale, ScenarioDefinition, SimulationAction, SimulationState } from "../../playground/domain/types";
import { LEARNING_MODES } from "../../playground/domain/types";
import { MAX_DIAGNOSIS_HYPOTHESES, actionAvailability, applyInput, createSimulation, isTerminal, replay, timeLimitFor } from "../../playground/engines/incident-engine";
import { evaluateAttempt } from "../../playground/evaluation/evaluate";
import type { LessonLink } from "../../playground/evaluation/report";
import { eventText, messageCopy } from "../../playground/i18n/resolve";
import { PLAYGROUND_UI } from "../../playground/i18n/ui";
import { PLAYGROUND_SCENARIOS, scenarioById } from "../../playground/scenarios";
import MetricPanel from "./MetricPanel";
import PlaygroundReport, { type SaveStatus } from "./PlaygroundReport";
import { loadAttempt, pushHistory, randomKey, randomSeed, saveAttempt } from "./storage";

type Props = { scenarioId: string; locale: PlaygroundLocale; authenticated: boolean; lessons: LessonLink[] };
type Session = { seed: number; mode: LearningMode; inputs: SimulationAction[]; idempotencyKey: string; savedAttemptId?: string };
type View = "actions" | "evidence" | "timeline" | "context";
type SideView = Exclude<View, "actions">;
type Group = "investigate" | "act" | "recover" | "validate" | "communicate" | "diagnosis";

/** Pestañas de la consola: agrupan los tipos de acción para no listar todo a la vez. */
const GROUPS: Array<{ id: Group; kinds: ActionKind[]; label: string }> = [
  { id: "investigate", kinds: ["investigate"], label: "groupInvestigate" },
  { id: "act", kinds: ["mitigate", "change"], label: "groupAct" },
  { id: "recover", kinds: ["recover"], label: "groupRecover" },
  { id: "validate", kinds: ["validate"], label: "groupValidate" },
  { id: "communicate", kinds: ["communicate", "prevent"], label: "groupCommunicate" },
  { id: "diagnosis", kinds: [], label: "groupDiagnosis" },
];
const KIND_LABEL: Record<ActionKind, string> = { investigate: "kindInvestigate", mitigate: "kindMitigate", change: "kindChange", recover: "kindRecover", validate: "kindValidate", communicate: "kindCommunicate", prevent: "kindPrevent" };
const RISK_LABEL = { none: "riskNone", low: "riskLow", medium: "riskMedium", high: "riskHigh" } as const;
const WIDE_QUERY = "(min-width: 821px)";

function currentState(definition: ScenarioDefinition, session: Session): SimulationState {
  try {
    return replay(definition, { seed: session.seed, mode: session.mode }, session.inputs);
  } catch {
    return createSimulation(definition, { seed: session.seed, mode: session.mode });
  }
}

export default function IncidentWorkspace({ scenarioId, locale, authenticated, lessons }: Props) {
  const scenario = scenarioById(scenarioId);
  if (!scenario) throw new Error(`Escenario desconocido: ${scenarioId}`);
  const definition = scenario.definition;
  const copy = scenario.copy[locale];
  const ui = PLAYGROUND_UI[locale];
  const label = ui.labels;

  const [boot, setBoot] = useState<{ session: Session; ready: boolean; resumed: boolean }>(() => ({ session: { seed: 1, mode: "guided", inputs: [], idempotencyKey: "pending-key-000000" }, ready: false, resumed: false }));
  const { session, ready, resumed } = boot;
  const [view, setView] = useState<View>("actions");
  const [side, setSide] = useState<SideView>("evidence");
  const [wide, setWide] = useState(false);
  const [group, setGroup] = useState<Group>("investigate");
  const [hypotheses, setHypotheses] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [inputError, setInputError] = useState<string | null>(null);

  // Recupera el intento local (si existe y es de esta versión) tras hidratar.
  useEffect(() => {
    const stored = loadAttempt(definition.id);
    let next: Session = { seed: randomSeed(), mode: "guided", inputs: [], idempotencyKey: randomKey() };
    let wasResumed = false;
    if (stored && stored.version === definition.version.version) {
      try {
        replay(definition, { seed: stored.seed, mode: stored.mode }, stored.inputs);
        next = { seed: stored.seed, mode: stored.mode, inputs: stored.inputs, idempotencyKey: stored.idempotencyKey, savedAttemptId: stored.savedAttemptId };
        wasResumed = stored.inputs.length > 0;
      } catch {
        // Intento local incompatible: se empieza de nuevo.
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo puede leerse tras hidratar.
    setBoot({ session: next, ready: true, resumed: wasResumed });
  }, [definition]);

  // En escritorio la consola y el panel lateral conviven; en móvil se muestra un panel cada vez.
  useEffect(() => {
    let media: MediaQueryList | null = null;
    try {
      media = window.matchMedia(WIDE_QUERY);
    } catch {
      return;
    }
    const update = () => setWide(media?.matches ?? false);
    update();
    media.addEventListener?.("change", update);
    return () => media?.removeEventListener?.("change", update);
  }, []);

  const state: SimulationState = currentState(definition, session);
  const finished = isTerminal(state);
  const evaluation = finished ? evaluateAttempt(definition, state) : null;
  const availability = new Map(actionAvailability(definition, state).map((item) => [item.actionId, item]));
  const lastEvent = [...state.events].reverse().find((event) => event.type !== "message");
  const lastMessage = [...state.events].reverse().find((event) => event.type === "message");
  const startsAt = definition.incident.startsAt;
  const limit = timeLimitFor(definition, session.mode);
  const remaining = Math.max(0, limit - state.elapsedMinutes);

  const persist = (next: Session, keepResumed = resumed) => {
    setBoot({ session: next, ready: true, resumed: keepResumed });
    saveAttempt({ scenarioId: definition.id, version: definition.version.version, ...next });
  };

  const send = (input: SimulationAction) => {
    try {
      const nextState = applyInput(definition, state, input);
      setInputError(null);
      const next = { ...session, inputs: [...session.inputs, input] };
      persist(next);
      if (isTerminal(nextState)) {
        const result = evaluateAttempt(definition, nextState);
        pushHistory({ scenarioId: definition.id, score: result.score, status: nextState.status, mode: session.mode, at: new Date().toISOString() });
      }
    } catch (error) {
      setInputError(error instanceof Error ? error.message : "ERROR");
    }
  };

  const restart = (mode: LearningMode = session.mode) => {
    setHypotheses([]);
    setSaveStatus("idle");
    setGroup("investigate");
    persist({ seed: randomSeed(), mode, inputs: [], idempotencyKey: randomKey() }, false);
  };

  // Reiniciar o cambiar de modo descarta el intento: con acciones hechas, se confirma antes.
  const requestRestart = (mode?: LearningMode) => {
    if (session.inputs.length && !window.confirm(label.restartConfirm)) return;
    restart(mode);
  };

  const save = async () => {
    setSaveStatus("saving");
    try {
      const response = await fetch("/api/playground/attempts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenarioId: definition.id, scenarioVersion: definition.version.version, mode: session.mode, seed: session.seed, inputs: session.inputs, idempotencyKey: session.idempotencyKey }),
      });
      if (response.status === 401) return setSaveStatus("needs-session");
      if (!response.ok) return setSaveStatus("error");
      const body = await response.json() as { attempt: { id: string } };
      persist({ ...session, savedAttemptId: body.attempt.id });
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  };

  const hint = session.mode === "guided" && !finished ? scenario.hints.find((item) => evaluateCondition(item.when, state)) : undefined;
  const hintText = hint ? copy.hints.find((item) => item.id === hint.id)?.text : undefined;
  const effectiveSaveStatus: SaveStatus = saveStatus === "idle" && session.savedAttemptId ? "saved" : saveStatus;
  const position = PLAYGROUND_SCENARIOS.findIndex((item) => item.definition.id === definition.id);
  const nextScenario = PLAYGROUND_SCENARIOS[(position + 1) % PLAYGROUND_SCENARIOS.length];

  if (finished && evaluation) {
    return <div className="pg-workspace">
      <PlaygroundReport scenario={scenario} locale={locale} state={state} evaluation={evaluation} lessons={lessons} authenticated={authenticated} saveStatus={effectiveSaveStatus} onSave={save} onRestart={() => restart()} next={{ href: `/playground/scenario/${nextScenario.definition.id}`, title: nextScenario.copy[locale].title }} />
    </div>;
  }

  const sideView: SideView = view === "actions" ? side : view;
  const openView = (next: View) => {
    setView(next);
    if (next !== "actions") setSide(next);
  };
  const viewButton = (id: View, text: string, badge?: number) => {
    const pressed = wide ? id === sideView : id === view;
    return <button type="button" data-view={id} aria-pressed={pressed} aria-controls={`pg-panel-${id}`} onClick={() => openView(id)}>
      {text}{badge ? <span className="pg-tab-badge">{badge}</span> : null}
    </button>;
  };

  const groupActions = (current: Group) => {
    const kinds = GROUPS.find((item) => item.id === current)?.kinds ?? [];
    return definition.actions.filter((action) => kinds.includes(action.kind));
  };
  const availableIn = (current: Group) => groupActions(current).filter((action) => availability.get(action.id)?.available).length;
  const visibleGroups = GROUPS.filter((item) => item.id === "diagnosis" || groupActions(item.id).length > 0);
  const actions = groupActions(group);
  const mixedKinds = new Set(actions.map((action) => action.kind)).size > 1;
  const revealed = [...state.revealedEvidence].reverse();

  return <div className="pg-workspace" aria-busy={!ready}>
    {resumed ? <p className="pg-resume" role="status">{label.resumeNotice}</p> : null}

    <header className={`pg-pager pg-pager-${definition.incident.severity}`}>
      <div className="pg-pager-id">
        <span className={`pg-sev pg-sev-${definition.incident.severity}`} title={label.severity}>SEV{definition.incident.severity}</span>
        <div>
          <strong>{copy.service}</strong>
          <span>{label.alertAt} {startsAt} · {ui.statuses[state.status]}</span>
        </div>
      </div>
      <dl className="pg-statusbar">
        <div className="pg-clock"><dt>{label.clockNow}</dt><dd>{clockAt(startsAt, state.elapsedMinutes)}</dd></div>
        <div><dt>{label.elapsed}</dt><dd>{state.elapsedMinutes} / {limit} {label.minutes}</dd></div>
        <div><dt>{label.cost}</dt><dd>{Math.round(state.cost * 100) / 100} {label.units}</dd></div>
        <div><dt>{label.evidence}</dt><dd>{state.revealedEvidence.length} / {definition.evidence.length}</dd></div>
      </dl>
      <div className="pg-pager-controls">
        <label className="pg-mode">
          <span>{label.mode}</span>
          <select value={session.mode} onChange={(event) => requestRestart(event.target.value as LearningMode)} aria-describedby="pg-mode-help">
            {LEARNING_MODES.map((mode) => <option key={mode} value={mode}>{ui.modes[mode].label}</option>)}
          </select>
        </label>
        <button type="button" className="ent-secondary-action" onClick={() => requestRestart()}>{label.restart}</button>
      </div>
      <div className="pg-timebar" aria-hidden="true"><i style={{ width: `${Math.min(100, (state.elapsedMinutes / limit) * 100)}%` }} /></div>
      <p id="pg-mode-help" className="pg-muted pg-pager-note">{ui.modes[session.mode].description} · {label.timeLeft}: {remaining} {label.minutes} · {label.syntheticNotice}</p>
    </header>

    <div className="pg-feed">
      <p className="pg-live" aria-live="polite">{lastEvent ? eventText(scenario, locale, lastEvent.textKey) : ""}</p>
      {lastMessage ? (() => {
        const message = messageCopy(scenario, locale, lastMessage.textKey);
        return message ? <aside className={`pg-incoming is-${lastMessage.severity}`} aria-label={label.latestMessage}>
          <span className="pg-incoming-time">{clockAt(startsAt, lastMessage.atMinute)}</span>
          <p><strong>{message.from}:</strong> {message.text}</p>
          <button type="button" className="pg-link-button" onClick={() => openView("timeline")}>{label.openChannel}</button>
        </aside> : null;
      })() : null}
      {inputError ? <p className="pg-alert" role="alert">{inputError}</p> : null}
      {hintText ? <aside className="pg-hint" aria-label={label.hint}><strong>{label.hint}:</strong> {hintText}</aside> : null}
    </div>

    <section className="pg-metrics-section" aria-labelledby="pg-metrics-heading">
      <h2 id="pg-metrics-heading" className="pg-sr">{label.metrics}</h2>
      <MetricPanel definition={definition} state={state} labels={copy.metrics} locale={locale} targetLabel={label.target} />
    </section>

    <div className="pg-grid">
      <nav className="pg-panel-switch" aria-label={label.workspacePanels}>
        {viewButton("actions", label.tabActions)}
        {viewButton("evidence", label.tabEvidence, state.revealedEvidence.length)}
        {viewButton("timeline", label.tabTimeline)}
        {viewButton("context", label.tabContext)}
      </nav>

      <section id="pg-panel-actions" className="pg-panel pg-console" data-active={view === "actions"} aria-labelledby="pg-actions-heading">
        <div className="pg-console-head">
          <h2 id="pg-actions-heading">{label.actions}</h2>
          <ul className="pg-objectives" aria-label={label.checklist}>
            {definition.objectives.map((objective) => {
              const met = evaluateCondition(objective.condition, state);
              return <li key={objective.id} className={met ? "is-met" : ""}><span aria-hidden="true">{met ? "✓" : "○"}</span> {copy.objectives[objective.id]} <span className="pg-sr">({met ? label.met : label.pending})</span></li>;
            })}
          </ul>
        </div>

        <div className="pg-kind-tabs" role="group" aria-label={label.actionGroups}>
          {visibleGroups.map((item) => {
            const count = item.id === "diagnosis" ? null : availableIn(item.id);
            const done = item.id === "diagnosis" && state.diagnosis !== null;
            return <button key={item.id} type="button" data-group={item.id} aria-pressed={group === item.id} aria-controls="pg-action-list" onClick={() => setGroup(item.id)}>
              <span>{label[item.label]}</span>
              {count !== null ? <small><span aria-hidden="true">{count}</span><span className="pg-sr">{`, ${count} ${label.available}`}</span></small> : (done ? <small aria-hidden="true">✓</small> : null)}
            </button>;
          })}
        </div>

        <div id="pg-action-list" className="pg-action-list">
          {group === "diagnosis" ? <fieldset className="pg-diagnosis" disabled={!ready || state.diagnosis !== null}>
            <legend>{label.diagnose}</legend>
            <p className="pg-muted">{state.diagnosis ? label.diagnosisDeclared : label.diagnoseLead}</p>
            {definition.diagnosis.map((option) => {
              const checked = state.diagnosis ? state.diagnosis.includes(option.id) : hypotheses.includes(option.id);
              return <label key={option.id}>
                <input type="checkbox" checked={checked} onChange={(event) => setHypotheses((current) => event.target.checked ? [...current, option.id].slice(0, MAX_DIAGNOSIS_HYPOTHESES) : current.filter((id) => id !== option.id))} />
                <span>{copy.diagnosis[option.id]}</span>
              </label>;
            })}
            <button type="button" className="ent-secondary-action" disabled={!hypotheses.length || state.diagnosis !== null} onClick={() => send({ type: "diagnose", hypotheses })}>{label.diagnoseSubmit}</button>
          </fieldset> : <ul>
            {actions.map((action) => {
              const item = availability.get(action.id);
              const disabled = !ready || !item?.available;
              const reason = item?.reason === "already-done" ? label.done : item?.reason ? label.unavailable : null;
              return <li key={action.id}>
                <button type="button" className={`pg-action risk-${action.risk}`} disabled={disabled} onClick={() => send({ type: "action", actionId: action.id })} aria-describedby={`pg-action-${action.id}-meta`}>
                  <span>{copy.actions[action.id].label}</span>
                  <small id={`pg-action-${action.id}-meta`}>{copy.actions[action.id].description}{mixedKinds ? ` · ${label[KIND_LABEL[action.kind]]}` : ""} · {action.minutes} {label.minutes}{action.cost ? ` · ${action.cost} ${label.units}` : ""} · <b className="pg-risk">{label[RISK_LABEL[action.risk]]}</b>{reason ? ` · ${reason}` : ""}</small>
                </button>
              </li>;
            })}
          </ul>}
        </div>

        <div className="pg-close">
          <button type="button" className="ent-primary-action" disabled={!ready} onClick={() => { if (window.confirm(label.closeConfirm)) send({ type: "close" }); }}>{label.close}</button>
        </div>
      </section>

      <section id="pg-panel-evidence" className="pg-panel pg-side" data-active={view === "evidence"} data-side={sideView === "evidence"} aria-labelledby="pg-evidence-heading">
        <h2 id="pg-evidence-heading">{label.evidence}</h2>
        {revealed.length ? <ul className="pg-evidence">
          {revealed.map((id, index) => {
            const kind = definition.evidence.find((item) => item.id === id)?.kind ?? "log";
            const evidence = copy.evidence[id];
            return <li key={id}>
              <details className="pg-evidence-item" open={index === 0}>
                <summary><span className="pg-kind">{ui.evidenceKinds[kind]}</span> <span className="pg-evidence-title">{evidence.title}</span>{index === 0 && state.performed.length ? <span className="pg-new">{label.newEvidence}</span> : null}</summary>
                <div className="pg-terminal">
                  {evidence.command ? <p className="pg-cmd"><span aria-hidden="true">$</span> <code>{evidence.command}</code></p> : null}
                  <pre>{evidence.body}</pre>
                </div>
              </details>
            </li>;
          })}
        </ul> : <p className="pg-muted">{label.noEvidence}</p>}
      </section>

      <section id="pg-panel-timeline" className="pg-panel pg-side" data-active={view === "timeline"} data-side={sideView === "timeline"} aria-labelledby="pg-timeline-heading">
        <h2 id="pg-timeline-heading">{label.timeline}</h2>
        <ol className="pg-timeline" tabIndex={0} aria-label={label.channel}>
          {[...state.events].reverse().map((event) => {
            const message = messageCopy(scenario, locale, event.textKey);
            return <li key={event.seq} className={`is-${event.severity} type-${event.type}`}>
              <span>{clockAt(startsAt, event.atMinute)}</span>{" "}
              {message ? <><strong>{message.from}:</strong> {message.text}</> : event.type === "action" ? <strong>{eventText(scenario, locale, event.textKey)}</strong> : eventText(scenario, locale, event.textKey)}
            </li>;
          })}
        </ol>
      </section>

      <section id="pg-panel-context" className="pg-panel pg-side" data-active={view === "context"} data-side={sideView === "context"} aria-labelledby="pg-context-heading">
        <h2 id="pg-context-heading">{label.context}</h2>
        <p>{copy.business}</p>
        <h3>{label.objectives}</h3>
        <p>{copy.objectiveText}</p>
        <dl className="pg-facts">
          <div><dt>SLA / SLO</dt><dd>{copy.slo}</dd></div>
          <div><dt>{locale === "en" ? "Volume" : "Volumen"}</dt><dd>{copy.volume}</dd></div>
          <div><dt>{locale === "en" ? "Resources" : "Recursos"}</dt><dd>{copy.resources}</dd></div>
          <div><dt>{locale === "en" ? "Budget" : "Presupuesto"}</dt><dd>{copy.budget}</dd></div>
          <div><dt>{locale === "en" ? "Consumers" : "Consumidores"}</dt><dd>{copy.consumers}</dd></div>
          <div><dt>{locale === "en" ? "Recent changes" : "Cambios recientes"}</dt><dd>{copy.recentChanges}</dd></div>
          <div><dt>{locale === "en" ? "Unknowns" : "Desconocido"}</dt><dd>{copy.unknowns}</dd></div>
        </dl>
        <h3>{label.architecture}</h3>
        <ol className="pg-architecture">{copy.architecture.map((item) => <li key={item}>{item}</li>)}</ol>
      </section>
    </div>
  </div>;
}
