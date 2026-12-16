import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorCommand, FloorCommandPayloads, FloorCommandType } from "@/lib/floor/commands";
import { DEFAULT_SETTINGS } from "@/services/calculations";
import { applyFloorCommand } from "@/services/floor-sync/apply";
import { shiftFromSettings, summarizeLabor, summarizeMachineLabor, type LaborSessionInput } from "@/services/labor-time";
import { emptyTables, fakeUpdateStageProgress, type FakeTables, type Row } from "./helpers/fake-floor-db";

/**
 * El aplicador del servidor (floor-sync/apply.ts) contra una base en memoria:
 * agregar máquinas a un cronómetro, «Registrar tiempo», la regla del último
 * operario por máquina y que reenviar un comando no duplica nada.
 */

const db = vi.hoisted(() => ({ tables: null as unknown as FakeTables }));

vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase } = await import("./helpers/fake-floor-db");
  return { createSupabaseAdminClient: () => createFakeSupabase(db.tables) };
});
vi.mock("@/services/stages", () => ({
  updateStageProgress: async (input: Parameters<typeof fakeUpdateStageProgress>[1]) => fakeUpdateStageProgress(db.tables, input),
}));
vi.mock("@/services/work-sessions", () => ({
  computeSessionIsReprocess: async () => false,
  completeStageOnMachines: async (
    _supabase: unknown,
    input: { machineIds: string[]; stageId: number; workerId: string; at?: Date; commandId?: string },
  ) => {
    for (const machineId of input.machineIds) {
      fakeUpdateStageProgress(db.tables, { ...input, machineId, completion: 100 });
    }
    return { finishedMachineIds: [] };
  },
}));
vi.mock("@/services/previos", () => ({ toggleMachinePrevio: async () => undefined }));

const MIN = 60_000;
/** Jue 10 dic 2026, 10:00 en Bogotá: lejos de las pausas (09:00 y 12:30). */
const T0 = new Date("2026-12-10T10:00:00-05:00").getTime();

function seed() {
  const tables = emptyTables();
  tables.workers = [{ id: "w1" }, { id: "w2" }];
  tables.stages = [{ id: 1 }, { id: 2 }, { id: 3 }];
  tables.machines = [
    { id: "m1", status: "in_production" },
    { id: "m2", status: "in_production" },
    { id: "m3", status: "in_production" },
    { id: "m4", status: "finished" },
    { id: "p1", status: "pending" },
  ];
  for (const machine of tables.machines) {
    for (const stage of tables.stages) {
      tables.machine_stages.push({
        machine_id: machine.id,
        stage_id: stage.id,
        completion: machine.status === "finished" ? 100 : 0,
      });
    }
  }
  tables.activity_types = [{ id: "t5s" }, { id: "tfix" }];
  db.tables = tables;
}

let counter = 0;
async function apply<K extends FloorCommandType>(type: K, payload: FloorCommandPayloads[K], at: number, id?: string) {
  counter += 1;
  const command = { id: id ?? `cmd-${counter}`, v: 1, seq: counter, at, type, payload } as FloorCommand;
  const context = { command, occurredAt: new Date(at), flags: [] as string[] };
  await applyFloorCommand(context);
  return { flags: context.flags, command };
}

const sessions = () => db.tables.work_sessions;
const session = (id: string) => db.tables.work_sessions.find((row) => row.id === id) as Row;
const machinesOf = (sessionId: string) =>
  db.tables.work_session_machines.filter((link) => link.session_id === sessionId).map((link) => link.machine_id);
const completion = (machineId: string, stageId: number) =>
  db.tables.machine_stages.find((row) => row.machine_id === machineId && row.stage_id === stageId)?.completion;
const iso = (ms: number) => new Date(ms).toISOString();

/** Las sesiones guardadas como las lee el motor de reportes (work-sessions.ts mapLaborSessionRow). */
function laborSessions(): LaborSessionInput[] {
  return db.tables.work_sessions.map((row) => ({
    id: row.id as string,
    workerId: row.worker_id as string,
    kind: row.kind as "stage",
    stageId: row.stage_id as number,
    activityTypeIds: [],
    note: null,
    isReprocess: Boolean(row.is_reprocess),
    startedAt: row.started_at as string,
    endedAt: (row.ended_at as string | null) ?? null,
    endReason: (row.end_reason as "completed" | "paused" | null) ?? null,
    machineIds: machinesOf(row.id as string) as string[],
    isManual: Boolean(row.is_manual),
  }));
}

const shift = shiftFromSettings({
  ...DEFAULT_SETTINGS,
  shiftStart: "07:00",
  shiftEndMonThu: "16:30",
  shiftEndFri: "14:45",
  shiftEndSat: null,
  shiftBreaks: [
    { start: "09:00", minutes: 15 },
    { start: "12:30", minutes: 30 },
  ],
});

