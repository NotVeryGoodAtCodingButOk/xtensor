"use client";

import { X } from "lucide-react";
import { serialQueryDigits } from "@/lib/floor/serial-search";

/**
 * Caja de búsqueda por serial de la planta: teclado numérico en el iPad,
 * blanco grande para tocar con guantes, y una X para borrar.
 */
export function SerialSearch({
  value,
  onChange,
  resultCount,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  /** Cuántas máquinas coinciden: con búsqueda y 0 resultados se avisa. */
  resultCount?: number;
  className?: string;
}) {
  const hasQuery = serialQueryDigits(value) !== "";
  return (
    <div className={`xt-serial-search ${className}`}>
      <div className="xt-serial-search-field">
        <span className="xt-eyebrow" aria-hidden="true">
          Buscar serial
        </span>
        <input
          aria-label="Buscar serial"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Ej. 1234"
          className="xt-serial-search-input"
          value={value}
          onChange={(event) => onChange(serialQueryDigits(event.target.value))}
        />
        {value ? (
          <button type="button" className="xt-serial-search-clear" aria-label="Borrar búsqueda" onClick={() => onChange("")}>
            <X className="h-6 w-6" />
          </button>
        ) : null}
      </div>
      {hasQuery && resultCount === 0 ? <p className="xt-serial-search-empty">Ningún serial tiene «{value}».</p> : null}
    </div>
  );
}
