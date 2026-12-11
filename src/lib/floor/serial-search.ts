/**
 * Búsqueda por serial en las listas de máquinas de la planta: solo dígitos,
 * coincide si el serial los contiene (también al inicio). Sin texto, todo pasa.
 */

/** Deja solo los dígitos de lo que escribió el operario. */
export function serialQueryDigits(query: string): string {
  return query.replace(/\D/g, "");
}

export function matchesSerial(serial: number, query: string): boolean {
  const digits = serialQueryDigits(query);
  return digits === "" || String(serial).includes(digits);
}

/** Filtra conservando el orden de la lista (el de la cola). */
export function filterBySerial<T>(items: T[], query: string, serialOf: (item: T) => number): T[] {
  if (serialQueryDigits(query) === "") return items;
  return items.filter((item) => matchesSerial(serialOf(item), query));
}