beforeEach(seed);

describe("server: agregar máquinas a un cronómetro corriendo (D5)", () => {
  it("splits the segment at the tap: before on the original machines, after on the union", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["m1"] }, T0);
    const add = await apply(
      "session.add_machines",
      { workerId: "w1", sessionId: "s2", activityId: "a1", machineIds: ["m2"] },
      T0 + 30 * MIN,
      "cmd-add",
    );
    expect(add.flags).toEqual([]);
    expect(session("s1")).toMatchObject({ ended_at: iso(T0 + 30 * MIN), end_reason: "paused" });
    expect(session("s2")).toMatchObject({ activity_id: "a1", stage_id: 1, started_at: iso(T0 + 30 * MIN), ended_at: null });
    expect(machinesOf("s1")).toEqual(["m1"]);
    expect(machinesOf("s2")).toEqual(["m1", "m2"]);

    // Reenviar el mismo comando (p. ej. tras un timeout) no cambia nada.
    const snapshotBefore = JSON.stringify(db.tables);
    await apply("session.add_machines", { workerId: "w1", sessionId: "s2", activityId: "a1", machineIds: ["m2"] }, T0 + 30 * MIN, "cmd-add");
    expect(JSON.stringify(db.tables)).toBe(snapshotBefore);

    // Terminar cierra la etapa en todas las máquinas del grupo.
    await apply("session.finish", { workerId: "w1", sessionId: "s2" }, T0 + 90 * MIN);
    expect(completion("m1", 1)).toBe(100);
    expect(completion("m2", 1)).toBe(100);

    // Reportes: 30 min solo en m1; los 60 min siguientes, 30 y 30.
    const byMachine = summarizeMachineLabor({ sessions: laborSessions(), workers: [], shift, holidays: [], now: new Date(T0 + 2 * 60 * MIN), hourlyCostFallback: 0 });
    expect(byMachine.get("m1")?.productionMinutes).toBeCloseTo(60);
    expect(byMachine.get("m2")?.productionMinutes).toBeCloseTo(30);
    expect(byMachine.get("m1")!.productionMinutes + byMachine.get("m2")!.productionMinutes).toBeCloseTo(90);
  });

  it("skips (and flags) a machine that left production or already has the stage done, and keeps the timer running", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["m1"] }, T0);
    db.tables.machine_stages.find((row) => row.machine_id === "m3" && row.stage_id === 1)!.completion = 100;
    const add = await apply(
      "session.add_machines",
      { workerId: "w1", sessionId: "s2", activityId: "a1", machineIds: ["m2", "m3", "m4"] },
      T0 + 10 * MIN,
    );
    expect(add.flags).toEqual(["machine_not_added"]);
    expect(machinesOf("s2")).toEqual(["m1", "m2"]);
    expect(session("s2").ended_at).toBeNull();
  });

  it("still opens the new segment when nothing could be added, so the later Pausar/Terminar finds it", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["m1"] }, T0);
    const add = await apply("session.add_machines", { workerId: "w1", sessionId: "s2", activityId: "a1", machineIds: ["m4"] }, T0 + 5 * MIN);
    expect(add.flags).toEqual(["machine_not_added"]);
    expect(machinesOf("s2")).toEqual(["m1"]);
    const pause = await apply("session.pause", { workerId: "w1", sessionId: "s2" }, T0 + 20 * MIN);
    expect(pause.flags).toEqual([]);
    expect(session("s2")).toMatchObject({ end_reason: "paused" });
  });

  it("resuming and finishing a paused chain use every machine it ever had", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 2, machineIds: ["m1"] }, T0);
    await apply("session.add_machines", { workerId: "w1", sessionId: "s2", activityId: "a1", machineIds: ["m2"] }, T0 + 10 * MIN);
    await apply("session.pause", { workerId: "w1", sessionId: "s2" }, T0 + 20 * MIN);
    await apply("session.resume", { workerId: "w1", sessionId: "s3", activityId: "a1" }, T0 + 30 * MIN);
    expect(machinesOf("s3").sort()).toEqual(["m1", "m2"]);
    await apply("session.pause", { workerId: "w1", sessionId: "s3" }, T0 + 40 * MIN);
    await apply("activity.finish_paused", { workerId: "w1", activityId: "a1" }, T0 + 41 * MIN);
    expect(completion("m1", 2)).toBe(100);
    expect(completion("m2", 2)).toBe(100);
  });

  it("rejects adding to someone else's activity", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["m1"] }, T0);
    await expect(
      apply("session.add_machines", { workerId: "w2", sessionId: "s2", activityId: "a1", machineIds: ["m2"] }, T0 + MIN),
    ).rejects.toThrow("La actividad es de otro operario.");
  });
});

