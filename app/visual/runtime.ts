/** Contrato común de las escenas WebGL. Sin three.js: se puede importar en cualquier parte. */
export type Theme = "light" | "dark";

export type ScenePalette = {
  theme: Theme;
  background: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  bronze: string;
  silver: string;
  gold: string;
  info: string;
  success: string;
  danger: string;
  secondary: string;
  paper: string;
  shallow: string;
  deep: string;
  contour: string;
  ink: string;
};

export type SceneOptions = { reducedMotion: boolean; palette: ScenePalette; labels?: HTMLElement | null };

export type SceneController = {
  /** Anima de forma continua. */
  start(): void;
  /** Detiene la animación dejando el último fotograma. */
  stop(): void;
  /** Dibuja un único fotograma (movimiento reducido o pausa). */
  renderOnce(): void;
  resize(width: number, height: number): void;
  setPalette(palette: ScenePalette): void;
  /** Resalta un elemento de la escena por id; `null` quita el resalte. */
  highlight?(id: string | null): void;
  dispose(): void;
};

export type SceneFactory = (canvas: HTMLCanvasElement, options: SceneOptions) => SceneController;

const PALETTE_TOKENS: Record<Exclude<keyof ScenePalette, "theme">, string> = {
  background: "--ll-bg",
  text: "--ll-text",
  muted: "--ll-muted",
  border: "--ll-border-strong",
  accent: "--ll-accent-strong",
  bronze: "--ll-bronze",
  silver: "--ll-silver",
  gold: "--ll-gold",
  info: "--ll-info",
  success: "--ll-success",
  danger: "--ll-danger",
  secondary: "--ll-secondary",
  paper: "--ll-paper",
  shallow: "--ll-shallow",
  deep: "--ll-deep",
  contour: "--ll-contour",
  ink: "--ll-ink",
};

/** Lee la paleta de los tokens CSS para que la escena siga al tema activo. */
export function readScenePalette(element: Element, theme: Theme): ScenePalette {
  const styles = getComputedStyle(element);
  const palette = { theme } as ScenePalette;
  for (const [key, token] of Object.entries(PALETTE_TOKENS) as [Exclude<keyof ScenePalette, "theme">, string][]) {
    palette[key] = styles.getPropertyValue(token).trim() || "#888888";
  }
  return palette;
}

export function supportsWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2"));
  } catch {
    return false;
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}
