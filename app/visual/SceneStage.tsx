"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Locale } from "../i18n/config";
import { resolvedTheme, subscribeTheme } from "../theme-client";
import { LESSON_GRAPHS, PLATFORM_GRAPH, type PlatformNode, type SceneGraph, type ScenePreset } from "./graphs";
import { readScenePalette, supportsWebGL, type SceneController, type SceneFactory } from "./runtime";
import "./scene.css";

export type SceneDescriptor =
  | { kind: "chart" }
  | { kind: "lesson"; preset: ScenePreset }
  | { kind: "platform"; hot: PlatformNode };

type StageState = "idle" | "loading" | "ready" | "unsupported";

const TOGGLE_LABEL: Record<Locale, string> = { es: "Pausar animación", en: "Pause animation" };

async function loadFactory(scene: SceneDescriptor, locale: Locale): Promise<SceneFactory> {
  if (scene.kind === "chart") return (await import("./scenes/chart")).createChartScene;
  const { createGraphScene } = await import("./scenes/graph");
  return scene.kind === "lesson"
    ? createGraphScene(LESSON_GRAPHS[scene.preset], { locale })
    : createGraphScene(PLATFORM_GRAPH, { locale, hot: scene.hot });
}

export function graphFor(scene: SceneDescriptor): { graph: SceneGraph; hot: string | null } | null {
  if (scene.kind === "lesson") return { graph: LESSON_GRAPHS[scene.preset], hot: null };
  if (scene.kind === "platform") return { graph: PLATFORM_GRAPH, hot: scene.hot };
  return null;
}

const subscribeReducedMotion = (callback: () => void) => {
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  media?.addEventListener?.("change", callback);
  return () => media?.removeEventListener?.("change", callback);
};
const readReducedMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** Radio del símbolo de nodo respecto a su `size` (igual que en la escena WebGL). */
const MARK_RADIUS = 0.62;

/** Diagrama 2D equivalente, para navegadores sin WebGL. */
export function GraphDiagram({ graph, hot, locale }: { graph: SceneGraph; hot: string | null; locale: Locale }) {
  const xs = graph.nodes.map((node) => node.x);
  const ys = graph.nodes.map((node) => node.y);
  const minX = Math.min(...xs) - 1.2;
  const maxX = Math.max(...xs) + 1.2;
  const minY = Math.min(...ys) - 1;
  const maxY = Math.max(...ys) + 1;
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  return (
    <svg className="ll-scene-diagram" viewBox={`${minX} ${-maxY} ${maxX - minX} ${maxY - minY}`} aria-hidden="true" focusable="false">
      {graph.edges.map(([from, to]) => {
        const a = byId.get(from)!;
        const b = byId.get(to)!;
        return <line key={`${from}-${to}`} x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} />;
      })}
      {graph.nodes.map((node) => (
        <g key={node.id} className={`is-${node.id === hot ? "hot" : node.tone}`}>
          <circle cx={node.x} cy={-node.y} r={node.size * MARK_RADIUS} />
          <circle className="is-pip" cx={node.x} cy={-node.y} r={node.size * MARK_RADIUS * 0.3} />
          <text x={node.x} y={-node.y + node.size * MARK_RADIUS + 0.36} textAnchor="middle">{node.label[locale]}</text>
        </g>
      ))}
    </svg>
  );
}

export default function SceneStage({ scene, locale, highlight = null, className = "" }: {
  scene: SceneDescriptor;
  locale: Locale;
  highlight?: string | null;
  className?: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const visibleRef = useRef(false);
  const pausedRef = useRef(false);
  const [state, setState] = useState<StageState>("idle");
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => false);
  const [userPaused, setUserPaused] = useState<boolean | null>(null);
  const paused = userPaused ?? reducedMotion;
  const sceneKey = JSON.stringify(scene);
  const diagram = graphFor(scene);

  useEffect(() => {
    pausedRef.current = paused;
    const controller = controllerRef.current;
    if (!controller || !visibleRef.current) return;
    if (paused) {
      controller.stop();
      controller.renderOnce();
    } else {
      controller.start();
    }
  }, [paused]);

  useEffect(() => {
    controllerRef.current?.highlight?.(highlight);
  }, [highlight]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    if (!stage || !canvas) return;
    const descriptor = JSON.parse(sceneKey) as SceneDescriptor;
    let disposed = false;
    let started = false;

    const play = () => {
      const controller = controllerRef.current;
      if (!controller) return;
      if (!visibleRef.current) controller.stop();
      else if (pausedRef.current) {
        controller.stop();
        controller.renderOnce();
      } else controller.start();
    };

    const boot = async () => {
      started = true;
      if (!supportsWebGL()) {
        setState("unsupported");
        return;
      }
      setState("loading");
      try {
        const factory = await loadFactory(descriptor, locale);
        if (disposed) return;
        const controller = factory(canvas, {
          reducedMotion: pausedRef.current,
          palette: readScenePalette(document.documentElement, resolvedTheme()),
          labels,
        });
        controllerRef.current = controller;
        const box = stage.getBoundingClientRect();
        controller.resize(Math.max(1, Math.round(box.width)), Math.max(1, Math.round(box.height)));
        setState("ready");
        play();
      } catch {
        if (!disposed) setState("unsupported");
      }
    };

    const visibility = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
      if (entry.isIntersecting && !started) void boot();
      else play();
    }, { rootMargin: "160px" });
    visibility.observe(stage);

    const sizing = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      controllerRef.current?.resize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    });
    sizing.observe(stage);

    const unsubscribeTheme = subscribeTheme(() => {
      controllerRef.current?.setPalette(readScenePalette(document.documentElement, resolvedTheme()));
    });

    return () => {
      disposed = true;
      visibility.disconnect();
      sizing.disconnect();
      unsubscribeTheme();
      controllerRef.current?.dispose();
      controllerRef.current = null;
      if (labels) labels.textContent = "";
    };
  }, [sceneKey, locale]);

  return (
    <div ref={stageRef} className={`ll-scene-stage ${className}`} data-scene-state={state}>
      {state === "unsupported"
        ? diagram ? <GraphDiagram graph={diagram.graph} hot={diagram.hot} locale={locale} /> : null
        : <canvas ref={canvasRef} aria-hidden="true" />}
      {diagram && state !== "unsupported" ? <div ref={labelsRef} className="ll-scene-labels" aria-hidden="true" /> : null}
      {state === "ready" ? (
        <button type="button" className="ll-scene-toggle" aria-pressed={paused} aria-label={TOGGLE_LABEL[locale]} title={TOGGLE_LABEL[locale]} onClick={() => setUserPaused(!paused)}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            {paused ? <path d="M8 5v14l11-7z" fill="currentColor" /> : <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" />}
          </svg>
        </button>
      ) : null}
    </div>
  );
}
