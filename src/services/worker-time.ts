import { DEFAULT_STAGES } from "@/services/calculations";
import { getLaborDashboard, type LaborRange } from "@/services/labor-dashboard";
import { effectiveWorkedMsByDay } from "@/lib/shift-time";
import { type FactoryShift, type HolidaySet, type LaborSummary } from "@/services/labor-time";

// Estadísticas → Tiempos operarios: en qué se le fue el tiempo a cada operario
// dentro de un rango (horas por etapa + actividades sin etapa). Sale del mismo
// resumen que Horas-hombre, así que las cifras cuadran con esa pestaña.

/** Menos de un minuto = toques de prueba, no trabajo: no se grafica. */
const MIN_VISIBLE_HOURS = 1 / 60;

export type WorkerTimeStage = {
  stageId: number;
  stageName: string;
  /** Incluye reproceso. */
  hours: number;
  reprocessHours: number;
};

export type WorkerTimeActivity = {
  activityTypeId: string;
  name: string;
  hours: number;
};

export type WorkerTimeRow = {
  workerId: string;
  fullName: string;
  /** Etapas + actividades = horas registradas con cronómetro en el rango. */
  totalHours: number;
  byStage: WorkerTimeStage[];
  activityHours: number;
  /** Mayor a menor. */
  activities: WorkerTimeActivity[];
  /**
   * Horas que el operario podía registrar en el rango, de su inicio hasta
   * ahora (y desde que se creó): jornada neta de pausas, sin festivos ni días
   * libres, más lo que se le alargó y menos lo que se le recortó (permisos,
   * incapacidades, "No vino"). Es el 100% de la barra.
   */
  referenceHours: number;
};

export type WorkerTimeReport = {
  range: LaborRange;
  workers: WorkerTimeRow[];
};

export async function getWorkerTimeReport(range: LaborRange): Promise<WorkerTimeReport> {
  const dashboard = await getLaborDashboard(range);
  const now = new Date();
  const rows = buildWorkerTimeRows(dashboard.summary).map((row) => ({
    ...row,
    referenceHours:
      availableMinutesInRange(range, now, dashboard.shift, dashboard.holidays, row.workerId, dashboard.workerCreatedAt[row.workerId]) / 60,
  }));
  return { range, workers: rows };
}

/**
 * Minutos que un operario podía trabajar en el rango: de max(inicio, creación)
 * a min(fin, ahora), según la jornada de planta (pausas, festivos, sábado) y
 * los ajustes de `shift.extensions` (alargar suma, recortar resta desde el
 * cierre; el del operario, incluso 0 = "No extender", gana al de la planta).
 */
export function availableMinutesInRange(
  range: Pick<LaborRange, "startIso" | "endIso">,
  now: Date,
  shift: FactoryShift,
  holidays: HolidaySet,
  workerId: string,
  workerCreatedAt?: string | null,
): number {
  const startMs = Math.max(
    new Date(range.startIso).getTime(),
    workerCreatedAt ? new Date(workerCreatedAt).getTime() : Number.NEGATIVE_INFINITY,
  );
  const endMs = Math.min(new Date(range.endIso).getTime(), now.getTime());
  if (!(endMs > startMs)) return 0;
  const holidaySet = holidays instanceof Set ? holidays : new Set(holidays.map((holiday) => holiday.date));
  let ms = 0;
  for (const dayMs of effectiveWorkedMsByDay(startMs, endMs, shift, holidaySet, workerId, "available").values()) ms += dayMs;
  return ms / 60_000;
}

/** Una fila por operario con al menos un minuto registrado, de más a menos horas. */
export function buildWorkerTimeRows(
  summary: Pick<LaborSummary, "byWorker" | "byWorkerMachine" | "byWorkerActivityType">,
): Array<Omit<WorkerTimeRow, "referenceHours">> {
  const orderedStages = [...DEFAULT_STAGES].sort((a, b) => a.displayOrder - b.displayOrder);

  return summary.byWorker
    .map((worker) => {
      const stageMinutes = new Map<number, number>();
      const reprocessMinutes = new Map<number, number>();
      for (const entry of summary.byWorkerMachine) {
        if (entry.workerId !== worker.workerId) continue;
        stageMinutes.set(entry.stageId, (stageMinutes.get(entry.stageId) ?? 0) + entry.minutes);
        if (entry.isReprocess) {
          reprocessMinutes.set(entry.stageId, (reprocessMinutes.get(entry.stageId) ?? 0) + entry.minutes);
        }
      }

      const byStage = orderedStages.map((stage) => ({
        stageId: stage.id,
        stageName: stage.name,
        hours: (stageMinutes.get(stage.id) ?? 0) / 60,
        reprocessHours: (reprocessMinutes.get(stage.id) ?? 0) / 60,
      }));

      const activities = summary.byWorkerActivityType
        .filter((entry) => entry.workerId === worker.workerId && entry.minutes > 0)
        .map((entry) => ({ activityTypeId: entry.activityTypeId, name: entry.name, hours: entry.minutes / 60 }))
        .sort((a, b) => b.hours - a.hours);
      const activityHours = activities.reduce((sum, activity) => sum + activity.hours, 0);

      return {
        workerId: worker.workerId,
        fullName: worker.fullName,
        totalHours: byStage.reduce((sum, stage) => sum + stage.hours, 0) + activityHours,
        byStage,
        activityHours,
        activities,
      };
    })
    .filter((row) => row.totalHours >= MIN_VISIBLE_HOURS)
    .sort((a, b) => b.totalHours - a.totalHours);
}
