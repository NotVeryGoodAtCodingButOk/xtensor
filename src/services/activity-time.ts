import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeMachineLine, type MachineLine } from "@/lib/machine-lines";
import { chunked } from "@/services/batching";
import { DEFAULT_STAGES } from "@/services/calculations";
import { getLaborDashboard, type LaborRange } from "@/services/labor-dashboard";
import type { LaborByActivityType, LaborByMachine } from "@/services/labor-time";

// Estadísticas → Tiempos por actividad: cuánto tiempo se va en cada actividad
// de producción (las 8 etapas + los extras que son trabajo de taller), en
// general y por tipo de máquina. Sale del mismo summarizeLabor que Horas-hombre
// (recortado a la jornada, repartido entre máquinas), así que cuadra con él.

export type ActivityTimeView = "general" | "musculacion" | "bioparques" | "parques-infantiles" | "mantenimientos";

export const ACTIVITY_TIME_VIEWS: Array<{ key: ActivityTimeView; label: string; line: MachineLine | null }> = [
  { key: "general", label: "General", line: null },
  { key: "musculacion", label: "Musculación", line: "musculacion" },
  { key: "bioparques", label: "Bioparques", line: "bioparques" },
  { key: "parques-infantiles", label: "Parques infantiles", line: "parques_infantiles" },
  { key: "mantenimientos", label: "Mantenimientos", line: "Mantenimiento" },
];

export function resolveActivityTimeView(value: string | undefined): ActivityTimeView {
  return ACTIVITY_TIME_VIEWS.find((view) => view.key === value)?.key ?? "general";
}

/**
 * Extras que son trabajo de taller. Orden y aseo, instalación, cargar camión o
 * garantías no son «cuánto nos demoramos produciendo» y se quedan fuera.
 * Por nombre normalizado: el catálogo de extras se edita desde Configuración.
 */
// Prearmado y Torno ya no son extras: su tiempo pasó a Material y Torno (0043).
const PRODUCTION_EXTRA_NAMES = new Set(["corte", "pulido", "lavado"]);

export function isProductionExtra(name: string): boolean {
  return PRODUCTION_EXTRA_NAMES.has(normalizeName(name));
}

export type ActivityTimeRow = {
  key: string;
  kind: "stage" | "extra";
  /** Solo en etapas: para el color. */
  stageId: number | null;
  name: string;
  minutes: number;
  /** Parte de `minutes` marcada como reproceso (solo etapas). */
  reprocessMinutes: number;
  /** Sobre el total de la vista; null si no hay tiempo. */
  pct: number | null;
};

export type ActivityTimeReport = {
  view: ActivityTimeView;
  rows: ActivityTimeRow[];
  totalMinutes: number;
  /** Máquinas con tiempo de etapas en la vista. */
  machineCount: number;
  /** Solo en General: horas de etapas en máquinas de «otros»/«accesorios», sin tipo para desglosar. */
  unassignedLineMinutes: number;
};

const ORDERED_STAGES = [...DEFAULT_STAGES].sort((a, b) => a.displayOrder - b.displayOrder);
const VIEW_LINES = new Set(ACTIVITY_TIME_VIEWS.map((view) => view.line).filter(Boolean));

/**
 * Pura: arma la tabla de una vista. Las etapas salen en orden de proceso; los
 * extras (solo en General, porque nunca se registran con máquina) de mayor a
 * menor. Filas en cero se omiten.
 */
