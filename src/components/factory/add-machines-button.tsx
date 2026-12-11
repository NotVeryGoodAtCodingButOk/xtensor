"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { SerialSearch } from "@/components/factory/serial-search";
import type { DispatchResult } from "@/lib/floor/client";
import type { FloorIntent } from "@/lib/floor/commands";
import { filterBySerial } from "@/lib/floor/serial-search";
import type { FloorSessionView } from "@/lib/floor/views";

/**
 * «Agregar máquina»: suma máquinas a la etapa que el operario tiene corriendo,
 * sin pausarla. Ofrece las que están en producción con esa misma etapa
 * pendiente. Desde el toque, el tiempo se reparte entre todas; el de antes se
 * queda en las que ya estaban. Funciona sin red (es un comando más).
 */
export function AddMachinesButton({
  workerId,
  session,
  dispatch,
  onAdded,
  className,
}: {
  workerId: string;
  session: FloorSessionView;
  dispatch: (intent: FloorIntent) => DispatchResult;
  /** Recibe todas las máquinas del cronómetro (las de antes y las nuevas). */
  onAdded?: (machineIds: string[]) => void;
  className: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (session.kind !== "stage") return null;

  const options = filterBySerial(session.addableMachines, query, (machine) => machine.serialNumber);

  function close() {
    setIsOpen(false);
    setSelectedIds([]);
    setQuery("");
    setError(null);
  }

  function toggle(id: string) {
    setError(null);
    setSelectedIds((current) => (current.includes(id) ? current.filter((existing) => existing !== id) : [...current, id]));
  }

  function handleSubmit() {
    if (selectedIds.length === 0) return;
    const result = dispatch({
      type: "session.add_machines",
      payload: { workerId, sessionId: crypto.randomUUID(), activityId: session.activityId, machineIds: selectedIds },
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const machineIds = [...session.machines.map((machine) => machine.id), ...selectedIds];
    close();
    onAdded?.(machineIds);
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setIsOpen(true)}>
        Agregar máquina
      </button>

      {isOpen ? (
        <div className="xt-activity-overlay" role="dialog" aria-modal="true" aria-label="Agregar máquina">
          <div className="xt-activity-panel">
            <p className="xt-eyebrow">Agregar máquina · {session.stageName ?? "Etapa"}</p>
            <h2 className="xt-activity-title">¿A qué otras máquinas le estás haciendo esto?</h2>
            <p className="xt-activity-note xt-add-machines-note">
              El cronómetro sigue. Desde ahora el tiempo se reparte entre todas.
            </p>

            {session.addableMachines.length === 0 ? (
              <p className="xt-activity-empty">
                No hay otras máquinas en producción con {session.stageName ?? "esta etapa"} pendiente.
              </p>
            ) : (
              <>
                <SerialSearch value={query} onChange={setQuery} resultCount={options.length} />
                <ul className="xt-activity-machine-list xt-add-machines-list">
                  {options.map((machine) => {
                    const isSelected = selectedIds.includes(machine.id);
                    return (
                      <li key={machine.id}>
                        <button
                          type="button"
                          className={`xt-activity-option ${isSelected ? "xt-activity-option-selected" : ""}`}
                          aria-pressed={isSelected}
                          onClick={() => toggle(machine.id)}
                        >
                          <span className="xt-activity-option-check" aria-hidden="true">
                            {isSelected ? <Check className="h-4 w-4" /> : null}
                          </span>
                          <span className="xt-activity-option-name">
                            #{machine.serialNumber} · {machine.name} · {machine.client}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {error ? <p className="xt-activity-error">{error}</p> : null}

            <div className="xt-activity-actions">
              <button type="button" className="xt-activity-cancel" onClick={close}>
                Cancelar
              </button>
              <button
                type="button"
                className="xt-activity-submit"
                disabled={selectedIds.length === 0}
                onClick={handleSubmit}
              >
                {selectedIds.length > 1 ? `Agregar ${selectedIds.length}` : "Agregar"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
