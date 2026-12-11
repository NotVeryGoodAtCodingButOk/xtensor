/**
 * Ayudas puras de la tarjeta "Alargar o recortar jornada" (/admin/operarios):
 * leer los minutos del formulario y escribir "+1 h 30" / "hasta 17:30".
 */

import { ABSENT_MINUTES } from "@/lib/shift-time";

/** Botones rápidos para alargar, en minutos. */
export const EXTENSION_PRESETS = [30, 60, 90, 120, 180] as const;

/** Botones rápidos para recortar, en minutos. */
export const SHORTEN_PRESETS = [60, 120, 240] as const;

/** Valor del botón "No extender" (solo por operario). */
export const NO_EXTENSION_VALUE = "none";

/** Valor del botón "No vino" / "Día completo" (recorta toda la jornada). */
export const ABSENT_VALUE = "absent";

/**
 * Recorte pedido, como número negativo: un botón rápido, el campo libre
 * (h:min) o "No vino" (ABSENT_MINUTES). Recortar toda la jornada o más también
 * es "No vino". null si no es válido.
 */
export function parseShortenMinutes(
  input: { minutes?: string | null; hours?: string | null; mins?: string | null },
  shiftMinutes: number,
): number | null {
  if (input.minutes === ABSENT_VALUE) return ABSENT_MINUTES;
  const minutes = parseExtensionMinutes({ ...input }, 24 * 60 - 1);
  if (minutes === null) return null;
  return minutes >= shiftMinutes ? ABSENT_MINUTES : -minutes;
}

/** Un recorte que se come toda la jornada de ese día ("No vino"). */
export function isFullDayShorten(minutes: number, shiftMinutes: number): boolean {
  return minutes < 0 && -minutes >= shiftMinutes;
}

/**
 * Minutos pedidos: un botón rápido (`minutes` = "60"), el campo libre
 * (`minutes` = "custom" con `hours` y `mins`) o, con `allowZero` (un operario),
 * "No extender" → 0. null si no es un número entero válido o pasa de `max`.
 */
export function parseExtensionMinutes(
  input: { minutes?: string | null; hours?: string | null; mins?: string | null },
  max: number,
  options: { allowZero?: boolean } = {},
): number | null {
  if (input.minutes === NO_EXTENSION_VALUE) return options.allowZero ? 0 : null;

  let total: number;
  if (input.minutes === "custom") {
    const hours = input.hours?.trim() ? Number(input.hours) : 0;
    const mins = input.mins?.trim() ? Number(input.mins) : 0;
    if (!Number.isInteger(hours) || !Number.isInteger(mins) || hours < 0 || mins < 0 || mins > 59) return null;
    total = hours * 60 + mins;
  } else {
    total = Number(input.minutes);
  }
  if (!Number.isInteger(total) || total <= 0 || total > max) return null;
  return total;
}

/** 30 → "30 min", 60 → "1 h", 90 → "1 h 30". */
export function formatExtraMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`;
}

/** "16:30" + 60 → "17:30". */
export function clockAfter(hhmm: string, extraMinutes: number): string {
  const [hours, minutes] = hhmm.split(":").map(Number);
  const total = hours * 60 + minutes + extraMinutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Hasta cuántos días atrás / adelante se puede ajustar una jornada. */
export const ADJUST_DAYS_BACK = 120;
export const ADJUST_DAYS_AHEAD = 60;

/**
 * La fecha a ajustar ("yyyy-MM-dd"), si es real y está dentro de la ventana
 * alrededor de `today`; vacía = hoy. null si no vale.
 */
export function resolveAdjustDate(raw: string | null | undefined, today: string): string | null {
  const value = raw?.trim() ?? "";
  if (value === "") return today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  const days = Math.round((date.getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
  return days >= -ADJUST_DAYS_BACK && days <= ADJUST_DAYS_AHEAD ? value : null;
}