describe("server: regla del último operario, por máquina (fila 8)", () => {
  it("A runs [m1, m2] and B runs [m2]: A finishing closes m1 and leaves m2 for B", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "sa", activityId: "aa", stageId: 1, machineIds: ["m1", "m2"] }, T0);
    await apply("session.start_stage", { workerId: "w2", sessionId: "sb", activityId: "ab", stageId: 1, machineIds: ["m2"] }, T0 + MIN);

    await apply("session.finish", { workerId: "w1", sessionId: "sa" }, T0 + 30 * MIN);
    expect(completion("m1", 1)).toBe(100);
    expect(completion("m2", 1)).toBe(0);

    await apply("session.finish", { workerId: "w2", sessionId: "sb" }, T0 + 40 * MIN);
    expect(completion("m2", 1)).toBe(100);
  });

  it("each worker keeps their own full time on the shared machine (fila 7)", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "sa", activityId: "aa", stageId: 1, machineIds: ["m1"] }, T0);
    await apply("session.start_stage", { workerId: "w2", sessionId: "sb", activityId: "ab", stageId: 1, machineIds: ["m1"] }, T0);
    await apply("session.pause", { workerId: "w1", sessionId: "sa" }, T0 + 20 * MIN);
    // B sigue: A pausó, así que B es el último y su Terminar cierra la etapa.
    await apply("session.finish", { workerId: "w2", sessionId: "sb" }, T0 + 50 * MIN);
    expect(completion("m1", 1)).toBe(100);

    const byMachine = summarizeMachineLabor({ sessions: laborSessions(), workers: [], shift, holidays: [], now: new Date(T0 + 60 * MIN), hourlyCostFallback: 0 });
    expect(byMachine.get("m1")?.minutesByWorker).toEqual({ w1: 20, w2: 50 });
  });
});

describe("server: Registrar tiempo (D7)", () => {
  it("saves a closed manual session ending at the tap, marks the stage and is idempotent", async () => {
    const tap = T0 + 3 * 60 * MIN; // 13:00, después del almuerzo
    const first = await apply("session.manual", { workerId: "w1", machineId: "m1", stageId: 3, minutes: 90 }, tap, "manual-1");
    expect(first.flags).toEqual([]);
    expect(session("manual-1")).toMatchObject({
      activity_id: "manual-1",
      worker_id: "w1",
      kind: "stage",
      stage_id: 3,
      started_at: iso(tap - 90 * MIN),
      ended_at: iso(tap),
      end_reason: "completed",
      is_manual: true,
    });
    expect(machinesOf("manual-1")).toEqual(["m1"]);
    expect(completion("m1", 3)).toBe(100);

    await apply("session.manual", { workerId: "w1", machineId: "m1", stageId: 3, minutes: 90 }, tap, "manual-1");
    expect(sessions()).toHaveLength(1);
    expect(db.tables.stage_logs).toHaveLength(1);

    // 11:30–13:00 cruza el almuerzo (12:30–13:00): igual cuenta los 90 minutos completos.
    const summary = summarizeLabor({
      sessions: laborSessions(),
      workers: [{ id: "w1", fullName: "Ana", hourlyCostCop: 10_000 }],
      machines: [],
      stages: [],
      shift,
      holidays: [],
      range: { startIso: iso(T0 - 12 * 60 * MIN), endIso: iso(T0 + 12 * 60 * MIN) },
      now: new Date(tap),
      hourlyCostFallback: 0,
      estimateHours: () => 0,
    });
    expect(summary.byWorker.find((row) => row.workerId === "w1")?.registeredMinutes).toBeCloseTo(90);
  });

  it("keeps the time but leaves the stage open while another worker is still running it", async () => {
    await apply("session.start_stage", { workerId: "w2", sessionId: "sb", activityId: "ab", stageId: 1, machineIds: ["m1"] }, T0);
    await apply("session.manual", { workerId: "w1", machineId: "m1", stageId: 1, minutes: 30 }, T0 + 60 * MIN, "manual-2");
    expect(session("manual-2")).toMatchObject({ is_manual: true });
    expect(completion("m1", 1)).toBe(0);
  });

  it("is applied while the worker has a timer open: the open session stays as it was and the open-session index is not hit", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["m1"] }, T0);
    const openBefore = { ...session("s1") };
    const tap = T0 + 3 * 60 * MIN; // 13:00
    const { flags } = await apply("session.manual", { workerId: "w1", machineId: "m2", stageId: 2, minutes: 90 }, tap, "manual-open");
    expect(flags).toEqual([]);
    expect(session("s1")).toEqual(openBefore);
    expect(session("manual-open")).toMatchObject({ ended_at: iso(tap), is_manual: true });
    expect(sessions().filter((row) => row.worker_id === "w1" && row.ended_at === null).map((row) => row.id)).toEqual(["s1"]);
    expect(completion("m2", 2)).toBe(100);

    // Reportes: el cronómetro abierto recortado a la jornada (10:00–13:00 menos el almuerzo = 150)
    // más la sesión manual completa (90, aunque cruce el almuerzo). Se solapan y cuentan las dos.
    const summary = summarizeLabor({
      sessions: laborSessions(),
      workers: [{ id: "w1", fullName: "Ana", hourlyCostCop: 10_000 }],
      machines: [],
      stages: [],
      shift,
      holidays: [],
      range: { startIso: iso(T0 - 12 * 60 * MIN), endIso: iso(T0 + 12 * 60 * MIN) },
      now: new Date(tap),
      hourlyCostFallback: 0,
      estimateHours: () => 0,
    });
    expect(summary.byWorker.find((row) => row.workerId === "w1")?.registeredMinutes).toBeCloseTo(150 + 90);

    // Su Terminar después sigue funcionando sobre la sesión abierta.
    await apply("session.finish", { workerId: "w1", sessionId: "s1" }, tap + 10 * MIN);
    expect(session("s1")).toMatchObject({ end_reason: "completed" });
    expect(completion("m1", 1)).toBe(100);
  });

  it("leaves the stage open when the same worker's own timer runs it on that machine", async () => {
    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["m1", "m2"] }, T0);
    await apply("session.manual", { workerId: "w1", machineId: "m1", stageId: 1, minutes: 20 }, T0 + 30 * MIN, "manual-own");
    expect(session("manual-own")).toMatchObject({ is_manual: true });
    expect(completion("m1", 1)).toBe(0);
    expect(session("s1").ended_at).toBeNull();
  });

  it("keeps the time and flags it when the machine already left production", async () => {
    const { flags } = await apply("session.manual", { workerId: "w1", machineId: "m4", stageId: 1, minutes: 15 }, T0, "manual-3");
    expect(session("manual-3")).toMatchObject({ is_manual: true });
    expect(flags).toEqual(["machine_not_in_production", "stage_not_marked"]);
  });
});

