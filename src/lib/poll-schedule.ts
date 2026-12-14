/**
 * Ritmo de los sondeos de la planta (cartelera y snapshot del iPad). Cada
 * sondeo cuesta egress de Supabase, así que van cada 90 s y se detienen de
 * noche. Lo que dispara el operario (volver a la pantalla, volver la red,
 * terminar un envío) sigue refrescando a cualquier hora.
 */
export const FACTORY_POLL_MS = 90_000;

/** Hora de Bogotá (UTC-5, sin horario de verano) en la que paran y retoman. */
const QUIET_FROM_HOUR = 20;
const QUIET_UNTIL_HOUR = 5;

/** true entre las 20:00 y las 05:00 de Bogotá: no hay turno y nadie mira. */
export function isQuietHours(now: Date = new Date()): boolean {
  const bogotaHour = (now.getUTCHours() + 24 - 5) % 24;
  return bogotaHour >= QUIET_FROM_HOUR || bogotaHour < QUIET_UNTIL_HOUR;
}
