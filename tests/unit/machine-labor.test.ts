import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/services/calculations";
import { shiftFromSettings, summarizeMachineLabor, type LaborSessionInput } from "@/services/labor-time";
import type { CalculatedMachineView } from "@/types/domain";
import {
  attachLaborFromInputs,
  type MachineLaborInputs,
  buildAttachedLaborSnapshots,
  buildEquipmentLaborRows,
  buildEquipmentTimeRows,
  buildMachineLaborDetail,
  buildMachineLaborRow,
  buildMachineLaborSnapshot,
  buildMachineTimeRow,
  hasPartialLaborData,
  resolveMachineLaborFilters,
  summarizeMachineLaborRows,
  type MachineLaborSource,
} from "@/services/machine-labor";

const settings = DEFAULT_SETTINGS;
const shift = shiftFromSettings(settings);
const TRACKING_SINCE = "2026-06-01T08:00:00-05:00";
/** Venta que da exactamente 100 h máximas con el 30% general. */
const SALE_100_HOURS = (100 * settings.hourlyCostPerWorkerCop) / settings.laborFactor;

function machine(overrides: Partial<MachineLaborSource> = {}): MachineLaborSource {
  return {
    id: "m1",
    serialNumber: 101,
    equipmentId: "e1",
    equipmentName: "Press de pecho",
    clientName: "Cliente",
    line: "musculacion",
    status: "finished",
    progressPct: 1,
    salePriceCop: SALE_100_HOURS,
    equipmentLaborFactor: null,
    productionStartedAt: "2026-06-02T08:00:00-05:00",
    completedAt: "2026-06-20T08:00:00-05:00",
    shippedAt: null,
    promisedDate: "2026-06-25",
    reestimatedDate: "2026-06-22",
    ...overrides,
  };
}

function stageSession(overrides: Partial<LaborSessionInput> = {}): LaborSessionInput {
  return {
    id: "s1",
    workerId: "w1",
    kind: "stage",
    stageId: 4,
    activityTypeIds: [],
    note: null,
    isReprocess: false,
    startedAt: "2026-06-02T08:00:00-05:00",
    endedAt: "2026-06-02T10:00:00-05:00",
    endReason: "completed",
    machineIds: ["m1"],
    ...overrides,
  };
}

function totalsFor(sessions: LaborSessionInput[], machineId = "m1") {
  return summarizeMachineLabor({
    sessions,
    workers: [{ id: "w1", fullName: "Ana", hourlyCostCop: 30_000 }],
    shift,
    holidays: [],
    now: "2026-06-30T12:00:00-05:00",
    hourlyCostFallback: settings.hourlyCostPerWorkerCop,
    machineIds: [machineId],
  }).get(machineId);
}

describe("buildMachineLaborSnapshot", () => {
  it("uses the equipment's own % for the budget and flags an overrun", () => {
    // 35% propio → 100 h × 35/30.
    const snapshot = buildMachineLaborSnapshot(
      machine({ equipmentLaborFactor: 0.35, status: "in_production", progressPct: 0.5 }),
      { ...totalsFor([])!, productionMinutes: 130 * 60, reprocessMinutes: 60 },
      settings,
    );

    expect(snapshot.budgetHours).toBeCloseTo(100 * (0.35 / 0.3), 6);
    expect(snapshot.spentHours).toBe(130);
    expect(snapshot.reprocessHours).toBe(1);
    expect(snapshot.spentPct).toBeCloseTo(130 / snapshot.budgetHours, 6);
    expect(snapshot.status).toBe("excedida");
    expect(snapshot.isFinal).toBe(false);
  });

  it("marks finished machines as final and has no budget without a sale price", () => {
    expect(buildMachineLaborSnapshot(machine(), undefined, settings)).toMatchObject({ isFinal: true, spentHours: 0, status: "ok" });
    expect(buildMachineLaborSnapshot(machine({ salePriceCop: 0 }), undefined, settings)).toMatchObject({
      budgetHours: 0,
      spentPct: null,
      status: "ok",
    });
  });
});