export function buildActivityTimeReport(input: {
  view: ActivityTimeView;
  byMachine: Array<Pick<LaborByMachine, "machineId" | "minutesByStage" | "reprocessMinutes">>;
  /** Minutos de reproceso por máquina y etapa (el resumen por máquina solo trae el total). */
  reprocessByMachineStage?: Map<string, Record<number, number>>;
  byActivityType: Array<Pick<LaborByActivityType, "activityTypeId" | "name" | "minutes">>;
  /** Tiempo de etapa sin máquina (extras migrados a etapa): solo entra en General. */
  stageMinutesWithoutMachine?: Record<number, number>;
  machineLines: Map<string, MachineLine>;
}): ActivityTimeReport {
  const line = ACTIVITY_TIME_VIEWS.find((view) => view.key === input.view)?.line ?? null;
  const stageMinutes = new Map<number, number>();
  const stageReprocess = new Map<number, number>();
  let machineCount = 0;
  let unassignedLineMinutes = 0;

  for (const machine of input.byMachine) {
    const machineLine = input.machineLines.get(machine.machineId) ?? "otros";
    const machineTotal = Object.values(machine.minutesByStage).reduce((sum, minutes) => sum + minutes, 0);
    if (machineTotal <= 0) continue;
    if (line === null && !VIEW_LINES.has(machineLine)) unassignedLineMinutes += machineTotal;
    if (line !== null && machineLine !== line) continue;

    machineCount += 1;
    const reprocess = input.reprocessByMachineStage?.get(machine.machineId) ?? {};
    for (const [stageId, minutes] of Object.entries(machine.minutesByStage)) {
      const id = Number(stageId);
      stageMinutes.set(id, (stageMinutes.get(id) ?? 0) + minutes);
      stageReprocess.set(id, (stageReprocess.get(id) ?? 0) + (reprocess[id] ?? 0));
    }
  }

  if (line === null) {
    for (const [stageId, minutes] of Object.entries(input.stageMinutesWithoutMachine ?? {})) {
      const id = Number(stageId);
      stageMinutes.set(id, (stageMinutes.get(id) ?? 0) + minutes);
    }
  }

  const rows: ActivityTimeRow[] = ORDERED_STAGES.map((stage) => ({
    key: `etapa-${stage.id}`,
    kind: "stage" as const,
    stageId: stage.id,
    name: stage.name,
    minutes: stageMinutes.get(stage.id) ?? 0,
    reprocessMinutes: stageReprocess.get(stage.id) ?? 0,
    pct: null,
  }));

  if (line === null) {
    rows.push(
      ...input.byActivityType
        .filter((activity) => isProductionExtra(activity.name))
        .sort((a, b) => b.minutes - a.minutes)
        .map((activity) => ({
          key: `extra-${activity.activityTypeId}`,
          kind: "extra" as const,
          stageId: null,
          name: activity.name,
          minutes: activity.minutes,
          reprocessMinutes: 0,
          pct: null,
        })),
    );
  }

  const visible = rows.filter((row) => row.minutes > 0);
  const totalMinutes = visible.reduce((sum, row) => sum + row.minutes, 0);
  for (const row of visible) row.pct = totalMinutes > 0 ? (row.minutes / totalMinutes) * 100 : null;

  return { view: input.view, rows: visible, totalMinutes, machineCount, unassignedLineMinutes };
}

export async function getActivityTimeReport(range: LaborRange, view: ActivityTimeView) {
  const dashboard = await getLaborDashboard(range);
  const { summary } = dashboard;
  const machineIds = summary.byMachine.map((machine) => machine.machineId);
  const machineLines = machineIds.length > 0 ? await fetchMachineLines(machineIds) : new Map<string, MachineLine>();

  // Reproceso por máquina y etapa, desde las sesiones del resumen (ya
  // recortadas y repartidas): el resumen por máquina solo trae el total.
  const reprocessByMachineStage = new Map<string, Record<number, number>>();
  for (const entry of summary.byWorkerMachine) {
    if (!entry.isReprocess) continue;
    const stages = reprocessByMachineStage.get(entry.machineId) ?? {};
    stages[entry.stageId] = (stages[entry.stageId] ?? 0) + entry.minutes;
    reprocessByMachineStage.set(entry.machineId, stages);
  }

  return {
    range: dashboard.range,
    report: buildActivityTimeReport({
      view,
      byMachine: summary.byMachine,
      reprocessByMachineStage,
      byActivityType: summary.byActivityType,
      stageMinutesWithoutMachine: summary.stageMinutesWithoutMachine,
      machineLines,
    }),
  };
}

async function fetchMachineLines(machineIds: string[]): Promise<Map<string, MachineLine>> {
  const supabase = createSupabaseAdminClient();
  const pages = await Promise.all(
    chunked(machineIds).map(async (chunk) => {
      const { data, error } = await supabase
        .from("machines")
        .select("id, line_override, equipment_catalog(line)")
        .in("id", chunk);
      if (error) throw new Error(`No se pudieron cargar las líneas de las máquinas: ${error.message}`);
      return (data ?? []) as unknown as Array<{
        id: string;
        line_override: string | null;
        equipment_catalog: { line: string | null } | null;
      }>;
    }),
  );

  return new Map(
    pages.flat().map((row) => [row.id, normalizeMachineLine(row.line_override ?? row.equipment_catalog?.line)]),
  );
}

function normalizeName(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}