describe("server: comandos viejos que pueden seguir en una bandeja", () => {
  it("still applies stage.set 100 and a start_other with several activities", async () => {
    await apply("stage.set", { workerId: "w1", machineId: "m1", stageId: 2, completion: 100 }, T0);
    expect(completion("m1", 2)).toBe(100);

    await apply(
      "session.start_other",
      { workerId: "w1", sessionId: "so", activityId: "ao", activityTypeIds: ["t5s", "tfix"], machineIds: [] },
      T0 + MIN,
    );
    expect(db.tables.work_session_activity_types.map((link) => link.activity_type_id)).toEqual(["t5s", "tfix"]);
  });
});

describe("server: el tornero trabaja máquinas en previos", () => {
  it("saves the time without flags and marks the stage; the machine stays in previos", async () => {
    const start = await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 1, machineIds: ["p1"] }, T0);
    expect(start.flags).toEqual([]);
    const finish = await apply("session.finish", { workerId: "w1", sessionId: "s1" }, T0 + 30 * MIN);
    expect(finish.flags).toEqual([]);
    expect(completion("p1", 1)).toBe(100);
    expect(db.tables.machines.find((row) => row.id === "p1")?.status).toBe("pending");
  });

  it("Registrar tiempo, stage.set and Agregar máquina accept previos", async () => {
    const manual = await apply("session.manual", { workerId: "w1", machineId: "p1", stageId: 2, minutes: 30 }, T0, "manual-p1");
    expect(manual.flags).toEqual([]);
    expect(completion("p1", 2)).toBe(100);

    const set = await apply("stage.set", { workerId: "w1", machineId: "p1", stageId: 2, completion: 0 }, T0 + 10 * MIN);
    expect(set.flags).toEqual([]);
    expect(completion("p1", 2)).toBe(0);

    await apply("session.start_stage", { workerId: "w1", sessionId: "s1", activityId: "a1", stageId: 3, machineIds: ["m1"] }, T0 + 20 * MIN);
    const add = await apply("session.add_machines", { workerId: "w1", sessionId: "s2", activityId: "a1", machineIds: ["p1"] }, T0 + 30 * MIN);
    expect(add.flags).toEqual([]);
    expect(machinesOf("s2")).toEqual(["m1", "p1"]);
  });

  it("marking every stage of a previo leaves it in previos", async () => {
    for (const stageId of [1, 2, 3]) {
      await apply("stage.set", { workerId: "w1", machineId: "p1", stageId, completion: 100 }, T0 + stageId * MIN);
    }
    expect(db.tables.machines.find((row) => row.id === "p1")?.status).toBe("pending");
  });
});
