"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AssessmentKind,
  AssessmentTimingMode,
} from "../../enterprise/assessment";
import type { AssessmentAttemptPublic } from "../../enterprise/contracts";
import { assessmentPanelText } from "../../i18n/dictionaries";
import type { Locale } from "../../i18n/config";
import type { SaveStateValue } from "./SaveState";

type AssessmentResultView = {
  scorePercent: number;
  passed: boolean;
  correctAnswers: number;
  totalQuestions: number;
  completed: boolean;
  corrections: Array<{
    questionId: string;
    selectedOptionId: string | null;
    correctOptionId: string;
    correct: boolean;
    explanation: string;
    domain: string;
  }>;
  domainBreakdown: Array<{
    domain: string;
    totalQuestions: number;
    correctAnswers: number;
    scorePercent: number;
  }>;
};

export type AssessmentRequirement = {
  text: string;
  completed: number;
  required: number;
  unit: string;
  href: string;
  action: string;
};

type Props = {
  kind: AssessmentKind;
  moduleId?: string;
  revision: number;
  title: string;
  bestScore: number | null;
  /** Lo que falta para poder empezar. Sustituye a los controles de inicio hasta cumplirlo. */
  requirement?: AssessmentRequirement;
  onState: (state: SaveStateValue) => void;
  onCompleted: () => Promise<void> | void;
  locale?: Locale;
};

async function responseBody<T>(
  response: Response,
  locale: Locale = "es",
): Promise<{ data: T; revision?: number }> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = body as { message?: string };
    throw new Error(error.message || (locale === "en" ? "Could not complete assessment." : "No se pudo completar la evaluación."));
  }
  const value =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const revisionRecord =
    value.revision && typeof value.revision === "object"
      ? (value.revision as Record<string, unknown>)
      : null;
  return {
    data: (value.data ?? value) as T,
    ...(typeof revisionRecord?.value === "number"
      ? { revision: revisionRecord.value }
      : {}),
  };
}

