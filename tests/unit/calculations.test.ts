import { describe, expect, it } from "vitest";
import fixture from "../fixtures/excel-plan-prod-mayo-2026.json";
import {
  budgetStatus,
  calculateProgressPct,
  calculateQueue,
  DEFAULT_STAGES,
  estimateTotalHours,
  isBehindReestimate,
  resolveLaborFactor,
  type ProductionSettings,
  type StageDefinition,
} from "@/services/calculations";

const settings = fixture.settings as ProductionSettings;

/**
 * Las 7 etapas del Excel de mayo 2026 (antes de Torno, migración 0039), con sus
 * pesos de entonces. El fixture trae stageIds 1–7 con estos umbrales.
 */
const EXCEL_STAGES: StageDefinition[] = [
  { id: 1, name: "Material", completionPercentage: 20, displayOrder: 1 },
  { id: 2, name: "Armar", completionPercentage: 40, displayOrder: 2 },
  { id: 3, name: "Resoldar", completionPercentage: 50, displayOrder: 3 },
  { id: 4, name: "Pulir", completionPercentage: 70, displayOrder: 4 },
  { id: 5, name: "Pintar", completionPercentage: 80, displayOrder: 5 },
  { id: 6, name: "Ensamblar", completionPercentage: 90, displayOrder: 6 },
  { id: 7, name: "Empacar", completionPercentage: 100, displayOrder: 7 },
];

describe("production calculations", () => {
  it("matches workbook total hours for representative rows", () => {
    for (const row of fixture.rows.slice(0, 20)) {
      expect(estimateTotalHours(row.salePriceCop, settings)).toBeCloseTo(row.excelTotalHours, 6);
    }
  });

  it("derives workbook progress from stage threshold cells", () => {
    for (const row of fixture.rows) {
      expect(calculateProgressPct(row.stages, EXCEL_STAGES)).toBeCloseTo(row.excelProgressPct, 6);
    }
  });

  it("matches workbook remaining and accumulated hours within MVP tolerance", () => {
    const calculated = calculateQueue(
      fixture.rows.map((row) => ({
        id: String(row.row),
        salePriceCop: row.salePriceCop,
        orderPosition: row.row,
        promisedDate: "2026-05-01",
        stages: row.stages,
      })),
      settings,
      EXCEL_STAGES,
    );

    for (const row of fixture.rows) {
      const result = calculated.find((item) => item.machineId === String(row.row));
      expect(result).toBeDefined();
      expect(result?.remainingHours ?? 0).toBeCloseTo(row.excelRemainingHours, 6);
      expect(result?.remainingHumanDays ?? 0).toBeCloseTo(row.excelRemainingHumanDays, 6);
      expect(result?.accumulatedHours ?? 0).toBeCloseTo(row.excelAccumulatedHours, 6);
    }
  });
});

describe("8 production stages (Torno after Material)", () => {
  const done = (...stageIds: number[]) =>
    DEFAULT_STAGES.map((stage) => ({ stageId: stage.id, completion: stageIds.includes(stage.id) ? 100 : 0 }));

  it("lists the stages in process order with Torno (id 8) second", () => {
    expect([...DEFAULT_STAGES].sort((a, b) => a.displayOrder - b.displayOrder).map((stage) => stage.name)).toEqual([
      "Material",
      "Torno",
      "Armar",
      "Resoldar",
      "Pulir",
      "Pintar",
      "Ensamblar",
      "Empacar",
    ]);
    expect(DEFAULT_STAGES.find((stage) => stage.name === "Torno")).toMatchObject({ id: 8, completionPercentage: 20 });
    expect(DEFAULT_STAGES.map((stage) => stage.completionPercentage)).toEqual([10, 20, 40, 50, 70, 80, 90, 100]);
  });

  it("weights progress with the new cumulative thresholds", () => {
    expect(calculateProgressPct(done())).toBeCloseTo(0, 9);
    expect(calculateProgressPct(done(1))).toBeCloseTo(0.1, 9);
    expect(calculateProgressPct(done(1, 8))).toBeCloseTo(0.2, 9);
    expect(calculateProgressPct(done(1, 8, 2))).toBeCloseTo(0.4, 9);
    expect(calculateProgressPct(done(1, 8, 2, 3))).toBeCloseTo(0.5, 9);
    expect(calculateProgressPct(done(1, 8, 2, 3, 4))).toBeCloseTo(0.7, 9);
    expect(calculateProgressPct(done(1, 8, 2, 3, 4, 5))).toBeCloseTo(0.8, 9);
    expect(calculateProgressPct(done(1, 8, 2, 3, 4, 5, 6))).toBeCloseTo(0.9, 9);
    expect(calculateProgressPct(done(1, 8, 2, 3, 4, 5, 6, 7))).toBeCloseTo(1, 9);
    // Torno sola vale su tramo (20 − 10), aunque su id sea el más alto.
    expect(calculateProgressPct(done(8))).toBeCloseTo(0.1, 9);
  });

  it("orders by displayOrder, not by id, even if the stages come shuffled", () => {
    const shuffled = [...DEFAULT_STAGES].sort((a, b) => b.id - a.id);
    expect(calculateProgressPct(done(1, 8), shuffled)).toBeCloseTo(0.2, 9);
    expect(calculateProgressPct(done(1, 2), shuffled)).toBeCloseTo(0.3, 9);
  });
});

