"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent } from "react";
import type { Locale } from "../../i18n/config";
import { SQL_CHALLENGES, sqlChallengeById, type SqlChallenge, type SqlChallengeLevel } from "../../sql-lab/challenges";
import { datasetTables } from "../../sql-lab/datasets";
import { createSqlEngine } from "../../sql-lab/engine";
import { SQL_LAB_UI, formatEngineError } from "../../sql-lab/i18n";
import type { SqlEngine, SqlValue } from "../../sql-lab/types";
import { tokenizeSql } from "./highlight";

const MAX_SQL_LENGTH = 4_000;
const MAX_VISIBLE_ROWS = 200;
const DRAFT_PREFIX = "lakehouse-sql-lab:draft:";
const LEVELS: SqlChallengeLevel[] = ["foundation", "intermediate", "advanced"];

type EngineState = "loading" | "ready" | "failed";
type ResultView =
  | { kind: "rows"; columns: string[]; rows: SqlValue[][]; total: number; ms: number | null }
  | { kind: "error"; message: string };
type CheckView = { kind: "pass" | "fail" | "error"; message: string };

function readDraft(challengeId: string): string | null {
  try {
    return window.localStorage.getItem(DRAFT_PREFIX + challengeId);
  } catch {
    return null;
  }
}

const subscribeToNothing = () => () => {};

function timed<T>(work: () => T): { value: T; ms: number } {
  const started = performance.now();
  const value = work();
  return { value, ms: Math.max(1, Math.round(performance.now() - started)) };
}

function writeDraft(challengeId: string, sql: string) {
  try {
    window.localStorage.setItem(DRAFT_PREFIX + challengeId, sql);
  } catch {
    // Almacenamiento no disponible (modo privado): el borrador vive solo en memoria.
  }
}