export default function AssessmentPanel({
  kind,
  moduleId,
  revision,
  title,
  bestScore,
  requirement,
  onState,
  onCompleted,
  locale = "es",
}: Props) {
  const text = assessmentPanelText[locale] ?? assessmentPanelText.es;
  const [timingMode, setTimingMode] = useState<AssessmentTimingMode>("untimed");
  const [attempt, setAttempt] = useState<AssessmentAttemptPublic | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [result, setResult] = useState<AssessmentResultView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [warning, setWarning] = useState("");
  const [recovering, setRecovering] = useState(true);
  const [starting, setStarting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [marked, setMarked] = useState<string[]>([]);
  const [currentRevision, setCurrentRevision] = useState(revision);
  const submittingRef = useRef(false);
  const pageSize = kind === "module-quiz" ? 4 : 10;
  const effectiveRevision = Math.max(currentRevision, revision);

  const restoreAttempt = useCallback((next: AssessmentAttemptPublic) => {
    setAttempt(next);
    setSelections(next.selections ?? {});
    setTimingMode(next.timingMode);
    setResult(null);
    const storageKey = `lakehouse-assessment:${next.id}`;
    const savedPage = Number(window.sessionStorage.getItem(`${storageKey}:page`) ?? 0);
    const maximumPage = Math.max(0, Math.ceil(next.assessment.questions.length / pageSize) - 1);
    const restoredPage = Number.isInteger(savedPage) && savedPage >= 0 ? Math.min(savedPage, maximumPage) : 0;
    setPage(restoredPage);
    setCurrentQuestionIndex(restoredPage * pageSize);
    try {
      const savedMarked = JSON.parse(window.sessionStorage.getItem(`${storageKey}:marked`) ?? "[]");
      setMarked(Array.isArray(savedMarked) ? savedMarked.filter((item): item is string => typeof item === "string") : []);
    } catch {
      setMarked([]);
    }
    setSecondsLeft(
      next.expiresAt
        ? Math.max(0, Math.floor((Date.parse(next.expiresAt) - Date.now()) / 1000))
        : null,
    );
  }, [pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ kind });
    if (moduleId) params.set("moduleId", moduleId);
    void (async () => {
      try {
        const response = await fetch(`/api/assessments?${params}`, {
          cache: "no-store",
          headers: { accept: "application/json" },
          signal: controller.signal,
        });
        const body = await response.json().catch(() => ({})) as { attempt?: AssessmentAttemptPublic | null; message?: string };
        if (!response.ok) throw new Error(body.message || (locale === "en" ? "Could not retrieve attempt." : "No se pudo recuperar el intento."));
        if (body.attempt) restoreAttempt(body.attempt);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : (locale === "en" ? "Could not retrieve attempt." : "No se pudo recuperar el intento."));
      } finally {
        if (!controller.signal.aborted) setRecovering(false);
      }
    })();
    return () => controller.abort();
  }, [kind, locale, moduleId, restoreAttempt]);

  const start = useCallback(async () => {
    setError(null);
    setStarting(true);
    try {
      const response = await fetch("/api/assessments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind,
          moduleId,
          timingMode,
          clientMutationId: crypto.randomUUID(),
          expectedRevision: effectiveRevision,
        }),
      });
      const envelope = await responseBody<
        { attempt: AssessmentAttemptPublic } | AssessmentAttemptPublic
      >(response, locale);
      const payload = envelope.data;
      const next = "attempt" in payload ? payload.attempt : payload;
      if (envelope.revision !== undefined)
        setCurrentRevision(envelope.revision);
      restoreAttempt(next);
      setResult(null);
      setPage(0);
      setCurrentQuestionIndex(0);
      setReviewing(false);
      onState("idle");
    } catch (caught) {
      // No había nada que guardar: el motivo se explica junto al botón, no como fallo de guardado.
      setError(
        caught instanceof Error ? caught.message : (locale === "en" ? "Could not start attempt." : "No se pudo iniciar."),
      );
      if (!navigator.onLine) onState("offline");
    } finally {
      setStarting(false);
    }
  }, [effectiveRevision, kind, locale, moduleId, onState, restoreAttempt, timingMode]);

  const submit = useCallback(async () => {
    if (!attempt || submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    onState("saving");
    try {
      const response = await fetch(`/api/assessments/${attempt.id}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientMutationId: crypto.randomUUID(),
          expectedRevision: effectiveRevision,
        }),
      });
      const envelope = await responseBody<
        { result: AssessmentResultView } | AssessmentResultView
      >(response, locale);
      const payload = envelope.data;
      if (envelope.revision !== undefined)
        setCurrentRevision(envelope.revision);
      setResult("result" in payload ? payload.result : payload);
      setReviewing(false);
      onState("saved");
      await onCompleted();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : (locale === "en" ? "Could not submit attempt." : "No se pudo corregir."),
      );
      onState(navigator.onLine ? "error" : "offline");
    } finally {
      submittingRef.current = false;
    }
  }, [attempt, effectiveRevision, locale, onCompleted, onState]);

  useEffect(() => {
    if (secondsLeft === null || result || !attempt) return;
    const timer = window.setTimeout(() => {
      const next = Math.max(0, secondsLeft - 1);
      setSecondsLeft(next);
      if (next === 300) setWarning(locale === "en" ? "Five minutes remaining." : "Quedan cinco minutos.");
      if (next === 60) setWarning(locale === "en" ? "One minute remaining." : "Queda un minuto.");
      if (next === 0) {
        setWarning(
          locale === "en"
            ? "Time has expired. Attempt will be submitted for scoring."
            : "El tiempo ha terminado. El intento se enviará para corrección.",
        );
        void submit();
      }
    }, secondsLeft <= 0 ? 0 : 1000);
    return () => window.clearTimeout(timer);
  }, [attempt, locale, result, secondsLeft, submit]);

  async function select(questionId: string, optionId: string) {
    if (!attempt || result) return;
    const previous = selections;
    const next = { ...previous, [questionId]: optionId };
    setSelections(next);
    onState("saving");
    setError(null);
    try {
      const response = await fetch(`/api/assessments/${attempt.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          selections: next,
          clientMutationId: crypto.randomUUID(),
          expectedRevision: effectiveRevision,
        }),
      });
      const envelope = await responseBody(response, locale);
      if (envelope.revision !== undefined)
        setCurrentRevision(envelope.revision);
      onState("saved");
    } catch (caught) {
      setSelections(previous);
      setError(
        caught instanceof Error ? caught.message : (locale === "en" ? "Answer was not saved." : "No se guardó la respuesta."),
      );
      onState(navigator.onLine ? "error" : "offline");
    }
  }

  const questions = attempt?.assessment.questions ?? [];
  const pages = Math.max(1, Math.ceil(questions.length / pageSize));
  const visible = questions.slice(page * pageSize, (page + 1) * pageSize);
  const correctionMap = useMemo(
    () =>
      new Map(result?.corrections.map((item) => [item.questionId, item]) ?? []),
    [result],
  );
  const complete =
    questions.length > 0 &&
    questions.every((question) => selections[question.id]);
  const timerText =
    secondsLeft === null
      ? text.untimedText
      : `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

  function goToQuestion(index: number) {
    if (!attempt || !questions[index]) return;
    const nextPage = Math.floor(index / pageSize);
    setCurrentQuestionIndex(index);
    setPage(nextPage);
    setReviewing(false);
    window.sessionStorage.setItem(`lakehouse-assessment:${attempt.id}:page`, String(nextPage));
    requestAnimationFrame(() => document.getElementById(`assessment-question-${questions[index].id}`)?.focus());
  }

  if (recovering) return <div className="ent-state-card" role="status"><span className="ent-spinner" aria-hidden="true" /><div><strong>{text.recoveringTitle}</strong><p>{text.recoveringBody}</p></div></div>;

  if (!attempt)
    return (
      <section
        className="ent-assessment-start"
        aria-labelledby="assessment-start-heading"
      >
        <div>
          <p className="ent-kicker">{text.startKicker}</p>
          <h2 id="assessment-start-heading">{title}</h2>
          <p>{text.startDesc}</p>
          {bestScore !== null ? (
            <span>
              <b>{text.bestScore(bestScore)}</b>
            </span>
          ) : null}
        </div>
        {requirement ? <div className="ent-assessment-requirement">
          <p>{requirement.text}</p>
          <div className="ent-progress" role="progressbar" aria-label={requirement.text} aria-valuemin={0} aria-valuemax={requirement.required} aria-valuenow={requirement.completed}><i style={{ width: `${Math.round(requirement.completed / requirement.required * 100)}%` }} /></div>
          <small>{requirement.completed}/{requirement.required} {requirement.unit}</small>
          <a className="ent-primary-action" href={requirement.href}>{requirement.action}</a>
        </div> : <div>
          <label htmlFor={`timing-${kind}-${moduleId ?? "global"}`}>
            {text.timingLabel}
          </label>
          <select
            id={`timing-${kind}-${moduleId ?? "global"}`}
            value={timingMode}
            onChange={(event) =>
              setTimingMode(event.target.value as AssessmentTimingMode)
            }
            disabled={starting}
          >
            <option value="untimed">{text.timingUntimed}</option>
            <option value="1x">{text.timing1x}</option>
            <option value="1.5x">{text.timing15x}</option>
            <option value="2x">{text.timing2x}</option>
          </select>
          <button
            type="button"
            className="ent-primary-action"
            disabled={starting}
            onClick={() => void start()}
          >
            {starting
              ? text.starting
              : text.startBtn}
          </button>
        </div>}
        {error ? (
          <p className="ent-inline-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    );

  return (
    <section className="ent-assessment" aria-labelledby="assessment-heading">
      <header>
        <div>
          <p className="ent-kicker">{text.inProgressKicker}</p>
          <h2 id="assessment-heading" tabIndex={-1}>
            {attempt.assessment.title}
          </h2>
          <p>{attempt.assessment.instructions}</p>
        </div>
        <div className="ent-assessment-timer">
          <span>{text.timerLabel}</span>
          <strong aria-label={`${text.timerLabel} ${timerText}`}>
            {timerText}
          </strong>
          <small>
            {text.answeredCount(Object.keys(selections).length, questions.length)}
          </small>
        </div>
      </header>
      <div
        className="ent-assessment-progress"
        role="progressbar"
        aria-label={locale === "en" ? "Answered questions" : "Preguntas respondidas"}
        aria-valuemin={0}
        aria-valuemax={questions.length}
        aria-valuenow={Object.keys(selections).length}
      >
        <i
          style={{
            width: `${questions.length ? (Object.keys(selections).length / questions.length) * 100 : 0}%`,
          }}
        />
      </div>
      <p className="sr-only" aria-live="assertive">
        {warning}
      </p>
      <nav className="ent-question-map" aria-label={text.questionMapLabel /* Mapa de preguntas */}>
        {questions.map((question, index) => {
          const current = index === currentQuestionIndex;
          const answered = Boolean(selections[question.id]);
          const isMarked = marked.includes(question.id);
          return <button key={question.id} type="button" className={`${answered ? "is-answered" : ""} ${isMarked ? "is-marked" : ""}`} aria-current={current ? "step" : undefined} aria-label={text.questionAria(index + 1, answered, isMarked)} onClick={() => {
            goToQuestion(index);
          }}>{index + 1}</button>;
        })}
      </nav>
      {reviewing ? <section className="ent-assessment-review" aria-labelledby="assessment-review-heading">
        <p className="ent-kicker">{text.reviewKicker /* Revisión final */}</p>
        <h3 id="assessment-review-heading">{text.reviewTitle}</h3>
        <p>{text.reviewDesc(Object.keys(selections).length, questions.length, marked.length)}</p>
        <ul>{questions.map((question, index) => <li key={question.id}><button type="button" onClick={() => {
          goToQuestion(index);
        }}><span>{index + 1}</span><b>{selections[question.id] ? text.reviewAnswered : text.reviewPending}</b>{marked.includes(question.id) ? <small>{text.reviewMarked}</small> : null}</button></li>)}</ul>
        <div className="ent-form-actions"><button type="button" className="ent-secondary-action" onClick={() => goToQuestion(currentQuestionIndex)}>{text.backToAttempt}</button><button type="button" className="ent-primary-action" disabled={!complete} onClick={() => void submit()}>{text.confirmSubmit /* Confirmar entrega */}</button></div>
      </section> : <div className="ent-question-list">
        {visible.map((question, index) => {
          const correction = correctionMap.get(question.id);
          return (
            <fieldset key={question.id}>
              <legend id={`assessment-question-${question.id}`} tabIndex={-1}>
                <span>
                  {String(page * pageSize + index + 1).padStart(2, "0")}
                </span>
                {question.prompt}
              </legend>
              {question.domain ? <small>{question.domain}</small> : null}
              <div>
                {question.options.map((option) => {
                  const selected = selections[question.id] === option.id;
                  const className = result
                    ? option.id === correction?.correctOptionId
                      ? "is-correct"
                      : selected
                        ? "is-incorrect"
                        : ""
                    : selected
                      ? "is-selected"
                      : "";
                  return (
                    <label key={option.id} className={className}>
                      <input
                        type="radio"
                        name={question.id}
                        checked={selected}
                        disabled={Boolean(result)}
                        onFocus={() => setCurrentQuestionIndex(page * pageSize + index)}
                        onChange={() => void select(question.id, option.id)}
                      />
                      <span aria-hidden="true">
                        {String.fromCharCode(
                          65 + question.options.indexOf(option),
                        )}
                      </span>
                      {option.text}
                    </label>
                  );
                })}
              </div>
              {correction ? (
                <div
                  className={`ent-correction ${correction.correct ? "is-correct" : "is-review"}`}
                >
                  <b>
                    {correction.correct ? text.correctTag : text.reviewTag}
                  </b>
                  <p>{correction.explanation}</p>
                </div>
              ) : null}
              {!result ? <button type="button" className={`ent-mark-question ${marked.includes(question.id) ? "is-active" : ""}`} aria-pressed={marked.includes(question.id)} onClick={() => {
                setMarked((current) => {
                  const next = current.includes(question.id) ? current.filter((id) => id !== question.id) : [...current, question.id];
                  window.sessionStorage.setItem(`lakehouse-assessment:${attempt.id}:marked`, JSON.stringify(next));
                  return next;
                });
              }}>{marked.includes(question.id) ? text.unmarkQuestion : text.markQuestion /* Marcar para revisar */}</button> : null}
            </fieldset>
          );
        })}
      </div>}
      <nav
        className="ent-assessment-pagination"
        aria-label={locale === "en" ? "Question pages" : "Páginas de preguntas"}
      >
        <button
          type="button"
          className="ent-secondary-action"
          disabled={page === 0}
          onClick={() => {
            goToQuestion(Math.max(0, (page - 1) * pageSize));
          }}
        >
          {text.pagePrevious}
        </button>
        <span>
          {text.pageText(page + 1, pages)}
        </span>
        {page < pages - 1 ? (
          <button
            type="button"
            className="ent-primary-action"
            onClick={() => {
              goToQuestion(Math.min(questions.length - 1, (page + 1) * pageSize));
            }}
          >
            {text.pageNext}
          </button>
        ) : (
          <button
            type="button"
            className="ent-primary-action"
            disabled={!complete || Boolean(result)}
            onClick={() => setReviewing(true)}
          >
            {text.pageReview}
          </button>
        )}
      </nav>
      {error ? (
        <p className="ent-inline-error" role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <section
          className={`ent-assessment-result ${result.passed ? "is-pass" : "is-review"}`}
          aria-live="polite"
        >
          <div>
            <span>{text.resultHeader}</span>
            <strong>{result.scorePercent}%</strong>
          </div>
          <div>
            <h2>
              {result.passed
                ? text.passTitle
                : text.reviewTitleResult}
            </h2>
            <p>
              {result.passed
                ? text.resultBodyPass(result.correctAnswers, result.totalQuestions)
                : text.resultBodyReview(result.correctAnswers, result.totalQuestions)}
            </p>
            <button
              type="button"
              className="ent-secondary-action"
              onClick={() => {
                setAttempt(null);
                setSelections({});
                setResult(null);
                setWarning("");
                setMarked([]);
                setReviewing(false);
                setPage(0);
                setCurrentQuestionIndex(0);
              }}
            >
              {text.newAttemptBtn}
            </button>
          </div>
          {result.domainBreakdown?.length ? (
            <div className="ent-domain-breakdown">
              <h3>{text.domainBreakdownTitle}</h3>
              {result.domainBreakdown.map((domain) => (
                <p key={domain.domain}>
                  <span>{domain.domain}</span>
                  <b>{domain.scorePercent}%</b>
                </p>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
