import { describe, expect, it } from "vitest";
import type { FloorCommand, FloorIntent } from "@/lib/floor/commands";
import { applyCommand, closedSegmentsMs, stateFromSnapshot } from "@/lib/floor/state";
import { liveTimerAt } from "@/lib/floor/timer";
import type { FloorActivity, FloorSnapshot } from "@/lib/floor/types";
import { openSessionView, pausedViews, type FloorSessionView } from "@/lib/floor/views";
import type { ShiftExtension } from "@/lib/shift-time";
import { DEFAULT_SETTINGS } from "@/services/calculations";
import { buildFloorCalendar } from "@/services/floor-snapshot";
import { shiftFromSettings, summarizeLabor, type LaborSessionInput } from "@/services/labor-time";

// Jornada real: L-J 07:00-16:30, V 07:00-14:45, sin sábado, pausas 09:00 (15) y 12:30 (30).
// Jue 10 dic 2026, vie 11, mar 8 = festivo.
const settings = {
  ...DEFAULT_SETTINGS,
  shiftStart: "07:00",
  shiftEndMonThu: "16:30",
  shiftEndFri: "14:45",
  shiftEndSat: null,
  shiftBreaks: [
    { start: "09:00", minutes: 15 },
    { start: "12:30", minutes: 30 },
  ],
};
const HOLIDAYS = ["2026-12-08"];
const MIN = 60_000;

function at(local: string): number {
  return new Date(`${local}:00-05:00`).getTime();
}

function snapshot(activities: FloorActivity[], extensions: ShiftExtension[] = [], serverTime = at("2026-12-10T10:00")) {
  const value: FloorSnapshot = {
    version: 2,
    serverTime,
    workers: [
      { id: "w1", name: "Ana", role: "Armadora", color: null },
      { id: "w2", name: "Beto", role: "Pintor", color: null },
    ],
    stages: [{ id: 1, name: "Armar" }],
    machines: [
      {
        id: "m1",
        serial: 101,
        code: null,
        name: "Máquina 101",
        client: "Cliente",
        city: null,
        color: null,
        status: "in_production",
        order: 1,
        stages: { 1: { completion: 0, lastDoneAt: null, lastIsReprocess: false } },
      },
    ],
    activityMachines: [],
    activityTypes: [],
    activities,
    previoRows: [],
    calendar: buildFloorCalendar({
      settings,
      holidays: HOLIDAYS,
      extensions,
      from: "2026-11-01",
      to: "2027-01-31",
    }),
  };
  return value;
}

function activity(workerId: string, segments: Array<[number, number | null]>): FloorActivity {
  return {
    activityId: `a-${workerId}`,
    workerId,
    kind: "stage",
    stageId: 1,
    activityTypeIds: [],
    note: null,
    isReprocess: false,
    machineIds: ["m1"],
    machineSerials: [101],
    segments: segments.map(([startedAt, endedAt], index) => ({
      id: `s-${workerId}-${index}`,
      startedAt,
      endedAt,
      endReason: endedAt === null ? null : "paused",
    })),
  };
}

function timerOf(view: FloorSessionView, ipadNow: number) {
  return liveTimerAt(
    {
      workerId: view.workerId,
      accumulatedMs: view.accumulatedMs,
      startedAtMs: new Date(view.startedAt).getTime(),
      calendar: view.calendar,
    },
    ipadNow,
  );
}

