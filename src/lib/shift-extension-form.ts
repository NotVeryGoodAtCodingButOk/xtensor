/**
 * Ayudas puras de la tarjeta "Alargar jornada de hoy" (/admin/operarios):
 * leer los minutos del formulario y escribir "+1 h 30" / "hasta 17:30".
 */

/** Botones rápidos, en minutos. */
export const EXTENSION_PRESETS = [30, 60, 90, 120, 180] as const;

/** Valor del botón "No extender" (solo por operario). */
export const NO_EXTENSION_VALUE = "none";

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
