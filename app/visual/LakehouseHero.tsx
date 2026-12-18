"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "../i18n/config";
import SceneStage from "./SceneStage";

/** Escena de portada: las capas reaccionan al pasar por la lista `.public-home-layers`. */
export default function LakehouseHero({ locale }: { locale: Locale }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState<string | null>(null);

  useEffect(() => {
    const figure = anchorRef.current?.closest("figure");
    if (!figure) return;
    const toneOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("li[data-tone]")?.dataset.tone ?? null : null);
    const over = (event: Event) => setHighlight(toneOf(event.target));
    const leave = () => setHighlight(null);
    figure.addEventListener("pointerover", over);
    figure.addEventListener("focusin", over);
    figure.addEventListener("pointerleave", leave);
    figure.addEventListener("focusout", leave);
    return () => {
      figure.removeEventListener("pointerover", over);
      figure.removeEventListener("focusin", over);
      figure.removeEventListener("pointerleave", leave);
      figure.removeEventListener("focusout", leave);
    };
  }, []);

  return <div ref={anchorRef} className="ll-hero-scene"><SceneStage scene={{ kind: "lakehouse" }} locale={locale} highlight={highlight} /></div>;
}
