/**
 * Base de datos en memoria con lo justo de PostgREST que usa
 * src/services/floor-sync/apply.ts: select (con work_session_machines
 * incrustado, también !inner), filtros eq/neq/is/in/gt/gte/lt, order, limit,
 * maybeSingle/single, update y upsert con ignoreDuplicates. Respeta las reglas
 * de la tabla work_sessions que importan aquí: una sola sesión abierta por
 * operario y fin ≥ inicio.
 */

export type Row = Record<string, unknown>;

export type FakeTables = {
  workers: Row[];
  stages: Row[];
  machines: Row[];
  machine_stages: Row[];
  stage_logs: Row[];
  work_sessions: Row[];
  work_session_machines: Row[];
  work_session_activity_types: Row[];
  activity_types: Row[];
};

const CONFLICT_KEYS: Record<string, string[]> = {
  work_sessions: ["id"],
  work_session_machines: ["session_id", "machine_id"],
  work_session_activity_types: ["session_id", "activity_type_id"],
};

export function emptyTables(): FakeTables {
  return {
    workers: [],
    stages: [],
    machines: [],
    machine_stages: [],
    stage_logs: [],
    work_sessions: [],
    work_session_machines: [],
    work_session_activity_types: [],
    activity_types: [],
  };
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === "string" && typeof b === "string") {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb) && /^\d{4}-/.test(a) && /^\d{4}-/.test(b)) return ta - tb;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return Number(a) - Number(b);
}

type Filter = { column: string; test: (value: unknown) => boolean };

export function createFakeSupabase(tables: FakeTables) {
  function checkSessions() {
    const open = new Set<string>();
    for (const session of tables.work_sessions) {
      if (session.ended_at === null || session.ended_at === undefined) {
        if (open.has(session.worker_id as string)) {
          return "duplicate key value violates unique constraint \"work_sessions_one_open_per_worker\"";
        }
        open.add(session.worker_id as string);
      } else if (compare(session.ended_at, session.started_at) < 0) {
        return "new row violates check constraint \"work_sessions_end_check\"";
      }
    }
    return null;
  }

  function from(table: keyof FakeTables) {
    let op: "select" | "update" | "upsert" = "select";
    let selectStr = "*";
    let returning = false;
    let patch: Row = {};
    let upsertRows: Row[] = [];
    let ignoreDuplicates = false;
    let mode: "many" | "maybe" | "single" = "many";
    let limitN: number | null = null;
    let order: { column: string; ascending: boolean } | null = null;
    const filters: Filter[] = [];

    const embedMachines = () => /work_session_machines/.test(selectStr);
    const innerMachines = () => /work_session_machines!inner/.test(selectStr);

    function run(): { data: unknown; error: { message: string } | null } {
      const rows = tables[table];

      if (op === "upsert") {
        const keys = CONFLICT_KEYS[table] ?? ["id"];
        const inserted: Row[] = [];
        for (const row of upsertRows) {
          const existing = rows.find((candidate) => keys.every((key) => candidate[key] === row[key]));
          if (existing) {
            if (!ignoreDuplicates) Object.assign(existing, row);
            continue;
          }
          const full =
            table === "work_sessions"
              ? { ended_at: null, end_reason: null, is_manual: false, note: null, created_at: new Date().toISOString(), ...row }
              : { ...row };
          rows.push(full);
          inserted.push(full);
        }
        const violation = table === "work_sessions" ? checkSessions() : null;
        if (violation) {
          for (const row of inserted) rows.splice(rows.indexOf(row), 1);
          return { data: null, error: { message: violation } };
        }
        return { data: returning ? inserted.map((row) => ({ ...row })) : null, error: null };
      }

      const plainFilters = filters.filter((filter) => !filter.column.includes("."));
      const embedFilters = filters.filter((filter) => filter.column.startsWith("work_session_machines."));
      let matched = rows.filter((row) => plainFilters.every((filter) => filter.test(row[filter.column])));

      if (op === "update") {
        const before = matched.map((row) => ({ ...row }));
        for (const row of matched) Object.assign(row, patch);
        const violation = table === "work_sessions" ? checkSessions() : null;
        if (violation) {
          matched.forEach((row, index) => Object.assign(row, before[index]));
          return { data: null, error: { message: violation } };
        }
        return { data: returning ? matched.map((row) => ({ ...row })) : null, error: null };
      }

      let result: Row[] = matched.map((row) => ({ ...row }));
      if (table === "work_sessions" && embedMachines()) {
        result = result
          .map((row) => ({
            ...row,
            work_session_machines: tables.work_session_machines
              .filter((link) => link.session_id === row.id)
              .filter((link) =>
                embedFilters.every((filter) => filter.test(link[filter.column.slice("work_session_machines.".length)])),
              )
              .map((link) => ({ machine_id: link.machine_id })),
          }))
          .filter((row) => !innerMachines() || (row.work_session_machines as Row[]).length > 0);
      }
      if (order) {
        const { column, ascending } = order;
        result.sort((a, b) => compare(a[column], b[column]) * (ascending ? 1 : -1));
      }
      if (limitN !== null) result = result.slice(0, limitN);
      matched = result;

      if (mode === "maybe") return { data: matched[0] ?? null, error: null };
      if (mode === "single") {
        return matched.length === 1
          ? { data: matched[0], error: null }
          : { data: null, error: { message: `single: ${matched.length} filas` } };
      }
      return { data: matched, error: null };
    }

    const builder = {
      select(columns = "*") {
        if (op !== "select") returning = true;
        selectStr = columns;
        return builder;
      },
      update(value: Row) {
        op = "update";
        patch = value;
        return builder;
      },
      upsert(value: Row | Row[], options: { ignoreDuplicates?: boolean } = {}) {
        op = "upsert";
        upsertRows = Array.isArray(value) ? value : [value];
        ignoreDuplicates = Boolean(options.ignoreDuplicates);
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push({ column, test: (actual) => actual === value });
        return builder;
      },
      neq(column: string, value: unknown) {
        filters.push({ column, test: (actual) => actual !== value });
        return builder;
      },
      is(column: string, value: null) {
        filters.push({ column, test: (actual) => (actual ?? null) === value });
        return builder;
      },
      in(column: string, values: unknown[]) {
        filters.push({ column, test: (actual) => values.includes(actual) });
        return builder;
      },
      gt(column: string, value: unknown) {
        filters.push({ column, test: (actual) => compare(actual, value) > 0 });
        return builder;
      },
      gte(column: string, value: unknown) {
        filters.push({ column, test: (actual) => compare(actual, value) >= 0 });
        return builder;
      },
      lt(column: string, value: unknown) {
        filters.push({ column, test: (actual) => compare(actual, value) < 0 });
        return builder;
      },
      order(column: string, options: { ascending?: boolean } = {}) {
        order = { column, ascending: options.ascending !== false };
        return builder;
      },
      limit(count: number) {
        limitN = count;
        return builder;
      },
      maybeSingle() {
        mode = "maybe";
        return builder;
      },
      single() {
        mode = "single";
        return builder;
      },
      then<T>(resolve: (value: { data: unknown; error: { message: string } | null }) => T, reject?: (reason: unknown) => T) {
        try {
          return Promise.resolve(resolve(run()));
        } catch (error) {
          return reject ? Promise.resolve(reject(error)) : Promise.reject(error);
        }
      },
    };
    return builder;
  }

  return { from };
}