describe("isBehindReestimate", () => {
  it("flags late only when the live estimate slips past the reestimated baseline", () => {
    expect(isBehindReestimate({ estimatedDate: "2026-05-10", reestimatedDate: "2026-05-05" })).toBe(true);
    expect(isBehindReestimate({ estimatedDate: "2026-05-05", reestimatedDate: "2026-05-10" })).toBe(false);
    expect(isBehindReestimate({ estimatedDate: "2026-05-05", reestimatedDate: "2026-05-05" })).toBe(false);
  });

  it("never flags late when there is no reestimated baseline yet", () => {
    expect(isBehindReestimate({ estimatedDate: "2026-05-10", reestimatedDate: null })).toBe(false);
  });
});

describe("labor factor per equipment", () => {
  it("uses the equipment labor factor when present and the general one otherwise", () => {
    const general = estimateTotalHours(10_000_000, settings);
    expect(estimateTotalHours(10_000_000, settings, null)).toBeCloseTo(general, 9);
    expect(estimateTotalHours(10_000_000, settings, undefined)).toBeCloseTo(general, 9);
    expect(estimateTotalHours(10_000_000, settings, 0.5)).toBeCloseTo((10_000_000 * 0.5) / settings.hourlyCostPerWorkerCop, 9);
  });

  it("ignores invalid equipment factors and reports the source", () => {
    expect(resolveLaborFactor(0.2, settings)).toEqual({ laborFactor: 0.2, source: "catalogo" });
    expect(resolveLaborFactor(null, settings)).toEqual({ laborFactor: settings.laborFactor, source: "general" });
    expect(resolveLaborFactor(0, settings).source).toBe("general");
    expect(resolveLaborFactor(1.5, settings).source).toBe("general");
    expect(resolveLaborFactor(Number.NaN, settings).source).toBe("general");
  });

  it("feeds the per-machine factor into the queue", () => {
    const [cheap, expensive] = calculateQueue(
      [
        { id: "a", salePriceCop: 1_000_000, orderPosition: 1, promisedDate: "2026-05-01", stages: [], laborFactor: 0.2 },
        { id: "b", salePriceCop: 1_000_000, orderPosition: 2, promisedDate: "2026-05-01", stages: [], laborFactor: 0.4 },
      ],
      settings,
    );
    expect(expensive.totalHours).toBeCloseTo(cheap.totalHours * 2, 9);
    expect(expensive.accumulatedHours).toBeCloseTo(cheap.totalHours * 3, 9);
  });
});

describe("budgetStatus", () => {
  it("is excedida once spent hours pass the budget, finished or not", () => {
    expect(budgetStatus({ budgetHours: 10, spentHours: 10.5, progressPct: 0.5, isFinished: false })).toBe("excedida");
    expect(budgetStatus({ budgetHours: 10, spentHours: 10.5, progressPct: 1, isFinished: true })).toBe("excedida");
  });

  it("is riesgo when consumption runs more than 10 points ahead of progress", () => {
    expect(budgetStatus({ budgetHours: 10, spentHours: 6.5, progressPct: 0.5, isFinished: false })).toBe("riesgo");
    expect(budgetStatus({ budgetHours: 10, spentHours: 6, progressPct: 0.5, isFinished: false })).toBe("ok");
    expect(budgetStatus({ budgetHours: 10, spentHours: 9, progressPct: 0.5, isFinished: true })).toBe("ok");
  });

  it("is ok when there is no budget", () => {
    expect(budgetStatus({ budgetHours: 0, spentHours: 5, progressPct: 0, isFinished: false })).toBe("ok");
  });
});
