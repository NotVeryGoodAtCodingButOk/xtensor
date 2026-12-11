import type { ComponentType, ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableScroll } from "@/components/ui/table-scroll";
import { cn } from "@/lib/utils";

/**
 * Shared building blocks for the admin Estadísticas surfaces (Resumen and
 * Horas-hombre): a KPI tile and a plain data table, plus the formatters both
 * pages use to render hours/percentages/currency/dates consistently.
 */

export function MetricCard({
  icon: Icon,
  eyebrow,
  title,
  value,
  detail,
  formula,
  prominent = false,
  action,
}: {
  icon: ComponentType<{ className?: string }>;
  eyebrow: string;
  title: string;
  value: string;
  detail: string;
  formula: string;
  prominent?: boolean;
  /** Enlace opcional bajo la fórmula (p. ej. "ver el dato real en Máquinas"). */
  action?: ReactNode;
}) {
  return (
    <Card className={cn(prominent && "border-[var(--xt-black)] bg-[var(--xt-yellow-soft)]")}>
      <CardHeader className="gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="xt-eyebrow">{eyebrow}</p>
          <Icon className="h-5 w-5 text-[var(--xt-steel)]" />
        </div>
        <div>
          <CardTitle className={prominent ? "text-4xl" : "text-3xl"}>{value}</CardTitle>
          <p className="mt-1 font-semibold">{title}</p>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-[var(--xt-steel)]">{detail}</p>
        <p className="mt-1 text-xs text-[var(--xt-steel)]">Función: {formula}</p>
        {action ? <div className="mt-2 text-sm">{action}</div> : null}
      </CardContent>
    </Card>
  );
}

export function StatsTable({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: React.ReactNode[][];
  empty: string;
}) {
  if (rows.length === 0) {
    return <p className="border border-dashed border-[var(--xt-cement)] p-4 text-sm text-[var(--xt-steel)]">{empty}</p>;
  }

  return (
    <TableScroll className="border border-[var(--xt-cement)]">
      <Table>
        <TableHeader>
          <TableRow>
            {headers.map((header) => (
              <TableHead key={header}>{header}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <TableCell key={cellIndex} className={cellIndex > 0 ? "whitespace-nowrap" : undefined}>
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableScroll>
  );
}

export function formatHours(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Sin datos";
  }
  if (value < 1) {
    return `${Math.round(value * 60)} min`;
  }

  return `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(value)} h`;
}

export function formatPct(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Sin datos";
  }

  return `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(value)} %`;
}

/**
 * % de mano de obra a partir de una fracción (0.35 → "35%", 0.3255 → "32,55%").
 * Sin espacio antes del %: así lo pide el contrato para el catálogo y las tablas.
 * Hasta 2 decimales, la precisión con que se guarda el % del equipo.
 */
export function formatLaborPct(fraction: number | null | undefined) {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) {
    return "Sin datos";
  }

  return `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(fraction * 100)}%`;
}

/**
 * `equipment_catalog.labor_factor` tal como llega de la base: puede faltar
 * (antes de la migración), ser null (usa el general) o venir como texto
 * (numeric de PostgREST). Devuelve la fracción propia válida o null.
 */
export function ownLaborFactor(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 1 ? parsed : null;
}

/**
 * Valor inicial de un input en % (0.35 → "35", 0.3255 → "32.55", null → "").
 * Dos decimales, la misma precisión con que se guarda (parseLaborPct: 0,01 %):
 * así abrir «Editar» y guardar sin tocar no cambia el % ni replanifica la cola.
 */
export function laborPctInputValue(fraction: number | null) {
  return fraction === null ? "" : String(Math.round(fraction * 10000) / 100);
}

export function formatCop(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value) || value === 0) {
    return "Sin datos";
  }

  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatLeadTime(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Sin datos";
  }
  if (value < 24) {
    return formatHours(value);
  }

  const days = value / 24;
  return `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(days)} d`;
}

/** Hours with a fixed single decimal — used by the Horas-hombre dashboard, where a value can legitimately be 0.0 h. */
export function formatHoursDecimal(minutes: number | null | undefined) {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) {
    return "Sin datos";
  }

  return `${new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(minutes / 60)} h`;
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Bogota",
  }).format(new Date(value));
}