/** Minutos que los reportes le dan a la misma actividad (una sesión por tramo). */
function reportMinutes(value: FloorActivity, extensions: ShiftExtension[], serverNow: number) {
  const sessions: LaborSessionInput[] = value.segments.map((segment) => ({
    id: segment.id,
    workerId: value.workerId,
    kind: "stage",
    stageId: 1,
    activityTypeIds: [],
    note: null,
    isReprocess: false,
    startedAt: new Date(segment.startedAt).toISOString(),
    endedAt: segment.endedAt === null ? null : new Date(segment.endedAt).toISOString(),
    endReason: segment.endedAt === null ? null : "paused",
    machineIds: ["m1"],
  }));
  const summary = summarizeLabor({
    sessions,
    workers: [
      { id: "w1", fullName: "Ana", hourlyCostCop: 10_000 },
      { id: "w2", fullName: "Beto", hourlyCostCop: 10_000 },
    ],
    machines: [{ id: "m1", serialNumber: 101, label: "Máquina", salePriceCop: 1_000_000 }],
    stages: [{ id: 1, name: "Armar" }],
    shift: shiftFromSettings(settings, extensions),
    holidays: HOLIDAYS.map((date) => ({ date, name: "Festivo", isCustom: false })),
    range: { startIso: "2026-11-01T00:00:00-05:00", endIso: "2027-01-31T00:00:00-05:00" },
    now: new Date(serverNow),
    hourlyCostFallback: 10_000,
    estimateHours: () => 10,
  });
  return summary.byWorker.find((row) => row.workerId === value.workerId)?.registeredMinutes ?? 0;
}

