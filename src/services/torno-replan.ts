import type { StageDefinition } from "@/services/calculations";
import { calculateMachines, planQueueReplan, type QueueState } from "@/services/machines";

/**
 * Replanificación única al agregar la etapa Torno (migración 0039): los pesos
 * pasan de 7 a 8 etapas y la Actualizada de la cola se mueve. Se trata como
 * cualquier replan: cada Reestimada se corre los mismos días que su
 * Actualizada (planQueueReplan → shiftReestimatedDates), para no crear
 * atrasos falsos. Lo usa scripts/replan-torno-reestimated.ts.
 */

/** Las 7 etapas y pesos de antes de Torno (Material 20 … Empacar 100). */
export const STAGES_BEFORE_TORNO: StageDefinition[] = [
  { id: 1, name: "Material", completionPercentage: 20, displayOrder: 1 },
  { id: 2, name: "Armar", completionPercentage: 40, displayOrder: 2 },
  { id: 3, name: "Resoldar", completionPercentage: 50, displayOrder: 3 },
  { id: 4, name: "Pulir", completionPercentage: 70, displayOrder: 4 },
  { id: 5, name: "Pintar", completionPercentage: 80, displayOrder: 5 },
  { id: 6, name: "Ensamblar", completionPercentage: 90, displayOrder: 6 },
  { id: 7, name: "Empacar", completionPercentage: 100, displayOrder: 7 },
];

export const TORNO_STAGE_ID = 8;

export type TornoReplanRow = {
  id: string;
  serialNumber: number;
  /** Actualizada con los pesos de 7 etapas (sin Torno). */
  estimatedBefore: string;
  /** Actualizada con los pesos de 8 etapas (con Torno). */
  estimatedAfter: string;
  reestimatedBefore: string | null;
  /** Igual a reestimatedBefore si no cambia. */
  reestimatedAfter: string | null;
};

/**
 * Con la cola de hoy (ya con Torno en machine_stages) calcula la Actualizada
 * con los pesos viejos (Torno ausente) y con los nuevos, y las Reestimadas
 * desplazadas igual que un replan normal. Puro: no escribe nada.
 */
export function planTornoReplan(state: QueueState, startDate: Date): TornoReplanRow[] {
  const queue = state.queue.filter((machine) => machine.status === "in_production");
  const before: QueueState = {
    ...state,
    queue: queue.map((machine) => ({
      ...machine,
      stages: machine.stages.filter((stage) => stage.id !== TORNO_STAGE_ID),
    })),
    stages: STAGES_BEFORE_TORNO,
  };
  const after: QueueState = { ...state, queue, stages: undefined };

  const { reestimatedDates } = planQueueReplan({ before, after, startDate });
  const estimatedBefore = actualizadas(before, startDate);
  const estimatedAfter = actualizadas(after, startDate);

  return [...queue]
    .sort((a, b) => a.orderPosition - b.orderPosition)
    .map((machine) => ({
      id: machine.id,
      serialNumber: machine.serialNumber,
      estimatedBefore: estimatedBefore[machine.id],
      estimatedAfter: estimatedAfter[machine.id],
      reestimatedBefore: machine.reestimatedDate,
      reestimatedAfter: reestimatedDates[machine.id] ?? machine.reestimatedDate,
    }));
}

function actualizadas(state: QueueState, startDate: Date): Record<string, string> {
  return Object.fromEntries(
    calculateMachines(state.queue, state.settings, state.holidays, startDate, state.stages).map((machine) => [
      machine.id,
      machine.estimatedDate,
    ]),
  );
}
