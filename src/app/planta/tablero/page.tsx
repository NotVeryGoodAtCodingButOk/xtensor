import { unstable_cache } from "next/cache";
import { redirect } from "next/navigation";
import { ConfigWarning } from "@/components/config-warning";
import { BoardHoursCell } from "@/components/factory/board-hours-cell";
import { KeepAwake } from "@/components/factory/keep-awake";
import { PlantaNav } from "@/components/factory/planta-nav";
import { PollRefresh } from "@/components/poll-refresh";
import { Progress } from "@/components/ui/progress";
import { hasFactoryConfig } from "@/lib/env";
import { FACTORY_POLL_MS } from "@/lib/poll-schedule";
import { isFactoryUnlocked } from "@/lib/factory-session";
import { resolveMachineColorHex } from "@/lib/machine-colors";
import { cn, formatPercent } from "@/lib/utils";
import { isBehindReestimate } from "@/services/calculations";
import { listHolidays } from "@/services/catalog";
import { dataCacheKey, getDataVersion } from "@/services/data-version";
import { attachLaborFromInputs, loadMachineLaborInputs } from "@/services/machine-labor";
import { sumSalePrices } from "@/components/admin/list-totals";
import { calculateMachines, FACTORY_BOARD_STATUSES, listMachines, listPendingSalePrices } from "@/services/machines";
import { formatDateEsNoYear } from "@/services/schedule";
import { getSettings, mapSettings } from "@/services/settings";
import { CellTooltip } from "@/components/ui/tooltip";
import type { CalculatedMachineView } from "@/types/domain";
import type { MachineLaborSnapshot } from "@/types/labor-report";

export const dynamic = "force-dynamic";

type RowStatus = "done" | "late" | "active";

export default async function FactoryBoardPage() {
  if (!hasFactoryConfig()) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--xt-paper)] p-6">
        <ConfigWarning surface="Tablero de producción" />
      </main>
    );
  }

  if (!(await isFactoryUnlocked())) {
    redirect("/planta");
  }

  // Los datos crudos se guardan por versión de la base: un sondeo sin cambios
  // cuesta una fila. Fechas y horas se recalculan con la hora actual cada vez.
  const cacheKey = dataCacheKey(await getDataVersion());
  const data = await unstable_cache(loadBoardData, ["tablero", cacheKey], { revalidate: 3600 })();
  const settings = mapSettings(data.settingsRow);
  const now = new Date();
  const machines = calculateMachines(data.machines, settings, data.holidays, now);
  // Horas llevadas vs. máximas por máquina (columna «Horas»).
  const withLabor = attachLaborFromInputs(machines, settings, data.holidays, data.labor, now).map((machine) => ({
    ...machine,
    labor: boardLabor(machine),
  }));
  const orderedMachines = orderBoardMachines(withLabor);

  const lateCount = orderedMachines.filter((m) => getRowStatus(m) === "late").length;

  return (
    <main className="xt-planta xt-board flex min-h-screen flex-col bg-[var(--xt-black)] text-[var(--xt-white)]">
      <PollRefresh pollMs={FACTORY_POLL_MS} />
      <KeepAwake />

      <header className="xt-board-header border-b border-[var(--xt-steel)] bg-[var(--xt-black)]">
        <PlantaNav active="tablero" />
        <div className="xt-hazard h-2" />
        <div className="xt-board-summary flex flex-wrap items-center justify-between gap-4 px-8 py-5">
          <div className="xt-board-title-block">
            <p className="xt-eyebrow xt-eyebrow-light">Estado de producción</p>
            <h1 className="xt-board-title [font-family:var(--font-barlow-condensed)] text-4xl font-bold leading-none">
              Cartelera
            </h1>
          </div>
          <div className="xt-board-metrics flex items-center gap-8 text-right">
            <BoardTotal label="En producción" machines={orderedMachines} />
            <BoardTotal label="En previos" machines={data.pending} />
            <div className={cn("xt-board-metric", lateCount > 0 && "xt-flash-late rounded-[4px] px-3 py-1")}>
              <p
                className={cn(
                  "xt-board-metric-value text-5xl font-bold tabular-nums leading-none",
                  lateCount > 0 ? "text-[var(--xt-white)]" : "text-white/40",
                )}
              >
                {lateCount}
              </p>
              <p className="xt-eyebrow xt-eyebrow-light">Atrasadas</p>
            </div>
          </div>
        </div>
      </header>

      {/* Column labels */}
      <div className="xt-board-columns sticky top-0 z-10 grid grid-cols-[4.5rem_minmax(0,3.4fr)_minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,1.5fr)_minmax(0,1.8fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)] items-center gap-3 bg-[var(--xt-black)] px-6 py-2 [font-family:var(--font-barlow-condensed)] text-sm font-extrabold uppercase tracking-widest text-white">
        <span className="text-center">SERIAL</span>
        <span>Máquina</span>
        <span>Cliente</span>
        <span>Color</span>
        <span>Avance</span>
        <span>Horas</span>
        <span>Siguiente tarea</span>
        <span className="text-right">Prometida</span>
        <span className="text-right">Reestimada</span>
        <span className="text-right">Actualizada</span>
      </div>

      <div className="xt-board-rows flex flex-1 flex-col gap-1 px-6 pb-6">
        {orderedMachines.length === 0 ? (
          <div className="xt-board-empty grid flex-1 place-items-center text-2xl text-white/50">
            No hay máquinas en producción.
          </div>
        ) : (
          orderedMachines.map((machine) => (
            <BoardRow key={machine.id} machine={machine} />
          ))
        )}
      </div>
    </main>
  );
}

