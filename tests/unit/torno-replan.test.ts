import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, DEFAULT_STAGES } from "@/services/calculations";
import { planTornoReplan, STAGES_BEFORE_TORNO } from "@/services/torno-replan";
import type { MachineView } from "@/types/domain";

/** 140 h de mano de obra con el 30% general y el costo hora por defecto. */
const SALE_PRICE_140_HOURS = (140 * DEFAULT_SETTINGS.hourlyCostPerWorkerCop) / DEFAULT_SETTINGS.laborFactor;

function machine(id: string, orderPosition: number, done: number[], reestimatedDate: string | null): MachineView {
  return {
    id,
    serialNumber: orderPosition * 100,
    clientId: "c1",
    clientName: "Cliente",
    equipmentId: null,
    equipmentCode: null,
    equipmentName: "Equipo",
    equipmentLaborFactor: null,
    colorId: null,
    colorName: null,
    city: null,
    line: null,
    salePriceCop: SALE_PRICE_140_HOURS,
    assignedTo: null,
    promisedDate: "2026-07-30",
    reestimatedDate,
    orderPosition,
    status: "in_production",
    shippedAt: null,
    productionStartedAt: null,
    firstTaskAt: null,
    completedAt: null,
    isReproceso: false,
    isWarranty: false,
    // Como quedan tras 0039: las 8 etapas, Torno incluida.
    stages: DEFAULT_STAGES.map((stage) => ({
      id: stage.id,
      name: stage.name,
      completionPercentage: stage.completionPercentage,
      completion: done.includes(stage.id) ? 100 : 0,
      lastWorkerName: null,
      lastUpdatedAt: null,
    })),
    openReprocessStages: [],
  };
}

function days(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

describe("planTornoReplan", () => {
  // Lunes 1 jun 2026, 9 operarios × 8,25 h = 74,25 h/día (viernes 51,75 h).
  const startDate = new Date(2026, 5, 1, 12);
  const queue = [
    machine("m0", 1, [1, 8, 2], "2026-06-01"), // Armar hecha → Torno hecha: su % no cambia (40 %).
    machine("m1", 2, [1], "2026-06-05"), // Solo Material: 20 % → 10 %, +14 h.
    machine("m2", 3, [], "2026-06-09"), // Detrás: se corre por las horas de m1.
    machine("m3", 4, [], null), // Sin Reestimada: toma línea base.
  ];
  const rows = planTornoReplan({ queue, settings: DEFAULT_SETTINGS, holidays: [] }, startDate);
  const byId = new Map(rows.map((row) => [row.id, row]));

  it("uses the old 7-stage weights before and the 8-stage weights after", () => {
    expect(STAGES_BEFORE_TORNO.map((stage) => stage.completionPercentage)).toEqual([20, 40, 50, 70, 80, 90, 100]);
    expect(rows.map((row) => row.id)).toEqual(["m0", "m1", "m2", "m3"]);
    // m0 no cambia: misma Actualizada, misma Reestimada.
    expect(byId.get("m0")).toMatchObject({ reestimatedBefore: "2026-06-01", reestimatedAfter: "2026-06-01" });
    expect(byId.get("m0")?.estimatedAfter).toBe(byId.get("m0")?.estimatedBefore);
    // m1 pierde 10 pp: su Actualizada no se adelanta.
    expect(byId.get("m1")!.estimatedAfter >= byId.get("m1")!.estimatedBefore).toBe(true);
  });

  it("shifts each Reestimada exactly as many days as its Actualizada moved", () => {
    let moved = 0;
    for (const row of rows.filter((item) => item.reestimatedBefore !== null)) {
      const delta = days(row.estimatedBefore, row.estimatedAfter);
      moved += Math.abs(delta);
      expect(days(row.reestimatedBefore!, row.reestimatedAfter!)).toBe(delta);
    }
    expect(moved).toBeGreaterThan(0);
  });

  it("gives a machine without Reestimada its new Actualizada as baseline", () => {
    expect(byId.get("m3")?.reestimatedAfter).toBe(byId.get("m3")?.estimatedAfter);
  });

  it("changes nothing when no machine sits at Material-only", () => {
    const flat = planTornoReplan(
      { queue: [machine("a", 1, [1, 8, 2], "2026-06-02"), machine("b", 2, [], "2026-06-04")], settings: DEFAULT_SETTINGS, holidays: [] },
      startDate,
    );
    expect(flat.every((row) => row.reestimatedAfter === row.reestimatedBefore)).toBe(true);
    expect(flat.every((row) => row.estimatedAfter === row.estimatedBefore)).toBe(true);
  });
});
