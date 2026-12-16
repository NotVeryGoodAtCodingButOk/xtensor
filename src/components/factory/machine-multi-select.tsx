"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { SerialSearch } from "@/components/factory/serial-search";
import { StageStrip } from "@/components/factory/stage-strip";
import { filterBySerial } from "@/lib/floor/serial-search";
import type { StageView } from "@/types/domain";

/**
 * Solo lo que pinta la tarjeta. Es un componente de cliente: sus props van en
 * el HTML de la tablet, así que nunca se le pasa un CalculatedMachineView
 * completo (trae venta y % de mano de obra).
 */
export type MultiSelectMachine = {
  id: string;
  serialNumber: number;
  equipmentCode: string | null;
  equipmentName: string;
  clientName: string;
  /** Sigue en previos (solo la ve el tornero). */
  isPrevio?: boolean;
  stages: Pick<StageView, "id" | "name" | "completion">[];
};

/**
 * "Varias" mode for the machine list: cards become tap-to-select instead of
 * navigating, and a sticky bottom bar continues to the group view with the
 * selected ids once at least one machine is picked.
 */
export function MachineMultiSelect({
  machines,
  onContinue,
}: {
  machines: MultiSelectMachine[];
  onContinue: (machineIds: string[]) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // Buscar no borra lo ya marcado: las marcadas que no coinciden siguen contando abajo.
  const [query, setQuery] = useState("");
  const visible = filterBySerial(machines, query, (machine) => machine.serialNumber);

  function toggle(id: string) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((existing) => existing !== id) : [...current, id],
    );
  }

  return (
    <>
      <SerialSearch value={query} onChange={setQuery} resultCount={visible.length} />
      <div className="xt-machine-grid">
        {visible.map((machine) => {
          const isSelected = selectedIds.includes(machine.id);
          return (
            <button
              key={machine.id}
              type="button"
              onClick={() => toggle(machine.id)}
              aria-pressed={isSelected}
              className={`xt-machine-card xt-machine-card-selectable ${isSelected ? "xt-machine-card-selected" : ""}`}
            >
              <div className="xt-machine-card-body flex flex-1 flex-col gap-2 p-4">
                <div className="xt-machine-card-heading flex items-start justify-between gap-3">
                  <div className="xt-machine-card-fields grid min-w-0 flex-1 gap-1">
                    {/* Mismo formato que en «Una»: serial y nombre grandes. */}
                    <p className="xt-machine-card-quote">
                      <span className="xt-eyebrow shrink-0">Serial</span>
                      <span className="xt-machine-card-quote-number">{machine.serialNumber}</span>
                      {machine.isPrevio ? <span className="xt-machine-card-previo">Previo</span> : null}
                    </p>
                    <p className="xt-machine-card-name">{machine.equipmentName}</p>
                    <p className="truncate text-sm font-bold text-[var(--xt-steel)]">
                      {machine.equipmentCode ?? "Personalizado"} · {machine.clientName}
                    </p>
                  </div>
                  <span className="xt-machine-card-check" aria-hidden="true">
                    {isSelected ? <Check className="h-4 w-4" /> : null}
                  </span>
                </div>
              </div>

              <div className="xt-machine-stage-strip border-t border-[var(--xt-cement)] px-4 py-2">
                <StageStrip stages={machine.stages} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="xt-multi-select-bar">
        {selectedIds.length > 0 ? (
          <button type="button" onClick={() => onContinue(selectedIds)} className="xt-multi-select-continue">
            Continuar con {selectedIds.length} {selectedIds.length === 1 ? "máquina" : "máquinas"} →
          </button>
        ) : (
          <span className="xt-multi-select-continue xt-multi-select-continue-disabled" aria-disabled="true">
            Selecciona al menos una máquina
          </span>
        )}
      </div>
    </>
  );
}
