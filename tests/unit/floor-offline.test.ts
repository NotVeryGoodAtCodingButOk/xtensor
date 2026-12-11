import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFloorClient, type FloorStorage } from "@/lib/floor/client";
import type { FloorCommand, FloorCommandOutcome, FloorSyncRequest, FloorSyncResponse } from "@/lib/floor/commands";
import { openActivityOf } from "@/lib/floor/state";
import type { FloorSnapshot } from "@/lib/floor/types";
import { applyFloorCommand } from "@/services/floor-sync/apply";
import { processFloorBatch, type ClaimResult } from "@/services/floor-sync/process";
import { parseFloorCommand } from "@/services/floor-sync/schema";
import { emptyTables, fakeUpdateStageProgress, type FakeTables } from "./helpers/fake-floor-db";

/**
 * Fila 32 (sin conexión): el iPad registra todo sin red (iniciar, agregar
 * máquina, terminar, registrar tiempo), lo guarda en la bandeja, sobrevive a
 * una recarga y, al volver la red, lo envía por la misma cadena que la ruta
 * POST /planta/api/piso/sync (validación → orden/una sola vez → aplicador).
 * Si la respuesta se pierde, el reenvío no duplica nada.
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
    for (const machineId of input.machineIds) fakeUpdateStageProgress(db.tables, { ...input, machineId, completion: 100 });
    return { finishedMachineIds: [] };
  },
}));
vi.mock("@/services/previos", () => ({ toggleMachinePrevio: async () => undefined }));

const MIN = 60_000;
const T0 = new Date("2026-12-10T10:00:00-05:00").getTime();
const W1 = randomUUID();
const M1 = randomUUID();
const M2 = randomUUID();

function memoryStorage(): FloorStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function snapshot(): FloorSnapshot {
  const stages = { 1: { completion: 0 as const, lastDoneAt: null, lastIsReprocess: false }, 2: { completion: 0 as const, lastDoneAt: null, lastIsReprocess: false } };
  const machine = (id: string, serial: number) => ({
    id, serial, code: "X", name: `Máquina ${serial}`, client: "Cliente", city: null, color: null,
    status: "in_production" as const, order: serial, stages: structuredClone(stages),
  });
  return {
    version: 1,
    serverTime: T0 - MIN,
    workers: [{ id: W1, name: "Ana", role: "Armadora", color: null }],
    stages: [{ id: 1, name: "Armar" }, { id: 2, name: "Pulir" }],
    machines: [machine(M1, 101), machine(M2, 102)],
    activityMachines: [],
    activityTypes: [],
    activities: [],
    previoRows: [],
  };
}

/** Servidor: la misma cadena que la ruta de sincronización, con floor_commands en memoria. */
function fakeServer(now: () => number) {
  const claims = new Map<string, { status: string; outcome?: FloorCommandOutcome; occurredAt: Date; flags: string[] }>();
  let online = false;
  let loseNextResponse = false;
  let applyCount = 0;

  async function handle(url: string, init: RequestInit): Promise<Response> {
    if (!online) throw new TypeError("Load failed");
    if (!url.endsWith("/sync")) {
      return new Response(JSON.stringify(snapshot()), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    const body = JSON.parse(String(init.body)) as FloorSyncRequest;
    const commands: FloorCommand[] = [];
    for (const raw of body.commands) {
      const parsed = parseFloorCommand(raw);
      if (!parsed.ok) throw new Error(`comando inválido: ${JSON.stringify(raw)}`);
      commands.push(parsed.command);
    }
    const outcomes = await processFloorBatch(
      { deviceId: body.deviceId, sentAt: body.sentAt, commands },
      {
        now: () => new Date(now()),
        async claim(input): Promise<ClaimResult> {
          const row = claims.get(input.command.id);
          if (row && row.status !== "processing") return { kind: "done", outcome: row.outcome! };
          claims.set(input.command.id, { status: "processing", occurredAt: input.occurredAt, flags: input.flags });
          return { kind: "claimed", occurredAt: input.occurredAt, flags: input.flags, attempts: 0 };
        },
        async apply(context) {
          applyCount += 1;
          await applyFloorCommand(context);
        },
        async finish(id, outcome) {
          Object.assign(claims.get(id)!, { status: outcome.status, outcome });
        },
        async release() {},
      },
    );
    if (loseNextResponse) {
      loseNextResponse = false;
      throw new TypeError("La respuesta se perdió");
    }
    const response: FloorSyncResponse = { serverTime: now(), outcomes };
    return new Response(JSON.stringify(response), { status: 200, headers: { "Content-Type": "application/json" } });
  }

  return {
    handle,
    setOnline: (value: boolean) => void (online = value),
    loseNextResponse: () => void (loseNextResponse = true),
    applyCount: () => applyCount,
  };
}

beforeEach(() => {
  const tables = emptyTables();
  tables.workers = [{ id: W1 }];
  tables.stages = [{ id: 1 }, { id: 2 }];
  tables.machines = [{ id: M1, status: "in_production" }, { id: M2, status: "in_production" }];
  for (const machine of [M1, M2]) {
    for (const stageId of [1, 2]) tables.machine_stages.push({ machine_id: machine, stage_id: stageId, completion: 0 });
  }
  db.tables = tables;
});

describe("planta sin conexión → sincronizar → reenviar (fila 32)", () => {
  it("queues the new commands offline, survives a reload, syncs once and a resend duplicates nothing", async () => {
    let clock = T0;
    const now = () => clock;
    const server = fakeServer(now);
    const storage = memoryStorage();
    const options = { storage, now, randomId: () => randomUUID(), fetch: server.handle as unknown as typeof fetch };

    // Primera conexión: baja el snapshot. Luego se cae la red.
    server.setOnline(true);
    const ipad = createFloorClient(options);
    ipad.load();
    await ipad.refreshSnapshot();
    server.setOnline(false);
    ipad.selectWorker(W1);

    const activityId = randomUUID();
    const firstSegment = randomUUID();
    const secondSegment = randomUUID();
    expect(ipad.dispatch({ type: "session.start_stage", payload: { workerId: W1, sessionId: firstSegment, activityId, stageId: 1, machineIds: [M1] } }).ok).toBe(true);
    clock += 30 * MIN;
    expect(ipad.dispatch({ type: "session.add_machines", payload: { workerId: W1, sessionId: secondSegment, activityId, machineIds: [M2] } }).ok).toBe(true);
    expect(openActivityOf(ipad.getState().floor!, W1)?.machineIds).toEqual([M1, M2]);
    clock += 60 * MIN;
    expect(ipad.dispatch({ type: "session.finish", payload: { workerId: W1, sessionId: secondSegment } }).ok).toBe(true);
    clock += MIN;
    const manual = ipad.dispatch({ type: "session.manual", payload: { workerId: W1, machineId: M1, stageId: 2, minutes: 45 } });
    expect(manual.ok).toBe(true);

    await ipad.syncNow();
    expect(ipad.getState().online).toBe(false);
    expect(ipad.getState().pendingCount).toBe(4);
    expect(db.tables.work_sessions).toHaveLength(0);

    // Recarga del iPad sin red: la bandeja sigue y la pantalla también.
    const reloaded = createFloorClient(options);
    reloaded.load();
    expect(reloaded.getState().pendingCount).toBe(4);
    expect(reloaded.getState().floor?.machines[M1].stages[1].completion).toBe(100);
    expect(reloaded.getState().floor?.machines[M2].stages[1].completion).toBe(100);
    expect(reloaded.getState().floor?.machines[M1].stages[2].completion).toBe(100);

    // Vuelve la red, pero la respuesta del primer envío se pierde: el servidor ya aplicó todo.
    server.setOnline(true);
    server.loseNextResponse();
    clock += 5 * MIN;
    await reloaded.syncNow();
    expect(reloaded.getState().pendingCount).toBe(4);
    expect(server.applyCount()).toBe(4);
    const afterFirst = JSON.stringify(db.tables);

    // Reenvío: el servidor devuelve lo guardado sin aplicar nada otra vez.
    await reloaded.syncNow();
    expect(reloaded.getState().pendingCount).toBe(0);
    expect(server.applyCount()).toBe(4);
    expect(JSON.stringify(db.tables)).toBe(afterFirst);

    // Lo que quedó: dos tramos de la actividad (con la hora real de cada toque) y la sesión manual.
    const sessions = db.tables.work_sessions;
    expect(sessions).toHaveLength(3);
    expect(sessions.find((row) => row.id === firstSegment)).toMatchObject({
      started_at: new Date(T0).toISOString(),
      ended_at: new Date(T0 + 30 * MIN).toISOString(),
    });
    expect(sessions.find((row) => row.id === secondSegment)).toMatchObject({
      started_at: new Date(T0 + 30 * MIN).toISOString(),
      ended_at: new Date(T0 + 90 * MIN).toISOString(),
      end_reason: "completed",
    });
    expect(sessions.find((row) => row.is_manual)).toMatchObject({
      started_at: new Date(T0 + 91 * MIN - 45 * MIN).toISOString(),
      ended_at: new Date(T0 + 91 * MIN).toISOString(),
    });
    expect(db.tables.stage_logs.map((log) => [log.machine_id, log.stage_id])).toEqual([
      [M1, 1],
      [M2, 1],
      [M1, 2],
    ]);
  });
});
