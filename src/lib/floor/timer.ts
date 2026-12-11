/**
 * Cronómetros de la planta: tiempo efectivo de una actividad con la misma
 * función que usan los reportes (src/lib/shift-time.ts), así el iPad muestra
 * exactamente los minutos que después salen en las estadísticas. Se congela
 * en las pausas y fuera de turno y sigue solo en el siguiente tramo de jornada.
 *
 * Las horas del estado están en el reloj del iPad; la jornada es hora real de
 * Bogotá, por eso se suma `clockOffsetMs` (hora del servidor − hora del iPad).
 */
import { effectiveWorkedMs, shiftStateAt, type ShiftCalendar } from "@/lib/shift-time";
import type { FloorActivity, FloorCalendar } from "@/lib/floor/types";

export type FloorTimeCalendar = {
  shift: ShiftCalendar;
  holidays: Set<string>;
  clockOffsetMs: number;
};

export function toTimeCalendar(calendar: FloorCalendar | undefined, clockOffsetMs: number): FloorTimeCalendar | null {
  if (!calendar || !calendar.shift) return null;
  return { shift: calendar.shift, holidays: new Set(calendar.holidays ?? []), clockOffsetMs };
}

/** Tiempo que cuenta entre dos horas del iPad; sin calendario (snapshot v1), reloj corrido. */
export function segmentWorkedMs(
  startedAt: number,
  endedAt: number,
  workerId: string,
  calendar: FloorTimeCalendar | null,
): number {
  if (!(endedAt > startedAt)) return 0;
  if (!calendar) return endedAt - startedAt;
  const offset = calendar.clockOffsetMs;
  return effectiveWorkedMs(startedAt + offset, endedAt + offset, calendar.shift, calendar.holidays, workerId);
}

/** Tiempo de los tramos ya cerrados de la actividad. */
export function closedWorkedMs(activity: FloorActivity, calendar: FloorTimeCalendar | null): number {
  let total = 0;
  for (const segment of activity.segments) {
    if (segment.endedAt !== null) {
      total += segmentWorkedMs(segment.startedAt, segment.endedAt, activity.workerId, calendar);
    }
  }
  return total;
}

export type LiveTimer = {
  elapsedMs: number;
  /** null = corre; si no, por qué está quieto ("En pausa (almuerzo)", "Fuera de turno"). */
  frozenLabel: string | null;
};

export type LiveTimerSource = {
  workerId: string;
  /** Tramos anteriores ya cerrados, en tiempo efectivo. */
  accumulatedMs: number;
  /** Inicio del tramo abierto (reloj del iPad). */
  startedAtMs: number;
  calendar: FloorTimeCalendar | null;
};

/** Lo que muestra un cronómetro corriendo en `nowMs` (reloj del iPad). */
export function liveTimerAt(timer: LiveTimerSource, nowMs: number): LiveTimer {
  const accumulated = Number.isFinite(timer.accumulatedMs) ? Math.max(0, timer.accumulatedMs) : 0;
  const elapsedMs = accumulated + segmentWorkedMs(timer.startedAtMs, nowMs, timer.workerId, timer.calendar);
  if (!timer.calendar) return { elapsedMs, frozenLabel: null };

  const { shift, holidays, clockOffsetMs } = timer.calendar;
  const state = shiftStateAt(nowMs + clockOffsetMs, shift, holidays, timer.workerId);
  return { elapsedMs, frozenLabel: state.working ? null : state.label };
}