function renderValue(value: SqlValue) {
  if (value === null) return <span className="sql-null">NULL</span>;
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export default function SqlLabWorkspace({ locale, initialChallengeId }: { locale: Locale; initialChallengeId: string }) {
  const ui = SQL_LAB_UI[locale];
  const ids = { editor: useId(), help: useId(), challenge: useId() };
  const [challengeId, setChallengeId] = useState(initialChallengeId);
  const challenge = sqlChallengeById(challengeId) ?? SQL_CHALLENGES[0];
  const copy = challenge.copy[locale];
  const tables = datasetTables(challenge.datasetId);
  // El borrador solo existe en el navegador; en el servidor se muestra la consulta inicial.
  const storedDraft = useSyncExternalStore(subscribeToNothing, () => readDraft(challenge.id), () => null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const sql = edits[challenge.id] ?? storedDraft ?? challenge.starter;
  const [engineState, setEngineState] = useState<EngineState>("loading");
  const [busy, setBusy] = useState<"run" | "check" | null>(null);
  const [result, setResult] = useState<ResultView | null>(null);
  const [check, setCheck] = useState<CheckView | null>(null);
  const [discarded, setDiscarded] = useState<{ challengeId: string; sql: string } | null>(null);
  const engineRef = useRef<SqlEngine | null>(null);
  const challengeListRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const tokens = tokenizeSql(sql);

  useEffect(() => {
    let cancelled = false;
    fetch("/wasm/lakehouse_sql.wasm")
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then((bytes) => createSqlEngine(bytes))
      .then((engine) => {
        if (cancelled) return;
        engineRef.current = engine;
        setEngineState("ready");
      })
      .catch(() => {
        if (!cancelled) setEngineState("failed");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // En pantallas estrechas la lista es una tira horizontal: se centra el reto abierto sin mover la página.
  useEffect(() => {
    const list = challengeListRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    const offset = current.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollLeft += offset - (list.clientWidth - current.offsetWidth) / 2;
  }, [challengeId]);

  function selectChallenge(event: MouseEvent<HTMLAnchorElement>, next: SqlChallenge) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (next.id === challengeId) return;
    setChallengeId(next.id);
    setResult(null);
    setCheck(null);
    window.history.replaceState(null, "", `/sql-lab?reto=${encodeURIComponent(next.id)}`);
    document.getElementById(ids.challenge)?.focus();
  }

  function updateSql(next: string) {
    setDiscarded(null);
    setEdits((current) => ({ ...current, [challenge.id]: next }));
    writeDraft(challenge.id, next);
  }

  /** Vuelve a la consulta inicial, pero guarda la del usuario para poder deshacerlo. */
  function resetSql() {
    const previous = sql;
    updateSql(challenge.starter);
    setResult(null);
    setCheck(null);
    if (previous !== challenge.starter) setDiscarded({ challengeId: challenge.id, sql: previous });
  }

  function run() {
    const engine = engineRef.current;
    if (!engine || busy) return;
    setBusy("run");
    setCheck(null);
    const { value: outcome, ms } = timed(() => engine.run(sql, tables));
    setResult(outcome.ok
      ? { kind: "rows", columns: outcome.columns, rows: outcome.rows.slice(0, MAX_VISIBLE_ROWS), total: outcome.rows.length, ms }
      : { kind: "error", message: formatEngineError(outcome.error, locale) });
    setBusy(null);
  }

  async function submit() {
    if (busy) return;
    setBusy("check");
    setCheck(null);
    try {
      const response = await fetch("/api/sql-lab/check", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ challengeId: challenge.id, sql, locale }),
      });
      const body = await response.json() as { passed?: boolean; message?: string; columns?: string[]; rows?: SqlValue[][]; totalRows?: number };
      if (typeof body.passed === "boolean") {
        setCheck({ kind: body.passed ? "pass" : "fail", message: body.message ?? (body.passed ? ui.passed : ui.checkFailed) });
        if (engineState !== "ready" && body.columns && body.rows) {
          setResult({ kind: "rows", columns: body.columns, rows: body.rows, total: body.totalRows ?? body.rows.length, ms: null });
        }
      } else {
        setCheck({ kind: "error", message: body.message ?? ui.checkFailed });
      }
    } catch {
      setCheck({ kind: "error", message: ui.checkFailed });
    } finally {
      setBusy(null);
    }
  }

  function onEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      run();
    }
  }

  function syncScroll(target: HTMLTextAreaElement) {
    if (!highlightRef.current) return;
    highlightRef.current.scrollTop = target.scrollTop;
    highlightRef.current.scrollLeft = target.scrollLeft;
  }

  const status = busy === "run" ? ui.running
    : busy === "check" ? ui.checking
    : engineState === "loading" ? ui.loadingEngine
    : engineState === "failed" ? ui.engineFailed
    : ui.engineReady;

  return (
    <div className="sql-lab">
      <nav className="sql-lab-challenges" aria-label={ui.challenges}>
        <h3>{ui.challenges}</h3>
        <div ref={challengeListRef} className="sql-lab-challenge-list">
        {LEVELS.map((level) => {
          const items = SQL_CHALLENGES.filter((item) => item.level === level);
          return items.length ? <section key={level} aria-label={ui.levels[level]}>
            <p className={`sql-level sql-level-${level}`}>{ui.levels[level]}</p>
            <ul>
              {items.map((item) => <li key={item.id}>
                <a
                  href={`/sql-lab?reto=${item.id}`}
                  aria-current={item.id === challenge.id ? "page" : undefined}
                  onClick={(event) => selectChallenge(event, item)}
                >
                  <span>{item.copy[locale].title}</span>
                  <small>{ui.datasets[item.datasetId]}</small>
                </a>
              </li>)}
            </ul>
          </section> : null;
        })}
        </div>
      </nav>

      <div className="sql-lab-main">
        <article className="sql-lab-brief" aria-labelledby={ids.challenge}>
          <p className="sql-lab-meta">
            <span className={`sql-level sql-level-${challenge.level}`}>{ui.levels[challenge.level]}</span>
            <span>{ui.datasets[challenge.datasetId]}</span>
          </p>
          <h3 id={ids.challenge} tabIndex={-1}>{copy.title}</h3>
          <p>{copy.prompt}</p>
          <dl>
            <div><dt>{ui.expectedColumns}</dt><dd>{challenge.columns.map((column) => <code key={column}>{column}</code>)}</dd></div>
          </dl>
          <p className="sql-lab-order">{challenge.ordered ? ui.orderMatters : ui.orderFree}</p>
          <details>
            <summary>{ui.hints}</summary>
            <ol>{copy.hints.map((hint) => <li key={hint}>{hint}</li>)}</ol>
          </details>
          <p className="sql-lab-lesson">{ui.relatedLesson}: <a href={challenge.lesson.href}>{challenge.lesson.label[locale]}</a></p>
        </article>

        <div className="sql-lab-editor-block">
          <label htmlFor={ids.editor}>{ui.editorLabel}</label>
          <p id={ids.help} className="sql-lab-help">{ui.editorHelp}</p>
          <div className="sql-editor">
            <pre ref={highlightRef} aria-hidden="true"><code>{tokens.map((token, index) => <span key={index} className={`sql-t-${token.kind}`}>{token.text}</span>)}{"\n"}</code></pre>
            <textarea
              id={ids.editor}
              value={sql}
              maxLength={MAX_SQL_LENGTH}
              rows={10}
              wrap="off"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-describedby={ids.help}
              onChange={(event) => updateSql(event.target.value)}
              onKeyDown={onEditorKeyDown}
              onScroll={(event) => syncScroll(event.currentTarget)}
            />
          </div>
          <div className="sql-lab-actions">
            <button type="button" className="ent-primary-action" onClick={run} disabled={engineState !== "ready" || Boolean(busy)}>{ui.run}</button>
            <button type="button" className="ent-secondary-action" onClick={() => void submit()} disabled={Boolean(busy) || !sql.trim()}>{ui.check}</button>
            <button type="button" className="sql-lab-reset" onClick={resetSql}>{ui.reset}</button>
          </div>
          {discarded?.challengeId === challenge.id ? <p className="sql-lab-undo" role="status">{ui.resetDone} <button type="button" className="sql-lab-reset" onClick={() => { updateSql(discarded.sql); document.getElementById(ids.editor)?.focus(); }}>{ui.undo}</button></p> : null}
          <p className={`sql-lab-status is-${engineState}`} role="status">{status}</p>
          {check ? <p className={`sql-lab-check is-${check.kind}`} role={check.kind === "error" ? "alert" : "status"}>{check.message}</p> : null}
        </div>

        <section className="sql-lab-results" aria-label={ui.results}>
          <h3>{ui.results}</h3>
          {!result ? <p>{ui.noResultYet}</p> : result.kind === "error" ? <p className="sql-lab-error" role="alert">{result.message}</p>
            : result.columns.length === 0 || result.total === 0 ? <p>{ui.emptyResult}</p>
            : <div className="sql-table-scroll" role="region" aria-label={ui.results} tabIndex={0}>
              <table>
                <caption>{result.ms === null ? `${result.total}` : ui.resultCaption(result.total, result.ms)}{result.total > result.rows.length ? ` · ${ui.truncated(result.rows.length, result.total)}` : ""}</caption>
                <thead><tr>{result.columns.map((column, index) => <th key={`${column}-${index}`} scope="col">{column}</th>)}</tr></thead>
                <tbody>{result.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((value, index) => <td key={index} className={typeof value === "number" ? "is-number" : undefined}>{renderValue(value)}</td>)}</tr>)}</tbody>
              </table>
            </div>}
        </section>

        <section className="sql-lab-schema" aria-label={ui.schema}>
          <h3>{ui.schema}</h3>
          <div>
            {Object.entries(tables).map(([name, table]) => <details key={name}>
              <summary><code>{name}</code> <small>{table.rows.length}</small></summary>
              <p className="sql-lab-columns">{table.columns.map((column) => <code key={column}>{column}</code>)}</p>
              <div className="sql-table-scroll" role="region" aria-label={`${ui.sample}: ${name}`} tabIndex={0}>
                <table>
                  <caption className="sql-sr">{`${ui.sample}: ${name}`}</caption>
                  <thead><tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
                  <tbody>{table.rows.slice(0, 5).map((row, rowIndex) => <tr key={rowIndex}>{row.map((value, index) => <td key={index}>{renderValue(value)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </details>)}
          </div>
        </section>
      </div>
    </div>
  );
}
