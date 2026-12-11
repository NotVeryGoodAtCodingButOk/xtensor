/**
 * Geometría de las barras de tiempo cuando cada fila tiene su propia
 * referencia ("100%"): el presupuesto de horas de la máquina, o las horas de
 * turno de un operario. Función pura, sin React.
 */

export type BarLayoutSegment = { key: string; hours: number };

export type BarPiece = {
  key: string;
  hours: number;
  /** Ancho como % de la barra completa. */
  widthPct: number;
  /** Tramo que pasa de la referencia: se pinta de rojo. */
  overflow: boolean;
};

export type BarLayout =
  | { kind: "no-reference" }
  | {
      kind: "reference";
      /** Horas llevadas respecto a la referencia, en % redondeado (130 = 130%). */
      percent: number;
      over: boolean;
      /** Pasado de la referencia sin "Ver exceso": barra llena y toda roja. */
      solidRed: boolean;
      pieces: BarPiece[];
      /** Posición de la rayita de la referencia (% de la barra); null = el borde derecho. */
      referenceLinePct: number | null;
    };

const EPSILON = 1e-9;

export function computeBarLayout(input: {
  segments: BarLayoutSegment[];
  totalHours: number;
  /** Horas que valen 100%; null/0 = sin referencia. */
  referenceHours: number | null | undefined;
  showExcess: boolean;
}): BarLayout {
  const { segments, totalHours, referenceHours, showExcess } = input;
  if (!referenceHours || referenceHours <= 0) return { kind: "no-reference" };

  const over = totalHours > referenceHours + EPSILON;
  const percent = Math.round((totalHours / referenceHours) * 100);

  if (over && !showExcess) {
    return {
      kind: "reference",
      percent,
      over,
      solidRed: true,
      pieces: [{ key: "overflow", hours: totalHours, widthPct: 100, overflow: true }],
      referenceLinePct: null,
    };
  }

  // Con "Ver exceso" la barra mide el total y la rayita se corre a la izquierda; si no, mide la referencia.
  const denominator = over ? totalHours : referenceHours;
  const pieces: BarPiece[] = [];
  let used = 0;
  for (const segment of segments) {
    const hours = Math.min(segment.hours, referenceHours - used);
    if (hours <= 0) continue;
    pieces.push({ key: segment.key, hours, widthPct: (hours / denominator) * 100, overflow: false });
    used += hours;
  }
  if (over) {
    const extra = totalHours - referenceHours;
    pieces.push({ key: "overflow", hours: extra, widthPct: (extra / denominator) * 100, overflow: true });
  }

  return {
    kind: "reference",
    percent,
    over,
    solidRed: false,
    pieces,
    referenceLinePct: over ? (referenceHours / denominator) * 100 : null,
  };
}