function BoardRow({ machine }: { machine: CalculatedMachineView }) {
  const status = getRowStatus(machine);
  const nextTask = getNextTask(machine);
  const swatch = getPaintSwatch(machine.colorName);

  const rowStyle =
    status === "done"
      ? { backgroundColor: "rgba(46, 158, 63, 0.22)" }
      : status === "active"
        ? { backgroundColor: "rgba(255, 255, 255, 0.05)" }
        : undefined; // late uses the flashing animation class

  return (
    <div
      style={rowStyle}
      className={cn(
        "xt-board-row grid grid-cols-[4.5rem_minmax(0,3.4fr)_minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,1.5fr)_minmax(0,1.8fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)] items-center gap-3 rounded-[4px] border px-4 py-1.5",
        `xt-board-row-${status}`,
        status === "late" ? "xt-flash-late border-[var(--line-pro-red)]" : "border-white/10",
      )}
    >
      {/* SERIAL number */}
      <span className="xt-board-serial text-center text-2xl font-bold tabular-nums text-white/80 leading-none">
        {machine.serialNumber}
      </span>

      {/* Machine name */}
      <div className="xt-board-cell min-w-0">
        <CellTooltip text={machine.equipmentName} variant="light">
          <h2 className="xt-board-machine [font-family:var(--font-barlow-condensed)] truncate text-2xl font-bold leading-none">
            {machine.equipmentName}
          </h2>
        </CellTooltip>
        {machine.openReprocessStages.length > 0 && (
          <CellTooltip text={`Reproceso: ${machine.openReprocessStages.join(", ")}`} variant="light" className="mt-0.5 block max-w-full">
            <span className="xt-board-reprocess block max-w-full truncate rounded-[2px] bg-[var(--line-pro-red)] px-1.5 py-0 text-[10px] font-bold uppercase leading-[1.4] tracking-wide text-white">
              Reproceso: {machine.openReprocessStages.join(", ")}
            </span>
          </CellTooltip>
        )}
      </div>

      {/* Client name */}
      <div className="xt-board-cell min-w-0">
        <CellTooltip text={machine.clientName} variant="light">
          <p className="xt-board-client truncate text-base font-semibold leading-none text-white/75">{machine.clientName}</p>
        </CellTooltip>
      </div>

      {/* Color */}
      <div className="xt-board-color flex items-center gap-1.5 min-w-0">
        <span
          className="xt-board-swatch inline-block h-3 w-3 shrink-0 rounded-full border border-white/40"
          style={{ backgroundColor: swatch }}
        />
        <CellTooltip text={machine.colorName} variant="light">
          <span className="xt-board-color-name truncate text-sm text-white/70">{machine.colorName ?? "—"}</span>
        </CellTooltip>
      </div>

      {/* Progress bar */}
      <div className="xt-board-progress flex items-center gap-2">
        <Progress
          value={machine.progressPct}
          className="h-2.5 flex-1 border-white/20 bg-white/10"
          indicatorClassName={status === "done" ? "bg-[var(--line-bio-green)]" : "bg-[var(--xt-yellow)]"}
        />
        <span className="xt-board-percent w-12 shrink-0 text-right text-base font-bold tabular-nums leading-none">
          {formatPercent(machine.progressPct)}
        </span>
      </div>

      {/* Hours: spent vs. budget (máximas) */}
      <div className="xt-board-cell min-w-0">
        <BoardHoursCell labor={machine.labor} />
      </div>

      {/* Next task */}
      <div className="xt-board-cell min-w-0">
        <CellTooltip text={nextTask} variant="light">
          <p
            className={cn(
              "xt-board-next [font-family:var(--font-barlow-condensed)] truncate text-2xl font-bold leading-none",
              status === "done" && "text-[var(--line-bio-green)]",
            )}
          >
            {nextTask}
          </p>
        </CellTooltip>
      </div>

      {/* Promised date */}
      <p className="xt-board-date text-right text-xl font-bold tabular-nums leading-none">
        {formatDateEsNoYear(machine.promisedDate)}
      </p>

      {/* Reestimated date (baseline snapshotted on queue entry/reorder) */}
      <p className="xt-board-date xt-board-reestimated text-right text-xl font-bold tabular-nums leading-none">
        {machine.reestimatedDate ? formatDateEsNoYear(machine.reestimatedDate) : "—"}
      </p>

      {/* Estimated date */}
      <p
        className={cn(
          "xt-board-date xt-board-estimated text-right text-xl font-bold tabular-nums leading-none",
          status === "late" ? "text-[var(--xt-yellow)]" : "text-white/55",
        )}
      >
        {formatDateEsNoYear(machine.estimatedDate)}
      </p>
    </div>
  );
}