describe("buildMachineLaborRow", () => {
  it("prices real labor with each worker's cost and compares it to the sale", () => {
    // 105 min de Ana a 30.000/h = 52.500.
    const row = buildMachineLaborRow(machine(), totalsFor([stageSession()]), settings, TRACKING_SINCE);

    expect(row.spentHours).toBeCloseTo(1.75, 6);
    expect(row.realCostCop).toBeCloseTo(52_500, 6);
    expect(row.realLaborPct).toBeCloseTo(52_500 / SALE_100_HOURS, 9);
    expect(row.laborFactor).toBe(0.3);
    expect(row.laborFactorSource).toBe("general");
    expect(row.hasPartialData).toBe(false);
  });

  it("flags partial data without production sessions or when production started before the cronómetros", () => {
    expect(buildMachineLaborRow(machine(), totalsFor([]), settings, TRACKING_SINCE).hasPartialData).toBe(true);
    expect(
      buildMachineLaborRow(
        machine({ productionStartedAt: "2026-05-20T08:00:00-05:00" }),
        totalsFor([stageSession()]),
        settings,
        TRACKING_SINCE,
      ).hasPartialData,
    ).toBe(true);
  });
});

describe("equipment and report totals", () => {
  const complete = buildMachineLaborRow(machine(), totalsFor([stageSession()]), settings, TRACKING_SINCE);
  const shipped = buildMachineLaborRow(
    machine({ id: "m2", serialNumber: 102, status: "shipped" }),
    totalsFor([stageSession({ machineIds: ["m2"], endedAt: "2026-06-02T12:00:00-05:00" })], "m2"),
    settings,
    TRACKING_SINCE,
  );
  const inProduction = buildMachineLaborRow(
    machine({ id: "m3", serialNumber: 103, status: "in_production", progressPct: 0.2 }),
    totalsFor([stageSession({ machineIds: ["m3"] })], "m3"),
    settings,
    TRACKING_SINCE,
  );
  const custom = buildMachineLaborRow(
    machine({ id: "m4", serialNumber: 104, equipmentId: null, equipmentName: "Reja a medida" }),
    totalsFor([], "m4"),
    settings,
    TRACKING_SINCE,
  );
  const rows = [complete, shipped, inProduction, custom];

  it("averages only finished/shipped machines with complete data", () => {
    const [press, customGroup] = buildEquipmentLaborRows(rows);

    expect(press.equipmentId).toBe("e1");
    expect(press.machineCount).toBe(2);
    expect(press.avgSpentHours).toBeCloseTo((complete.spentHours + shipped.spentHours) / 2, 6);
    expect(press.totalRealCostCop).toBeCloseTo(complete.realCostCop + shipped.realCostCop + inProduction.realCostCop, 6);

    expect(customGroup).toMatchObject({
      equipmentId: null,
      equipmentName: "Productos personalizados",
      machineCount: 0,
      avgSpentHours: null,
    });
  });

  it("counts machines over budget and averages expected vs real %", () => {
    const totals = summarizeMachineLaborRows(rows);

    expect(totals.machineCount).toBe(4);
    expect(totals.overBudgetCount).toBe(0);
    expect(totals.avgExpectedLaborPct).toBeCloseTo(0.3, 9);
    expect(totals.avgRealLaborPct).toBeCloseTo(((complete.realLaborPct ?? 0) + (shipped.realLaborPct ?? 0)) / 2, 9);
  });
});

describe("resolveMachineLaborFilters", () => {
  it("defaults to every status and drops invalid values", () => {
    expect(resolveMachineLaborFilters({})).toEqual({ estado: "todas", linea: null, equipo: null });
    expect(resolveMachineLaborFilters({ estado: "x", linea: "nada", equipo: "1; drop" })).toEqual({
      estado: "todas",
      linea: null,
      equipo: null,
    });
    expect(
      resolveMachineLaborFilters({
        estado: "terminadas",
        linea: "bioparques",
        equipo: "4cdb55e2-bb70-4663-88f1-c2175e9915d2",
      }),
    ).toEqual({ estado: "terminadas", linea: "bioparques", equipo: "4cdb55e2-bb70-4663-88f1-c2175e9915d2" });
  });
});

