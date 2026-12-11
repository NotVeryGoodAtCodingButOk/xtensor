/**
 * Jornada de planta: cuánto tiempo efectivo hay entre dos instantes para un
 * operario (horario por día de la semana, pausas, festivos y "Alargar
 * jornada"). Es LA función de tiempo: la usan los reportes (labor-time.ts) y
 * los cronómetros del iPad, así la pantalla y las estadísticas siempre dan lo
 * mismo para la misma sesión.
 *
 * Sin dependencias (ni date-fns): corre cada segundo en el iPad de 2016.
 * Bogotá es UTC−5 fijo (sin horario de verano desde 1993), así que la hora
 * local se calcula con un desfase constante, nunca con la zona del proceso.
 */

export const BOGOTA_UTC_OFFSET_MS = 5 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export type ShiftBreakSpec = { start: string; minutes: number };

/**
 * Ajuste de la jornada de un día ("Alargar o recortar jornada"). `workerId`
 * null = toda la planta; una fila del operario para esa fecha reemplaza la de
 * la planta, y con 0 ("No extender") ese operario cierra a la hora normal
 * aunque la planta se alargue. Solo se pasan las vigentes (no canceladas).
 *
 * - `extraMinutes` > 0 (alargar): los cronómetros siguen hasta el nuevo cierre
 *   y las horas disponibles suben.
 * - `extraMinutes` < 0 (recortar: permiso, incapacidad, no vino): solo bajan las
 *   horas disponibles del día (el 100% de Estadísticas), quitadas del final de
 *   la jornada. NO recorta los cronómetros: el tiempo trabajado siempre cuenta.
 *   `ABSENT_MINUTES` = no vino (día completo).
 */
export type ShiftExtension = { date: string; workerId: string | null; extraMinutes: number };

/** Recorte de un día completo ("No vino"): más que cualquier jornada. */
export const ABSENT_MINUTES = -1440;

/**
 * "timer": el tramo en que corren los cronómetros (solo alargar cuenta).
 * "available": las horas que el operario podía registrar (alargar y recortar).
 */
export type ShiftWindowMode = "timer" | "available";

export type ShiftCalendar = {
  start: string; // "HH:mm"
  endByWeekday: Record<number, string | null>; // 0=Dom..6=Sáb, null = no se trabaja
  breaks: ShiftBreakSpec[];
  extensions?: ShiftExtension[];
};

export type ShiftState =
  | { working: true }
  | { working: false; reason: "break"; label: string }
  | { working: false; reason: "off"; label: string };

/** Filas de shift_extensions → las que cuentan (sin las canceladas), en el mismo orden. */
export function toActiveShiftExtensions(
  rows: Array<{ workDate: string; workerId: string | null; extraMinutes: number; cancelledAt?: string | null }>,
): ShiftExtension[] {
  return rows
    .filter((row) => !row.cancelledAt && isValidExtension(row.workerId, row.extraMinutes))
    .map((row) => ({ date: row.workDate, workerId: row.workerId, extraMinutes: row.extraMinutes }));
}

/**
 * Cuántos minutos se puede alargar ese día: hasta medianoche desde el cierre
 * normal. null si ese día no hay jornada (fin de semana sin turno o festivo).
 */
export function maxExtensionMinutes(dateKey: string, shift: ShiftCalendar, holidays: Set<string>): number | null {
  const window = shiftWindowOfDay(dateKey, { ...shift, extensions: [] }, holidays, null);
  if (!window) return null;
  const midnight = bogotaLocalToMs(addDaysToDateKey(dateKey, 1), "00:00");
  return Math.floor((midnight - window.baseEnd) / 60_000) - 1;
}

/**
 * Minutos de la jornada normal de ese día (inicio a cierre, con pausas): lo
 * más que se puede recortar. null si ese día no hay jornada.
 */
export function shiftLengthMinutes(dateKey: string, shift: ShiftCalendar, holidays: Set<string>): number | null {
  const window = shiftWindowOfDay(dateKey, { ...shift, extensions: [] }, holidays, null);
  return window ? Math.round((window.baseEnd - window.start) / 60_000) : null;
}