describe("iPad timer (liveTimerAt)", () => {
  it("runs during the shift", () => {
    const state = stateFromSnapshot(snapshot([activity("w1", [[at("2026-12-10T08:00"), null]])]));
    const view = openSessionView(state, "w1")!;
    expect(timerOf(view, at("2026-12-10T08:40"))).toEqual({ elapsedMs: 40 * MIN, frozenLabel: null });
  });

  it("freezes during the breaks and says so", () => {
    const state = stateFromSnapshot(snapshot([activity("w1", [[at("2026-12-10T08:00"), null]])]));
    const view = openSessionView(state, "w1")!;
    const morning = timerOf(view, at("2026-12-10T09:10"));
    expect(morning).toEqual({ elapsedMs: 60 * MIN, frozenLabel: "En pausa (descanso)" });
    expect(timerOf(view, at("2026-12-10T09:14")).elapsedMs).toBe(60 * MIN);
    expect(timerOf(view, at("2026-12-10T09:20")).frozenLabel).toBeNull();
    expect(timerOf(view, at("2026-12-10T12:50")).frozenLabel).toBe("En pausa (almuerzo)");
  });

  it("stops after the shift end and resumes the next work day (session open overnight)", () => {
    const state = stateFromSnapshot(snapshot([activity("w1", [[at("2026-12-10T16:00"), null]])]));
    const view = openSessionView(state, "w1")!;
    expect(timerOf(view, at("2026-12-10T22:00"))).toEqual({ elapsedMs: 30 * MIN, frozenLabel: "Fuera de turno" });
    expect(timerOf(view, at("2026-12-11T06:59")).elapsedMs).toBe(30 * MIN);
    expect(timerOf(view, at("2026-12-11T07:30"))).toEqual({ elapsedMs: 60 * MIN, frozenLabel: null });
    // Viernes cierra 14:45; sábado no cuenta.
    expect(timerOf(view, at("2026-12-12T10:00"))).toEqual({
      elapsedMs: (30 + 525 - 105) * MIN,
      frozenLabel: "Fuera de turno",
    });
  });

  it("counts the plant-wide extension and freezes when it is used", () => {
    const extensions: ShiftExtension[] = [{ date: "2026-12-10", workerId: null, extraMinutes: 60 }];
    const state = stateFromSnapshot(snapshot([activity("w1", [[at("2026-12-10T16:00"), null]])], extensions));
    const view = openSessionView(state, "w1")!;
    expect(timerOf(view, at("2026-12-10T17:00"))).toEqual({ elapsedMs: 60 * MIN, frozenLabel: null });
    expect(timerOf(view, at("2026-12-10T18:00"))).toEqual({ elapsedMs: 90 * MIN, frozenLabel: "Fuera de turno" });
  });

  it("a worker override wins over the plant for that worker only", () => {
    const extensions: ShiftExtension[] = [
      { date: "2026-12-10", workerId: null, extraMinutes: 60 },
      { date: "2026-12-10", workerId: "w2", extraMinutes: 30 },
    ];
    const state = stateFromSnapshot(
      snapshot(
        [activity("w1", [[at("2026-12-10T16:00"), null]]), activity("w2", [[at("2026-12-10T16:00"), null]])],
        extensions,
      ),
    );
    expect(timerOf(openSessionView(state, "w1")!, at("2026-12-10T18:00")).elapsedMs).toBe(90 * MIN);
    expect(timerOf(openSessionView(state, "w2")!, at("2026-12-10T18:00")).elapsedMs).toBe(60 * MIN);
  });

  it("a worker set to 'No extender' freezes at the normal end while the plant keeps going, matching the reports", () => {
    const extensions: ShiftExtension[] = [
      { date: "2026-12-10", workerId: null, extraMinutes: 60 },
      { date: "2026-12-10", workerId: "w1", extraMinutes: 0 },
    ];
    const ana = activity("w1", [[at("2026-12-10T16:00"), null]]);
    const beto = activity("w2", [[at("2026-12-10T16:00"), null]]);
    const serverNow = at("2026-12-10T17:10");
    const state = stateFromSnapshot(snapshot([ana, beto], extensions, serverNow));

    expect(timerOf(openSessionView(state, "w1")!, serverNow)).toEqual({ elapsedMs: 30 * MIN, frozenLabel: "Fuera de turno" });
    expect(timerOf(openSessionView(state, "w2")!, serverNow)).toEqual({ elapsedMs: 70 * MIN, frozenLabel: null });
    expect(reportMinutes(ana, extensions, serverNow)).toBe(30);
    expect(reportMinutes(beto, extensions, serverNow)).toBe(70);
  });

  it("paused activities show the effective (shift-clipped) accumulated time", () => {
    // Jue 16:00 → vie 07:30 pausado: 30 + 30 min efectivos (no 15 h 30 de reloj).
    const paused = activity("w1", [[at("2026-12-10T16:00"), at("2026-12-11T07:30")]]);
    const state = stateFromSnapshot(snapshot([paused]));
    expect(openSessionView(state, "w1")).toBeNull();
    expect(pausedViews(state, "w1").map((view) => view.accumulatedMs)).toEqual([60 * MIN]);
    expect(closedSegmentsMs(state.activities[0], state.timeCalendar)).toBe(60 * MIN);
    // Sin calendario: reloj corrido, como antes.
    expect(closedSegmentsMs(state.activities[0])).toBe(15.5 * 60 * MIN);
  });

  it("falls back to wall-clock time with a v1 snapshot cached on the iPad (no calendar)", () => {
    const old = { ...snapshot([activity("w1", [[at("2026-12-10T16:00"), null]])]), version: 1 as const };
    delete old.calendar;
    const state = stateFromSnapshot(old);
    expect(state.timeCalendar).toBeNull();
    const view = openSessionView(state, "w1")!;
    expect(timerOf(view, at("2026-12-10T22:00"))).toEqual({ elapsedMs: 6 * 60 * MIN, frozenLabel: null });
    // Un inicio inválido o un reloj atrasado no dan tiempo negativo.
    expect(liveTimerAt({ workerId: "w1", accumulatedMs: -1000, startedAtMs: NaN, calendar: null }, at("2026-12-10T22:00"))).toEqual({
      elapsedMs: 0,
      frozenLabel: null,
    });
  });
});

describe("iPad timer == report minutes for the same session", () => {
  const extensions: ShiftExtension[] = [
    { date: "2026-12-09", workerId: null, extraMinutes: 45 },
    { date: "2026-12-10", workerId: null, extraMinutes: 60 },
    { date: "2026-12-10", workerId: "w1", extraMinutes: 90 },
  ];
  // Tramos: mié 8:10-9:40 (pausado), mié 15:00 → jue (abierto, pasa la noche, festivo no aplica).
  const chain = activity("w1", [
    [at("2026-12-09T08:10"), at("2026-12-09T09:40")],
    [at("2026-12-09T15:00"), null],
  ]);

  for (const [label, serverNow] of [
    ["in a break", at("2026-12-10T12:41")],
    ["during the worker's extension", at("2026-12-10T17:37")],
    ["after the extension ran out", at("2026-12-10T21:00")],
    ["the next day", at("2026-12-11T10:05")],
  ] as const) {
    it(`agrees ${label}, also with the iPad clock off by 7 minutes`, () => {
      // Snapshot en hora del servidor; el iPad va 7 min atrasado (offset = +7 min).
      const offset = 7 * MIN;
      const state = stateFromSnapshot(snapshot([chain], extensions, serverNow), offset);
      const view = openSessionView(state, "w1")!;
      const ipadNow = serverNow - offset;
      expect(timerOf(view, ipadNow).elapsedMs / MIN).toBeCloseTo(reportMinutes(chain, extensions, serverNow), 9);
    });
  }
});

