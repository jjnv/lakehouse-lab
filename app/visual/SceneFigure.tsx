"use client";

import type { ReactNode } from "react";
import type { Locale } from "../i18n/config";
import SceneStage, { type SceneDescriptor } from "./SceneStage";

/** Figura con escena 3D decorativa y su explicación textual (la información no depende del lienzo). */
export default function SceneFigure({ scene, locale, title, description, className = "" }: {
  scene: SceneDescriptor;
  locale: Locale;
  title: string;
  description: ReactNode;
  className?: string;
}) {
  return (
    <figure className={`ll-scene ${className}`}>
      <SceneStage scene={scene} locale={locale} />
      <figcaption>
        <strong>{title}</strong>
        <span>{description}</span>
      </figcaption>
    </figure>
  );
}
