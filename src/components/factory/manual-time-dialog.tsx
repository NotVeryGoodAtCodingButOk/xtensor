"use client";

import { useState } from "react";
import { MANUAL_MAX_MINUTES } from "@/lib/floor/commands";
import { formatExtraMinutes, parseExtensionMinutes } from "@/lib/shift-extension-form";

/** Botones rápidos de «Registrar tiempo», en minutos. */
export const MANUAL_TIME_PRESETS = [15, 30, 45, 60, 90, 120, 180, 240] as const;

/**
 * «Registrar tiempo»: cuánto trabajó el operario en esta tarea sin cronómetro.
 * Siempre pide una duración (botón rápido o h:min); el tiempo termina en el
 * toque y la tarea queda hecha.
 */
export function ManualTimeDialog({
  stageName,
  serialNumber,
  onSubmit,
  onCancel,
}: {
  stageName: string;
  serialNumber: number;
  /** Devuelve un error para mostrar, o null si se registró. */
  onSubmit: (minutes: number) => string | null;
  onCancel: () => void;
}) {
  const [preset, setPreset] = useState<number | null>(null);
  const [hours, setHours] = useState("");
  const [mins, setMins] = useState("");
  const [error, setError] = useState<string | null>(null);

  const usingCustom = hours.trim() !== "" || mins.trim() !== "";
  const minutes = usingCustom
    ? parseExtensionMinutes({ minutes: "custom", hours, mins }, MANUAL_MAX_MINUTES)
    : preset;
  const customInvalid = usingCustom && minutes === null;

  function choosePreset(value: number) {
    setPreset(value);
    setHours("");
    setMins("");
    setError(null);
  }

  function handleSubmit() {
    if (minutes === null) return;
    setError(onSubmit(minutes));
  }

  return (
    <div className="xt-activity-overlay" role="dialog" aria-modal="true" aria-label="Registrar tiempo">
      <div className="xt-activity-panel">
        <p className="xt-eyebrow">
          Registrar tiempo · Serial {serialNumber}
        </p>
        <h2 className="xt-activity-title">¿Cuánto tiempo trabajaste en {stageName}?</h2>

        <div className="xt-manual-presets" role="group" aria-label="Tiempo trabajado">
          {MANUAL_TIME_PRESETS.map((value) => {
            const isSelected = !usingCustom && preset === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={isSelected}
                className={`xt-manual-preset ${isSelected ? "xt-manual-preset-selected" : ""}`}
                onClick={() => choosePreset(value)}
              >
                {formatExtraMinutes(value)}
              </button>
            );
          })}
        </div>

        <div className="xt-manual-custom">
          <span className="xt-eyebrow">Otro</span>
          <label className="xt-manual-custom-field">
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              aria-label="Horas"
              placeholder="0"
              className="xt-manual-custom-input"
              value={hours}
              onChange={(event) => {
                setHours(event.target.value.replace(/\D/g, "").slice(0, 2));
                setError(null);
              }}
            />
            <span>h</span>
          </label>
          <label className="xt-manual-custom-field">
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              aria-label="Minutos"
              placeholder="00"
              className="xt-manual-custom-input"
              value={mins}
              onChange={(event) => {
                setMins(event.target.value.replace(/\D/g, "").slice(0, 2));
                setError(null);
              }}
            />
            <span>min</span>
          </label>
        </div>
        {customInvalid ? (
          <p className="xt-activity-error">Escribe un tiempo válido (minutos de 0 a 59, máximo {MANUAL_MAX_MINUTES / 60} h).</p>
        ) : null}

        <p className="xt-activity-note">El tiempo termina ahora y la tarea queda hecha.</p>
        {error ? <p className="xt-activity-error">{error}</p> : null}

        <div className="xt-activity-actions">
          <button type="button" className="xt-activity-cancel" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="xt-activity-submit" disabled={minutes === null} onClick={handleSubmit}>
            {minutes === null ? "Registrar" : `Registrar ${formatExtraMinutes(minutes)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