describe("iPad timer == reports across «Agregar máquina» (D5)", () => {
  it("the split segment keeps counting the same total, and the reports put the time before the add on the first machine", () => {
    // Inicia 08:00 en m1, agrega m2 a las 10:00 (después de la pausa de 09:00), mira a las 11:00.
    let state = stateFromSnapshot(snapshot([]));
    state = applyOrThrow(state, { type: "session.start_stage", payload: { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["m1"] } }, at("2026-12-10T08:00"));
    state = { ...state, machines: { ...state.machines, m2: { ...state.machines.m1, id: "m2", serial: 102 } } };
    const before = timerOf(openSessionView(state, "w1")!, at("2026-12-10T10:00"));
    state = applyOrThrow(state, { type: "session.add_machines", payload: { workerId: "w1", sessionId: "s2", activityId: "a1", machineIds: ["m2"] } }, at("2026-12-10T10:00"));
    const view = openSessionView(state, "w1")!;
    expect(view.machines.map((machine) => machine.id)).toEqual(["m1", "m2"]);
    // Justo después del toque el cronómetro no salta: 105 min (2 h menos la pausa de 15).
    expect(timerOf(view, at("2026-12-10T10:00")).elapsedMs).toBe(before.elapsedMs);
    expect(before.elapsedMs).toBe(105 * MIN);
    expect(timerOf(view, at("2026-12-10T11:00")).elapsedMs).toBe(165 * MIN);

    const activityNow = state.activities[0];
    const sessions: LaborSessionInput[] = activityNow.segments.map((segment, index) => ({
      id: segment.id,
      workerId: "w1",
      kind: "stage",
      stageId: 1,
      activityTypeIds: [],
      note: null,
      isReprocess: false,
      startedAt: new Date(segment.startedAt).toISOString(),
      endedAt: segment.endedAt === null ? null : new Date(segment.endedAt).toISOString(),
      endReason: segment.endReason,
      machineIds: index === 0 ? ["m1"] : ["m1", "m2"],
    }));
    const summary = summarizeLabor({
      sessions,
      workers: [{ id: "w1", fullName: "Ana", hourlyCostCop: 10_000 }],
      machines: [
        { id: "m1", serialNumber: 101, label: "Máquina", salePriceCop: 1 },
        { id: "m2", serialNumber: 102, label: "Máquina", salePriceCop: 1 },
      ],
      stages: [{ id: 1, name: "Armar" }],
      shift: shiftFromSettings(settings),
      holidays: HOLIDAYS.map((date) => ({ date, name: "Festivo", isCustom: false })),
      range: { startIso: "2026-12-01T00:00:00-05:00", endIso: "2026-12-31T00:00:00-05:00" },
      now: new Date(at("2026-12-10T11:00")),
      hourlyCostFallback: 10_000,
      estimateHours: () => 10,
    });
    expect(summary.byWorker.find((row) => row.workerId === "w1")?.registeredMinutes).toBe(165);
    expect(summary.byMachine.find((row) => row.machineId === "m1")?.totalMinutes).toBe(105 + 30);
    expect(summary.byMachine.find((row) => row.machineId === "m2")?.totalMinutes).toBe(30);
  });
});

function applyOrThrow(state: ReturnType<typeof stateFromSnapshot>, intent: FloorIntent, atMs: number) {
  const result = applyCommand(state, { id: `c-${atMs}`, v: 1, seq: 1, at: atMs, ...intent } as FloorCommand);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