/** "yyyy-MM-dd" del día de Bogotá que contiene `ms`. */
export function bogotaDateKey(ms: number): string {
  return new Date(ms - BOGOTA_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/** Instante (epoch ms) de la hora local de Bogotá `hhmm` en `dateKey`. */
export function bogotaLocalToMs(dateKey: string, hhmm: string): number {
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  const [hours, minutes] = hhmm.split(":").map(Number);
  return Date.UTC(year, month - 1, day, hours, minutes) + BOGOTA_UTC_OFFSET_MS;
}

export function weekdayOfDateKey(dateKey: string): number {
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Entre un día completo de recorte y un día de alargue. La planta no usa 0
 * (sería "sin ajuste"); un operario sí (0 = "No extender").
 */
function isValidExtension(workerId: string | null, extraMinutes: number): boolean {
  return (
    Number.isInteger(extraMinutes) &&
    extraMinutes >= ABSENT_MINUTES &&
    extraMinutes < 1440 &&
    (workerId !== null || extraMinutes !== 0)
  );
}

/**
 * Solo lo que necesitan los cronómetros del iPad: los recortes no los mueven,
 * así que un recorte del operario queda como 0 (cierra a la hora normal aunque
 * la planta se alargue) y uno de la planta se quita. Así un iPad con código
 * viejo (que no conoce los negativos) da lo mismo que uno nuevo.
 */
export function timerExtensions(extensions: ShiftExtension[]): ShiftExtension[] {
  return extensions
    .filter((extension) => isValidExtension(extension.workerId, extension.extraMinutes))
    .filter((extension) => extension.workerId !== null || extension.extraMinutes > 0)
    .map((extension) => (extension.extraMinutes < 0 ? { ...extension, extraMinutes: 0 } : extension));
}

/**
 * Ajuste de `workerId` en `dateKey` (negativo = recorte): el suyo si tiene
 * (aunque sea 0), si no el de la planta, si no 0. Con varias filas del mismo
 * alcance gana la última.
 */
export function extensionMinutesFor(
  extensions: ShiftExtension[] | undefined,
  dateKey: string,
  workerId: string | null,
): number {
  if (!extensions || extensions.length === 0) return 0;
  let plant = 0;
  let own: number | null = null;
  for (const extension of extensions) {
    if (extension.date !== dateKey || !isValidExtension(extension.workerId, extension.extraMinutes)) continue;
    if (extension.workerId === null) plant = extension.extraMinutes;
    else if (workerId !== null && extension.workerId === workerId) own = extension.extraMinutes;
  }
  return own ?? plant;
}

/**
 * Inicio y cierre (con el ajuste) del día; null si ese día no se trabaja (o,
 * en modo "available", si el recorte se come toda la jornada).
 */
export function shiftWindowOfDay(
  dateKey: string,
  shift: ShiftCalendar,
  holidays: Set<string>,
  workerId: string | null,
  mode: ShiftWindowMode = "timer",
): { start: number; baseEnd: number; end: number } | null {
  if (holidays.has(dateKey)) return null;
  const endTime = shift.endByWeekday[weekdayOfDateKey(dateKey)];
  if (!endTime) return null;
  const start = bogotaLocalToMs(dateKey, shift.start);
  const baseEnd = bogotaLocalToMs(dateKey, endTime);
  if (baseEnd <= start) return null;
  const adjustment = extensionMinutesFor(shift.extensions, dateKey, workerId);
  const end = baseEnd + (mode === "timer" ? Math.max(0, adjustment) : adjustment) * 60_000;
  if (end <= start) return null;
  return { start, baseEnd, end };
}

/** Tramos de trabajo del día (jornada + ajuste, sin las pausas), en epoch ms. */
export function workIntervalsOfDay(
  dateKey: string,
  shift: ShiftCalendar,
  holidays: Set<string>,
  workerId: string | null,
  mode: ShiftWindowMode = "timer",
): Array<[number, number]> {
  const window = shiftWindowOfDay(dateKey, shift, holidays, workerId, mode);
  if (!window) return [];

  const breaks: Array<[number, number]> = [];
  for (const shiftBreak of shift.breaks) {
    const breakStart = Math.max(bogotaLocalToMs(dateKey, shiftBreak.start), window.start);
    const breakEnd = Math.min(bogotaLocalToMs(dateKey, shiftBreak.start) + shiftBreak.minutes * 60_000, window.end);
    if (breakEnd > breakStart) breaks.push([breakStart, breakEnd]);
  }
  breaks.sort((a, b) => a[0] - b[0]);

  const result: Array<[number, number]> = [];
  let cursor = window.start;
  for (const [breakStart, breakEnd] of breaks) {
    if (breakStart > cursor) result.push([cursor, breakStart]);
    if (breakEnd > cursor) cursor = breakEnd;
  }
  if (cursor < window.end) result.push([cursor, window.end]);
  return result;
}

/**
 * Milisegundos efectivos de trabajo entre t0 y t1 por día de Bogotá: solo lo
 * que cae dentro de la jornada de ese operario (con su extensión), fuera de
 * pausas, fines de semana sin jornada y festivos.
 */
export function effectiveWorkedMsByDay(
  t0: number,
  t1: number,
  shift: ShiftCalendar,
  holidays: Set<string>,
  workerId: string | null,
  mode: ShiftWindowMode = "timer",
): Map<string, number> {
  const result = new Map<string, number>();
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) return result;

  const lastKey = bogotaDateKey(t1);
  // Un día antes por si una extensión larga pasa de medianoche.
  for (let dateKey = bogotaDateKey(t0 - DAY_MS); dateKey <= lastKey; dateKey = addDaysToDateKey(dateKey, 1)) {
    let ms = 0;
    for (const [start, end] of workIntervalsOfDay(dateKey, shift, holidays, workerId, mode)) {
      const overlap = Math.min(end, t1) - Math.max(start, t0);
      if (overlap > 0) ms += overlap;
    }
    if (ms > 0) result.set(dateKey, ms);
  }
  return result;
}

/**
 * Reloj corrido entre t0 y t1, por día de Bogotá. Es como cuenta una sesión de
 * «Registrar tiempo»: el operario dijo cuánto trabajó, así que no se recorta.
 */
export function wallClockMsByDay(t0: number, t1: number): Map<string, number> {
  const result = new Map<string, number>();
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) return result;
  let cursor = t0;
  while (cursor < t1) {
    const nextMidnight = bogotaLocalToMs(addDaysToDateKey(bogotaDateKey(cursor), 1), "00:00");
    const end = Math.min(nextMidnight, t1);
    const dateKey = bogotaDateKey(cursor);
    result.set(dateKey, (result.get(dateKey) ?? 0) + (end - cursor));
    cursor = end;
  }
  return result;
}

/**
 * Tiempo que cuenta de una sesión entre t0 y t1, por día de Bogotá: completo
 * si es de «Registrar tiempo» (`isManual`), si no recortado a la jornada.
 */
export function sessionWorkedMsByDay(
  t0: number,
  t1: number,
  shift: ShiftCalendar,
  holidays: Set<string>,
  workerId: string | null,
  isManual = false,
): Map<string, number> {
  return isManual ? wallClockMsByDay(t0, t1) : effectiveWorkedMsByDay(t0, t1, shift, holidays, workerId);
}

/** Total de effectiveWorkedMsByDay. */
export function effectiveWorkedMs(
  t0: number,
  t1: number,
  shift: ShiftCalendar,
  holidays: Set<string>,
  workerId: string | null,
): number {
  let total = 0;
  for (const ms of effectiveWorkedMsByDay(t0, t1, shift, holidays, workerId).values()) total += ms;
  return total;
}

/** Si en el instante `t` el cronómetro corre, o por qué está quieto (para mostrarlo en el iPad). */
export function shiftStateAt(
  t: number,
  shift: ShiftCalendar,
  holidays: Set<string>,
  workerId: string | null,
): ShiftState {
  const dateKey = bogotaDateKey(t);
  for (const key of [addDaysToDateKey(dateKey, -1), dateKey]) {
    for (const [start, end] of workIntervalsOfDay(key, shift, holidays, workerId)) {
      if (t >= start && t < end) return { working: true };
    }
  }

  const window = shiftWindowOfDay(dateKey, shift, holidays, workerId);
  if (window && t >= window.start && t < window.end) {
    for (const shiftBreak of shift.breaks) {
      const breakStart = bogotaLocalToMs(dateKey, shiftBreak.start);
      if (t >= breakStart && t < breakStart + shiftBreak.minutes * 60_000) {
        return { working: false, reason: "break", label: shiftBreak.minutes >= 30 ? "En pausa (almuerzo)" : "En pausa (descanso)" };
      }
    }
  }
  return { working: false, reason: "off", label: "Fuera de turno" };
}