describe("buildMachineLaborDetail", () => {
  it("splits the budget by stage weight and logs the minutes attributed to this machine", () => {
    const sessions = [
      stageSession({ id: "s1", machineIds: ["m1", "m2"] }),
      stageSession({ id: "s2", stageId: 1, startedAt: "2026-06-03T13:00:00-05:00", endedAt: "2026-06-03T14:00:00-05:00" }),
      stageSession({
        id: "s3",
        kind: "other",
        stageId: null,
        activityTypeIds: ["empaque"],
        startedAt: "2026-06-04T13:00:00-05:00",
        endedAt: "2026-06-04T14:00:00-05:00",
      }),
    ];
    const source = machine();
    const totals = totalsFor(sessions);
    const detail = buildMachineLaborDetail({
      machine: source,
      row: buildMachineLaborRow(source, totals, settings, TRACKING_SINCE),
      totals,
      sessions,
      workers: [{ id: "w1", fullName: "Ana", hourlyCostCop: 30_000 }],
      activityTypes: [{ id: "empaque", name: "Empaque, carga e instalación" }],
      shift,
      holidays: [],
      now: new Date("2026-06-30T12:00:00-05:00"),
    });

    // Pesos de DEFAULT_STAGES (Material, Torno, Armar … Empacar): 10/10/20/10/20/10/10/10 % de 100 h.
    expect(detail.byStage.map((stage) => stage.stageName)).toEqual([
      "Material",
      "Torno",
      "Armar",
      "Resoldar",
      "Pulir",
      "Pintar",
      "Ensamblar",
      "Empacar",
    ]);
    expect(detail.byStage.map((stage) => stage.expectedHours)).toEqual([10, 10, 20, 10, 20, 10, 10, 10].map((hours) => expect.closeTo(hours, 6)));
    expect(detail.byStage.find((stage) => stage.stageId === 4)?.spentHours).toBeCloseTo(52.5 / 60, 6);
    expect(detail.byStage.find((stage) => stage.stageId === 1)?.spentHours).toBeCloseTo(1, 6);

    expect(detail.byWorker).toEqual([
      { workerId: "w1", fullName: "Ana", hours: expect.closeTo(52.5 / 60 + 1, 6), costCop: expect.closeTo((52.5 / 60 + 1) * 30_000, 6) },
    ]);
    expect(detail.extraByActivity).toEqual([
      { activityTypeId: "empaque", name: "Empaque, carga e instalación", hours: 1, costCop: 30_000 },
    ]);

    expect(detail.sessions.map((session) => [session.sessionId, session.label, session.minutes, session.sharedWith])).toEqual([
      ["s3", "Empaque, carga e instalación", 60, 1],
      ["s2", "Material", 60, 1],
      ["s1", "Pulir", 52.5, 2],
    ]);
    expect(detail.promisedDate).toBe("2026-06-25");
    expect(detail.reestimatedDate).toBe("2026-06-22");
  });
});

describe("hasPartialLaborData", () => {
  const TRACKING = "2026-09-16T12:00:00Z";

  it("is partial when no cronómetro exists yet or the machine started before the first one", () => {
    expect(hasPartialLaborData({ productionStartedAt: null, isFinal: false, productionMinutes: 0, trackingSince: null })).toBe(true);
    expect(
      hasPartialLaborData({ productionStartedAt: "2026-08-20T13:00:00Z", isFinal: false, productionMinutes: 90, trackingSince: TRACKING }),
    ).toBe(true);
  });

  it("is partial when a finished machine has no production hours, but not an in-progress one", () => {
    expect(
      hasPartialLaborData({ productionStartedAt: "2026-10-01T13:00:00Z", isFinal: true, productionMinutes: 0, trackingSince: TRACKING }),
    ).toBe(true);
    expect(
      hasPartialLaborData({ productionStartedAt: "2026-10-01T13:00:00Z", isFinal: false, productionMinutes: 0, trackingSince: TRACKING }),
    ).toBe(false);
    expect(
      hasPartialLaborData({ productionStartedAt: "2026-10-01T13:00:00Z", isFinal: true, productionMinutes: 300, trackingSince: TRACKING }),
    ).toBe(false);
  });
});