/**
 * Lo que hace updateStageProgress (services/stages.ts) con lo que importa en
 * estas pruebas: cambia el avance, deja la bitácora (una por comando y
 * máquina) y pasa la máquina a terminada si ya no le queda nada.
 */
export function fakeUpdateStageProgress(
  tables: FakeTables,
  input: { machineId: string; stageId: number; completion: number; workerId: string; at?: Date; commandId?: string },
) {
  const stage = tables.machine_stages.find((row) => row.machine_id === input.machineId && row.stage_id === input.stageId);
  if (!stage) throw new Error("No se pudo cargar la etapa");
  if (stage.completion === input.completion) return { stage, log: null, revert: null };
  if (input.commandId && tables.stage_logs.some((log) => log.command_id === input.commandId && log.machine_id === input.machineId)) {
    return { stage, log: null, revert: null };
  }
  stage.completion = input.completion;
  const log = {
    id: `log-${tables.stage_logs.length + 1}`,
    machine_id: input.machineId,
    stage_id: input.stageId,
    new_completion: input.completion,
    worker_id: input.workerId,
    command_id: input.commandId ?? null,
    is_undone: false,
    is_reprocess: false,
    created_at: (input.at ?? new Date()).toISOString(),
  };
  tables.stage_logs.push(log);

  const machine = tables.machines.find((row) => row.id === input.machineId);
  const all = tables.machine_stages.filter((row) => row.machine_id === input.machineId);
  // Como updateStageProgress: solo producción pasa a terminada (previos se queda en previos).
  if (machine && machine.status === "in_production" && all.every((row) => row.completion === 100)) machine.status = "finished";
  return { stage, log, revert: null };
}
