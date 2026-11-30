import type { LocalizedScenario, PlaygroundLocale, ScenarioCopy } from "../domain/types";
import { PLAYGROUND_UI } from "./ui";

export function scenarioCopy(scenario: LocalizedScenario, locale: PlaygroundLocale): ScenarioCopy {
  return scenario.copy[locale];
}

/** Resuelve la clave de texto de un evento del motor. Devuelve null si falta (lo detectan las pruebas). */
export function eventText(scenario: LocalizedScenario, locale: PlaygroundLocale, textKey: string): string | null {
  const copy = scenario.copy[locale];
  const shared = PLAYGROUND_UI[locale].sharedEvents;
  if (textKey.startsWith("system.")) return shared[textKey] ?? null;
  if (textKey.startsWith("action.")) return copy.actions[textKey.slice(7)]?.label ?? null;
  if (textKey.startsWith("constraint.")) return copy.constraints[textKey.slice(11)] ?? null;
  if (textKey.startsWith("message.")) {
    const message = copy.messages[textKey.slice(8)];
    return message ? `${message.from}: ${message.text}` : null;
  }
  if (textKey.startsWith("event.")) {
    const id = textKey.slice(6);
    return copy.events[id] ?? shared[id] ?? null;
  }
  return null;
}

export function noteText(scenario: LocalizedScenario, locale: PlaygroundLocale, note: string): string | null {
  return scenario.copy[locale].notes[note] ?? PLAYGROUND_UI[locale].sharedNotes[note] ?? null;
}

/** Autor y texto de un mensaje del canal, o null si la clave no es un mensaje. */
export function messageCopy(scenario: LocalizedScenario, locale: PlaygroundLocale, textKey: string): { from: string; text: string } | null {
  if (!textKey.startsWith("message.")) return null;
  return scenario.copy[locale].messages[textKey.slice(8)] ?? null;
}