describe("buildAttachedLaborSnapshots", () => {
  const WARRANTY_AT = "2026-06-10T08:00:00-05:00";
  const sessions = [
    // Antes de la garantía: 105 min en m1 (fabricación original) y en m2.
    stageSession({ id: "s1", machineIds: ["m1", "m2"], endedAt: "2026-06-02T10:00:00-05:00" }),
    // Después de la garantía: 60 min en m1.
    stageSession({ id: "s2", startedAt: "2026-06-11T13:00:00-05:00", endedAt: "2026-06-11T14:00:00-05:00" }),
  ];
  const base = {
    sessions,
    workers: [{ id: "w1", fullName: "Ana", hourlyCostCop: 30_000 }],
    shift,
    holidays: [],
    now: new Date("2026-06-30T12:00:00-05:00"),
    settings,
    trackingSince: TRACKING_SINCE,
  };

  it("counts a warranty machine in production only from its last warranty, with status ok", () => {
    // Presupuesto de 0,5 h: sin la regla de garantía, 1 h llevada saldría «excedida».
    const warranty = machine({ status: "in_production", progressPct: 0, salePriceCop: SALE_100_HOURS / 200 });
    const other = machine({ id: "m2", status: "in_production", progressPct: 0, salePriceCop: SALE_100_HOURS / 100 });
    const snapshots = buildAttachedLaborSnapshots({
      ...base,
      machines: [warranty, other],
      warrantySinceById: new Map([["m1", WARRANTY_AT]]),
    });

    // m1: solo la sesión después de la garantía (60 min) y sin alarma de presupuesto.
    expect(snapshots.get("m1")).toMatchObject({ spentHours: 1, status: "ok", isFinal: false, hasPartialData: false });
    expect(snapshots.get("m1")?.budgetHours).toBeCloseTo(0.5, 6);
    // m2 no está en garantía: cuenta toda su vida y sí alarma (52,5 min con 0% de avance → riesgo).
    expect(snapshots.get("m2")?.spentHours).toBeCloseTo(52.5 / 60, 6);
    expect(snapshots.get("m2")?.status).toBe("riesgo");
  });

  it("leaves machines without warranty exactly as buildMachineLaborSnapshot", () => {
    const finished = machine();
    const snapshots = buildAttachedLaborSnapshots({ ...base, machines: [finished] });

    expect(snapshots.get("m1")).toEqual(
      buildMachineLaborSnapshot(finished, totalsFor(sessions), settings, TRACKING_SINCE),
    );
  });

  it("gives the same snapshots from cached (JSON round-tripped) inputs", () => {
    // La cartelera guarda MachineLaborInputs en la caché de datos (JSON) y recalcula con la hora actual.
    const warranty = machine({ status: "in_production", progressPct: 0, salePriceCop: SALE_100_HOURS / 200 });
    const other = machine({ id: "m2", status: "in_production", progressPct: 0, salePriceCop: SALE_100_HOURS / 100 });
    const machines = [warranty, other] as unknown as CalculatedMachineView[];
    const inputs: MachineLaborInputs = {
      workers: base.workers,
      extensions: [],
      trackingSince: TRACKING_SINCE,
      sessions,
      warrantySince: [["m1", WARRANTY_AT]],
    };
    const cached = JSON.parse(JSON.stringify(inputs)) as MachineLaborInputs;

    const attached = attachLaborFromInputs(machines, settings, [], cached, base.now);
    const expected = buildAttachedLaborSnapshots({
      ...base,
      machines: [warranty, other],
      warrantySinceById: new Map([["m1", WARRANTY_AT]]),
    });

    expect(attached.map((row) => row.labor)).toEqual([expected.get("m1"), expected.get("m2")]);
  });
});