/** Cuántas máquinas hay y cuánto suman (precio de venta), como en Admin → Previos. */
function BoardTotal({ label, machines }: { label: string; machines: Array<{ salePriceCop: number }> }) {
  return (
    <div className="xt-board-metric">
      <p className="xt-board-metric-value text-5xl font-bold tabular-nums leading-none">{machines.length}</p>
      <p className="xt-board-metric-sum text-lg font-bold tabular-nums leading-tight text-white/75">
        {boardCop.format(sumSalePrices(machines))}
      </p>
      <p className="xt-eyebrow xt-eyebrow-light">{label}</p>
    </div>
  );
}

const boardCop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

/** Todo lo que la cartelera lee de la base, en JSON plano (va a la caché de datos). */
async function loadBoardData() {
  const [settingsRow, holidays, machines, pending] = await Promise.all([
    getSettings(),
    listHolidays(),
    listMachines(FACTORY_BOARD_STATUSES),
    listPendingSalePrices(),
  ]);
  const labor = await loadMachineLaborInputs(machines);
  return { settingsRow, holidays, machines, labor, pending };
}

/**
 * Horas incompletas (`labor.hasPartialData`, el mismo criterio que «Datos
 * parciales» en Estadísticas → Máquinas): si así y todo va «ok», la celda
 * muestra «—» en vez de un engañoso «Terminó en 0 h de 48». Si ya va en riesgo
 * o excedida, la alerta vale igual, porque las horas reales solo pueden ser más.
 */
function boardLabor(machine: CalculatedMachineView): MachineLaborSnapshot | undefined {
  const { labor } = machine;
  if (!labor || labor.status !== "ok") return labor;
  return labor.hasPartialData ? undefined : labor;
}

function doneTimestampKey(machine: CalculatedMachineView): string | null {
  return machine.completedAt ?? machine.lastCompletedStageAt;
}

function orderBoardMachines(machines: CalculatedMachineView[]): CalculatedMachineView[] {
  const done: CalculatedMachineView[] = [];
  const notDone: CalculatedMachineView[] = [];
  for (const machine of machines) {
    if (getRowStatus(machine) === "done") {
      done.push(machine);
    } else {
      notDone.push(machine);
    }
  }

  // Finished machines float to the top, ordered by when they were completed:
  // earliest-finished first, so a newly finished machine lands right after the
  // previously-finished ones. Null timestamps sort last, then by orderPosition.
  const doneAsc = done.sort((a, b) => {
    const aKey = doneTimestampKey(a);
    const bKey = doneTimestampKey(b);
    if (aKey !== bKey) {
      if (aKey === null) return 1;
      if (bKey === null) return -1;
      return aKey < bKey ? -1 : 1;
    }
    return a.orderPosition - b.orderPosition;
  });

  const notDoneByPosition = notDone.sort((a, b) => a.orderPosition - b.orderPosition);

  return [...doneAsc, ...notDoneByPosition];
}

function getRowStatus(machine: CalculatedMachineView): RowStatus {
  if (machine.progressPct >= 1) {
    return "done";
  }
  if (isBehindReestimate(machine)) {
    return "late";
  }
  return "active";
}

function getNextTask(machine: CalculatedMachineView): string {
  const pending = machine.stages.find((stage) => stage.completion < 100);
  return pending ? pending.name : "Terminada";
}

function getPaintSwatch(colorName: string | null): string {
  const hex = resolveMachineColorHex(colorName);
  return hex ? `#${hex}` : "transparent";
}
