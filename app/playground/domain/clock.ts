/**
 * Reloj simulado del incidente: hora de la alerta + minutos simulados.
 * Puro; solo presenta el tiempo del motor de forma realista (HH:MM).
 */
const CLOCK_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/u;

export function isClock(value: string) {
  return CLOCK_PATTERN.test(value);
}

export function clockAt(startsAt: string, elapsedMinutes: number): string {
  const match = CLOCK_PATTERN.exec(startsAt);
  if (!match) return startsAt;
  const total = (Number(match[1]) * 60 + Number(match[2]) + Math.max(0, Math.floor(elapsedMinutes))) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