describe("buildMachineTimeRow", () => {
  it("lists the 8 stages in process order with their hours, including reprocess", () => {
    const totals = totalsFor([
      stageSession({ id: "a", stageId: 2, startedAt: "2026-06-02T13:00:00-05:00", endedAt: "2026-06-02T15:00:00-05:00" }),
      stageSession({
        id: "b",
        stageId: 2,
        isReprocess: true,
        startedAt: "2026-06-03T13:00:00-05:00",
        endedAt: "2026-06-03T14:00:00-05:00",
      }),
      stageSession({ id: "c", stageId: 5, startedAt: "2026-06-04T13:00:00-05:00", endedAt: "2026-06-04T14:00:00-05:00" }),
      stageSession({ id: "d", stageId: 8, startedAt: "2026-06-05T13:00:00-05:00", endedAt: "2026-06-05T14:30:00-05:00" }),
    ]);
    const row = buildMachineTimeRow(buildMachineLaborRow(machine(), totals, settings, TRACKING_SINCE), totals);

    expect(row.byStage.map((stage) => stage.stageName)).toEqual([
      "Material",
      "Torno",
      "Armar",
      "Resoldar",
      "Pulir",
      "Pintar",
      "Ensamblar",
      "Empacar",
    ]);
    const byId = new Map(row.byStage.map((stage) => [stage.stageId, stage]));
    expect(byId.get(2)?.hours).toBeCloseTo(3);
    expect(byId.get(2)?.reprocessHours).toBeCloseTo(1);
    expect(byId.get(5)?.hours).toBeCloseTo(1);
    expect(byId.get(8)?.hours).toBeCloseTo(1.5);
    expect(row.byStage.reduce((sum, stage) => sum + stage.hours, 0)).toBeCloseTo(row.spentHours);
  });

  it("returns zero hours per stage when the machine has no timers", () => {
    const row = buildMachineTimeRow(buildMachineLaborRow(machine(), undefined, settings, TRACKING_SINCE), undefined);
    expect(row.byStage).toHaveLength(8);
    expect(row.byStage.every((stage) => stage.hours === 0 && stage.reprocessHours === 0)).toBe(true);
  });
});

describe("buildEquipmentTimeRows", () => {
  function timeRow(overrides: Partial<MachineLaborSource>, sessions: LaborSessionInput[]) {
    const source = machine(overrides);
    const totals = sessions.length > 0 ? totalsFor(sessions.map((s) => ({ ...s, machineIds: [source.id] })), source.id) : undefined;
    return buildMachineTimeRow(buildMachineLaborRow(source, totals, settings, TRACKING_SINCE), totals);
  }

  it("averages hours per stage across finished machines of the same equipment (missing stages count as 0)", () => {
    const rows = [
      timeRow({ id: "a" }, [
        stageSession({ id: "a1", stageId: 1, startedAt: "2026-06-02T13:00:00-05:00", endedAt: "2026-06-02T15:00:00-05:00" }),
        stageSession({ id: "a2", stageId: 8, startedAt: "2026-06-03T13:00:00-05:00", endedAt: "2026-06-03T14:00:00-05:00" }),
      ]),
      timeRow({ id: "b", status: "shipped" }, [
        stageSession({ id: "b1", stageId: 1, startedAt: "2026-06-02T13:00:00-05:00", endedAt: "2026-06-02T14:00:00-05:00" }),
      ]),
      // En producción: no entra en el promedio.
      timeRow({ id: "c", status: "in_production", progressPct: 0.5 }, [
        stageSession({ id: "c1", stageId: 1, startedAt: "2026-06-02T08:00:00-05:00", endedAt: "2026-06-02T12:00:00-05:00" }),
      ]),
      // Producto personalizado: sin código, no se agrupa.
      timeRow({ id: "d", equipmentId: null }, [
        stageSession({ id: "d1", stageId: 1, startedAt: "2026-06-02T13:00:00-05:00", endedAt: "2026-06-02T14:00:00-05:00" }),
      ]),
      timeRow({ id: "e", equipmentId: "e2", equipmentName: "Remo" }, [
        stageSession({ id: "e1", stageId: 4, startedAt: "2026-06-02T13:00:00-05:00", endedAt: "2026-06-02T14:00:00-05:00" }),
      ]),
    ];

    const groups = buildEquipmentTimeRows(rows);
    expect(groups.map((group) => group.equipmentId)).toEqual(["e1", "e2"]);

    const [press] = groups;
    expect(press.machineCount).toBe(2);
    const byId = new Map(press.byStage.map((stage) => [stage.stageId, stage.hours]));
    expect(byId.get(1)).toBeCloseTo(1.5);
    expect(byId.get(8)).toBeCloseTo(0.5);
    expect(byId.get(4)).toBe(0);
    expect(press.avgTotalHours).toBeCloseTo(2);
    expect(press.avgBudgetHours).toBeCloseTo(100);
  });
});
