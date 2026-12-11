import { describe, expect, it } from "vitest";
import { computeBarLayout } from "@/lib/time-bar-layout";

const segments = [
  { key: "a", hours: 2 },
  { key: "b", hours: 3 },
];

function reference(layout: ReturnType<typeof computeBarLayout>) {
  if (layout.kind !== "reference") throw new Error("se esperaba referencia");
  return layout;
}

describe("computeBarLayout", () => {
  it("normal: las etapas llenan la parte usada del presupuesto", () => {
    const layout = reference(computeBarLayout({ segments, totalHours: 5, referenceHours: 10, showExcess: false }));
    expect(layout.percent).toBe(50);
    expect(layout.over).toBe(false);
    expect(layout.pieces.map((p) => p.widthPct)).toEqual([20, 30]);
    expect(layout.referenceLinePct).toBeNull();
  });

  it("exactamente 100%: barra llena, no es exceso", () => {
    const layout = reference(computeBarLayout({ segments, totalHours: 5, referenceHours: 5, showExcess: true }));
    expect(layout.percent).toBe(100);
    expect(layout.over).toBe(false);
    expect(layout.solidRed).toBe(false);
    expect(layout.pieces.reduce((sum, p) => sum + p.widthPct, 0)).toBeCloseTo(100);
    expect(layout.referenceLinePct).toBeNull();
  });

  it("pasado del presupuesto sin Ver exceso: barra llena y roja con el %", () => {
    const layout = reference(computeBarLayout({ segments, totalHours: 13, referenceHours: 10, showExcess: false }));
    expect(layout.percent).toBe(130);
    expect(layout.over).toBe(true);
    expect(layout.solidRed).toBe(true);
    expect(layout.pieces).toEqual([{ key: "overflow", hours: 13, widthPct: 100, overflow: true }]);
  });

  it("pasado del presupuesto con Ver exceso: la rayita se corre y el exceso va rojo, a escala", () => {
    const layout = reference(
      computeBarLayout({
        segments: [
          { key: "a", hours: 8 },
          { key: "b", hours: 5 },
        ],
        totalHours: 13,
        referenceHours: 10,
        showExcess: true,
      }),
    );
    expect(layout.solidRed).toBe(false);
    expect(layout.referenceLinePct).toBeCloseTo((10 / 13) * 100);
    const [a, b, overflow] = layout.pieces;
    expect(a.widthPct).toBeCloseTo((8 / 13) * 100);
    expect(b.hours).toBe(2); // la etapa se corta en la rayita
    expect(overflow).toMatchObject({ overflow: true, hours: 3 });
    expect(layout.pieces.reduce((sum, p) => sum + p.widthPct, 0)).toBeCloseTo(100);
  });

  it("sin presupuesto: no hay barra", () => {
    expect(computeBarLayout({ segments, totalHours: 5, referenceHours: 0, showExcess: false }).kind).toBe("no-reference");
    expect(computeBarLayout({ segments, totalHours: 5, referenceHours: null, showExcess: true }).kind).toBe("no-reference");
  });
});
