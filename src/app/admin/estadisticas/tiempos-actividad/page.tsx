import type { Metadata } from "next";
import Link from "next/link";
import { Hammer } from "lucide-react";
import { StatisticsTabs } from "@/components/admin/statistics-tabs";
import { formatDateTime, formatHoursDecimal, formatPct } from "@/components/admin/stats-ui";
import { AdminShell } from "@/components/app-shell";
import { ConfigWarning } from "@/components/config-warning";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { hasSupabaseConfig } from "@/lib/env";
import { ACTIVITY_COLOR, STAGE_COLORS } from "@/lib/stage-colors";
import {
  ACTIVITY_TIME_VIEWS,
  getActivityTimeReport,
  resolveActivityTimeView,
  type ActivityTimeRow,
  type ActivityTimeView,
} from "@/services/activity-time";
import { resolveLaborRange, type LaborRangePreset } from "@/services/labor-dashboard";
import { requireAdminPage } from "@/lib/admin-auth";

export const metadata: Metadata = { title: "Tiempos por actividad · Estadísticas XTENSOR" };

const PATH = "/admin/estadisticas/tiempos-actividad";
// Más historia que «esta semana» (el defecto de Horas-hombre): los promedios por tipo necesitan volumen.
const DEFAULT_PRESET: LaborRangePreset = "ultimos-90-dias";

const rangeOptions: Array<{ preset: LaborRangePreset; label: string }> = [
  { preset: "esta-semana", label: "Esta semana" },
  { preset: "este-mes", label: "Este mes" },
  { preset: "mes-pasado", label: "Mes pasado" },
  { preset: "ultimos-30-dias", label: "Últimos 30 días" },
  { preset: "ultimos-90-dias", label: "Últimos 3 meses" },
  { preset: "este-ano", label: "Este año" },
];

function href(preset: LaborRangePreset, view: ActivityTimeView) {
  return `${PATH}?rango=${preset}&tipo=${view}`;
}

export default async function ActivityTimePage({
  searchParams,
}: {
  searchParams: Promise<{ rango?: string; tipo?: string }>;
}) {
  await requireAdminPage();
  if (!hasSupabaseConfig()) {
    return (
      <AdminShell>
        <ConfigWarning surface="Tiempos por actividad" />
      </AdminShell>
    );
  }

  const query = await searchParams;
  const range = resolveLaborRange(query.rango ?? DEFAULT_PRESET);
  const view = resolveActivityTimeView(query.tipo);
  const { report } = await getActivityTimeReport(range, view);
  const viewLabel = ACTIVITY_TIME_VIEWS.find((option) => option.key === view)?.label ?? "General";
  const maxMinutes = Math.max(0, ...report.rows.map((row) => row.minutes));

  return (
    <AdminShell>
      <RealtimeRefresh channelName="admin-activity-time" tables={["work_sessions", "work_session_machines"]} />
      <StatisticsTabs active="tiempos-actividad" />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="xt-eyebrow">Administración</p>
          <h1 className="text-3xl font-bold">Tiempos por actividad</h1>
          <p className="text-sm text-[var(--xt-steel)]">
            Cuánto nos demoramos armando, puliendo, pintando…, con los cronómetros de planta.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {rangeOptions.map((option) => (
            <Button key={option.preset} asChild variant={range.preset === option.preset ? "default" : "outline"} size="sm">
              <Link href={href(option.preset, view)}>{option.label}</Link>
            </Button>
          ))}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {ACTIVITY_TIME_VIEWS.map((option) => (
          <Button key={option.key} asChild variant={option.key === view ? "default" : "outline"} size="sm">
            <Link href={href(range.preset, option.key)}>{option.label}</Link>
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Hammer className="h-5 w-5" />
                {viewLabel} · {range.label}
              </CardTitle>
              <CardDescription>
                {view === "general"
                  ? "Las 8 etapas en todas las máquinas, más los extras de taller (corte, prearmado, torno, pulido, lavado). Orden y aseo, instalación y carga no cuentan."
                  : "Solo las 8 etapas de las máquinas de este tipo. Los extras no se registran con máquina, así que solo salen en General."}{" "}
                Horas de jornada (incluye reproceso); cuando un cronómetro cubre varias máquinas, el tiempo se reparte
                por igual.
              </CardDescription>
            </div>
            <Badge variant="muted">Calculado {formatDateTime(new Date().toISOString())}</Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap gap-6">
            <Fact label="Horas totales" value={formatHoursDecimal(report.totalMinutes)} />
            <Fact label="Máquinas con tiempo" value={String(report.machineCount)} />
          </div>

          {report.rows.length === 0 ? (
            <p className="border border-dashed border-[var(--xt-cement)] p-4 text-sm text-[var(--xt-steel)]">
              No hay tiempo registrado {view === "general" ? "" : "en máquinas de este tipo "}en este rango.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-[var(--xt-black)] text-left">
                    <th className="py-2 pr-3 font-semibold">Actividad</th>
                    <th className="py-2 pr-3 text-right font-semibold">Horas</th>
                    <th className="py-2 pr-3 text-right font-semibold">% del tiempo</th>
                    <th className="w-[40%] py-2 font-semibold" aria-label="Gráfica" />
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <ActivityRow key={row.key} row={row} maxMinutes={maxMinutes} />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {view === "general" && report.unassignedLineMinutes > 0 ? (
            <p className="text-sm text-[var(--xt-steel)]">
              {formatHoursDecimal(report.unassignedLineMinutes)} de etapas son de máquinas en «otros» o «accesorios» y no
              entran en ningún tipo. Recategoriza esos equipos en el{" "}
              <Link href="/admin/catalogo" className="underline decoration-[var(--xt-yellow-deep)] decoration-2 underline-offset-4">
                catálogo
              </Link>
              .
            </p>
          ) : null}
        </CardContent>
      </Card>
    </AdminShell>
  );
}

function ActivityRow({ row, maxMinutes }: { row: ActivityTimeRow; maxMinutes: number }) {
  const color = row.stageId !== null ? (STAGE_COLORS[row.stageId] ?? ACTIVITY_COLOR) : ACTIVITY_COLOR;
  const width = maxMinutes > 0 ? (row.minutes / maxMinutes) * 100 : 0;

  return (
    <tr className="border-b border-[var(--xt-cement)]">
      <td className="py-2 pr-3">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-3 w-3 shrink-0 rounded-[3px]" style={{ backgroundColor: color }} />
          <span className="font-semibold">{row.name}</span>
          {row.kind === "extra" ? <Badge variant="muted">Extra</Badge> : null}
        </span>
        {row.reprocessMinutes > 0 ? (
          <span className="block pl-5 text-xs text-[var(--xt-steel)]">
            {formatHoursDecimal(row.reprocessMinutes)} de reproceso
          </span>
        ) : null}
      </td>
      <td className="py-2 pr-3 text-right tabular-nums">{formatHoursDecimal(row.minutes)}</td>
      <td className="py-2 pr-3 text-right tabular-nums">{formatPct(row.pct)}</td>
      <td className="py-2">
        <div className="h-4 w-full">
          <div className="h-full" style={{ width: `${width}%`, minWidth: "2px", backgroundColor: color }} />
        </div>
      </td>
    </tr>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="xt-eyebrow">{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
