import { describe, expect, it } from "vitest";

import type { MachineLine } from "@/lib/machine-lines";
import { buildActivityTimeReport, isProductionExtra, resolveActivityTimeView } from "@/services/activity-time";

// Stage ids: 1 Material, 2 Armar, 4 Pulir, 8 Torno (display_order 2).
const byMachine: Array<{ machineId: string; minutesByStage: Record<number, number>; reprocessMinutes: number }> = [
  { machineId: "bio-1", minutesByStage: { 2: 120, 4: 60 }, reprocessMinutes: 30 },
  { machineId: "kids-1", minutesByStage: { 8: 30, 2: 90 }, reprocessMinutes: 0 },
  { machineId: "otros-1", minutesByStage: { 1: 60 }, reprocessMinutes: 0 },
  { machineId: "empty", minutesByStage: {}, reprocessMinutes: 0 },
];

const machineLines = new Map<string, MachineLine>([
  ["bio-1", "bioparques"],
  ["kids-1", "parques_infantiles"],
  ["otros-1", "otros"],
]);

const byActivityType = [
  { activityTypeId: "a", name: "ORDEN Y ASEO", minutes: 500 },
  { activityTypeId: "b", name: "Corte", minutes: 45 },
  { activityTypeId: "c", name: "Lavado", minutes: 75 },
];

describe("buildActivityTimeReport", () => {
  it("general: every machine's stages in process order, then production extras only", () => {
    const report = buildActivityTimeReport({
      view: "general",
      byMachine,
      reprocessByMachineStage: new Map([["bio-1", { 4: 30 }]]),
      byActivityType,
      stageMinutesWithoutMachine: { 1: 40 },
      machineLines,
    });

    expect(report.rows.map((row) => row.name)).toEqual(["Material", "Torno", "Armar", "Pulir", "Lavado", "Corte"]);
    expect(report.rows[0].minutes).toBe(100);
    expect(report.totalMinutes).toBe(100 + 30 + 210 + 60 + 75 + 45);
    expect(report.machineCount).toBe(3);
    expect(report.unassignedLineMinutes).toBe(60);
    expect(report.rows.find((row) => row.name === "Pulir")?.reprocessMinutes).toBe(30);
    expect(report.rows.reduce((sum, row) => sum + (row.pct ?? 0), 0)).toBeCloseTo(100);
  });

  it("per type: only that line's machines and no extras", () => {
    const report = buildActivityTimeReport({
      view: "parques-infantiles",
      byMachine,
      byActivityType,
      stageMinutesWithoutMachine: { 8: 500 },
      machineLines,
    });

    expect(report.rows.map((row) => [row.name, row.minutes])).toEqual([
      ["Torno", 30],
      ["Armar", 90],
    ]);
    expect(report.rows[1].pct).toBeCloseTo(75);
    expect(report.machineCount).toBe(1);
    expect(report.unassignedLineMinutes).toBe(0);
  });

  it("empty view has no rows", () => {
    const report = buildActivityTimeReport({ view: "musculacion", byMachine, byActivityType, machineLines });
    expect(report.rows).toEqual([]);
    expect(report.totalMinutes).toBe(0);
  });
});

describe("helpers", () => {
  it("recognizes production extras regardless of case and accents", () => {
    expect(isProductionExtra(" CORTE ")).toBe(true);
    expect(isProductionExtra("Torno")).toBe(false);
    expect(isProductionExtra("Prearmado")).toBe(false);
    expect(isProductionExtra("Instalación")).toBe(false);
  });

  it("falls back to general for unknown views", () => {
    expect(resolveActivityTimeView("bioparques")).toBe("bioparques");
    expect(resolveActivityTimeView("nada")).toBe("general");
    expect(resolveActivityTimeView(undefined)).toBe("general");
  });
});
