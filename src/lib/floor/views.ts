/**
 * Formas que pintan los componentes de planta, derivadas del estado proyectado
 * (state.ts). Puras: sin React.
 */
import { describeOpenSession } from "@/lib/work-session-ui";
import {
  activityTypeNames,
  closedSegmentsMs,
  machinesToAdd,
  openActivityOf,
  otherActiveOnStage,
  pausedActivitiesOf,
  stageName,
  type FloorState,
} from "@/lib/floor/state";
import type { FloorTimeCalendar } from "@/lib/floor/timer";
import type { FloorActivity } from "@/lib/floor/types";

export type FloorSessionMachine = { id: string; serialNumber: number };

/** Máquina que se puede sumar al cronómetro que corre («Agregar máquina»). */
export type FloorAddableMachine = { id: string; serialNumber: number; name: string; client: string };

/** La sesión abierta del operario, como la pinta la barra "En curso" y la tarjeta de etapa. */
export type FloorSessionView = {
  /** Tramo abierto: es el que se pausa o termina. */
  id: string;
  activityId: string;
  kind: "stage" | "other";
  stageId: number | null;
  stageName: string | null;
  activityTypes: Array<{ id: string; name: string }>;
  note: string | null;
  isReprocess: boolean;
  /** ISO del inicio del tramo abierto (reloj del iPad). */
  startedAt: string;
  /** Tiempo efectivo de los tramos anteriores (antes de pausar), recortado a la jornada. */
  accumulatedMs: number;
  machines: FloorSessionMachine[];
  workerId: string;
  /** Jornada para que el cronómetro se congele en pausas y fuera de turno (null = reloj corrido). */
  calendar: FloorTimeCalendar | null;
  /** En producción, con la misma etapa pendiente y fuera del cronómetro (vacío si no es una etapa). */
  addableMachines: FloorAddableMachine[];
};

export type FloorPausedView = {
  activityId: string;
  stageId: number;
  stageName: string | null;
  accumulatedMs: number;
  machines: FloorSessionMachine[];
};

export function openSessionView(state: FloorState, workerId: string): FloorSessionView | null {
  const activity = openActivityOf(state, workerId);
  const open = activity?.segments.find((segment) => segment.endedAt === null);
  if (!activity || !open) return null;

  return {
    id: open.id,
    activityId: activity.activityId,
    kind: activity.kind,
    stageId: activity.stageId,
    stageName: stageName(state, activity.stageId),
    activityTypes: activity.activityTypeIds
      .map((id) => ({ id, name: state.activityTypes.find((type) => type.id === id)?.name ?? "Actividad" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    note: activity.note,
    isReprocess: activity.isReprocess,
    startedAt: new Date(open.startedAt).toISOString(),
    accumulatedMs: closedSegmentsMs(activity, state.timeCalendar),
    machines: sessionMachines(activity),
    workerId: activity.workerId,
    calendar: state.timeCalendar,
    addableMachines: machinesToAdd(state, activity).map((machine) => ({
      id: machine.id,
      serialNumber: machine.serial,
      name: machine.name,
      client: machine.client,
    })),
  };
}

export function pausedViews(state: FloorState, workerId: string): FloorPausedView[] {
  return pausedActivitiesOf(state, workerId).map((activity) => ({
    activityId: activity.activityId,
    stageId: activity.stageId as number,
    stageName: stageName(state, activity.stageId),
    accumulatedMs: closedSegmentsMs(activity, state.timeCalendar),
    machines: sessionMachines(activity),
  }));
}

/** "En curso: Pulir · #12" por operario, para el selector. */
export function workerBadges(state: FloorState): Map<string, string> {
  const badges = new Map<string, string>();
  for (const worker of state.workers) {
    const activity = openActivityOf(state, worker.id);
    if (!activity) continue;
    badges.set(
      worker.id,
      describeOpenSession({
        kind: activity.kind,
        stageName: stageName(state, activity.stageId),
        activityTypeNames: activityTypeNames(state, activity),
        note: activity.note,
        machineSerialNumbers: [...activity.machineSerials].sort((a, b) => a - b),
      }),
    );
  }
  return badges;
}

function sessionMachines(activity: FloorActivity): FloorSessionMachine[] {
  return activity.machineIds
    .map((id, index) => ({ id, serialNumber: activity.machineSerials[index] ?? 0 }))
    .sort((a, b) => a.serialNumber - b.serialNumber);
}

/**
 * Operarios con el cronómetro corriendo en una etapa de estas máquinas, por etapa.
 * Sirve para avisar en la tarjeta que la etapa la cierra el último en terminar.
 */
export function othersWorkingByStage(state: FloorState, workerId: string, machineIds: string[]): Map<number, string[]> {
  const byStage = new Map<number, string[]>();
  for (const stage of state.stages) {
    const names = otherActiveOnStage(state, workerId, stage.id, machineIds)
      .map((activity) => state.workers.find((worker) => worker.id === activity.workerId)?.name ?? "Otro operario")
      .sort((a, b) => a.localeCompare(b));
    if (names.length > 0) byStage.set(stage.id, names);
  }
  return byStage;
}
