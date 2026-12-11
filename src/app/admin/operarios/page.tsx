import type { Metadata } from "next";
import { AdminShell } from "@/components/app-shell";
import { ShiftExtensionCard, type ShiftExtensionCardProps } from "@/components/admin/shift-extension-card";
import { WorkersManager } from "@/components/admin/workers-manager";

export const metadata: Metadata = { title: "Operarios XTENSOR" };
import { ConfigWarning } from "@/components/config-warning";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasSupabaseConfig } from "@/lib/env";
import { listHolidays, listWorkers } from "@/services/catalog";
import { requireAdminPage } from "@/lib/admin-auth";
import {
  ADJUST_DAYS_AHEAD,
  ADJUST_DAYS_BACK,
  clockAfter,
  formatExtraMinutes,
  isFullDayShorten,
  resolveAdjustDate,
} from "@/lib/shift-extension-form";
import {
  addDaysToDateKey,
  bogotaDateKey,
  maxExtensionMinutes,
  shiftLengthMinutes,
  shiftWindowOfDay,
  weekdayOfDateKey,
} from "@/lib/shift-time";
import { shiftFromSettings } from "@/services/labor-time";
import { getSettings, mapSettings } from "@/services/settings";
import { listShiftExtensionsBetween } from "@/services/shift-extensions";

/** Cuántos días alrededor del elegido se listan en "Otros días con ajustes". */
const OTHER_DAYS_WINDOW = 30;

export default async function WorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; jornada?: string; fecha?: string }>;
}) {
  await requireAdminPage();
  const { error, jornada, fecha } = await searchParams;
  if (!hasSupabaseConfig()) {
    return (
      <AdminShell>
        <ConfigWarning surface="Operarios" />
      </AdminShell>
    );
  }

  const today = bogotaDateKey(Date.now());
  const date = resolveAdjustDate(fecha, today) ?? today;
  const minDate = addDaysToDateKey(today, -ADJUST_DAYS_BACK);
  const maxDate = addDaysToDateKey(today, ADJUST_DAYS_AHEAD);
  const [workers, settingsRow, holidays, nearby] = await Promise.all([
    listWorkers(),
    getSettings(),
    listHolidays(),
    listShiftExtensionsBetween(addDaysToDateKey(date, -OTHER_DAYS_WINDOW), addDaysToDateKey(date, OTHER_DAYS_WINDOW)),
  ]);
  const settings = mapSettings(settingsRow);
  const holidaySet = new Set(holidays.map((holiday) => holiday.date));
  const shift = shiftFromSettings(settings);
  const window = shiftWindowOfDay(date, shift, holidaySet, null);
  const endTime = shift.endByWeekday[weekdayOfDateKey(date)];
  const lengthMinutes = shiftLengthMinutes(date, shift, holidaySet);

  // Vigentes del día: la última de cada alcance (hay una sola por el índice único).
  const extensions = nearby.filter((row) => row.workDate === date);
  const plantRow = extensions.filter((row) => row.workerId === null).at(-1) ?? null;
  const ownByWorker = new Map(extensions.filter((row) => row.workerId !== null).map((row) => [row.workerId, row]));
  const nameById = new Map(workers.map((worker) => [worker.id, worker.full_name]));
  const dayLabel = (dateKey: string, weekday: "long" | "short") =>
    new Intl.DateTimeFormat("es-CO", { weekday, day: "numeric", month: "long", timeZone: "UTC" }).format(
      new Date(`${dateKey}T12:00:00Z`),
    );

  // Otros días cercanos con ajustes: "Planta +1 h · Ana no vino · Beto −2 h".
  const otherDays = new Map<string, string[]>();
  for (const row of nearby) {
    if (row.workDate === date) continue;
    const dayEnd = shift.endByWeekday[weekdayOfDateKey(row.workDate)];
    const dayLength = shiftLengthMinutes(row.workDate, shift, holidaySet) ?? 0;
    const who = row.workerId === null ? "Planta" : (nameById.get(row.workerId) ?? "Operario");
    const what =
      row.extraMinutes === 0
        ? "sin extensión"
        : row.extraMinutes > 0
          ? `+${formatExtraMinutes(row.extraMinutes)}${dayEnd ? ` (hasta ${clockAfter(dayEnd, row.extraMinutes)})` : ""}`
          : isFullDayShorten(row.extraMinutes, dayLength)
            ? row.workerId === null
              ? "día completo recortado"
              : "no vino"
            : `−${formatExtraMinutes(-row.extraMinutes)}`;
    otherDays.set(row.workDate, [...(otherDays.get(row.workDate) ?? []), `${who} ${what}`]);
  }

  const prevDate = addDaysToDateKey(date, -1);
  const nextDate = addDaysToDateKey(date, 1);
  const extensionCard: ShiftExtensionCardProps = {
    date,
    dateLabel: dayLabel(date, "long"),
    isToday: date === today,
    prevDate: prevDate >= minDate ? prevDate : null,
    nextDate: nextDate <= maxDate ? nextDate : null,
    minDate,
    maxDate,
    shift: window && endTime && lengthMinutes ? { start: settings.shiftStart, end: endTime, lengthMinutes } : null,
    noShiftReason: holidaySet.has(date) ? "es festivo, no hay jornada" : "no hay jornada",
    plant: plantRow ? { id: plantRow.id, minutes: plantRow.extraMinutes } : null,
    workers: workers
      .filter((worker) => worker.is_active)
      .map((worker) => {
        const own = ownByWorker.get(worker.id);
        return { id: worker.id, name: worker.full_name, own: own ? { id: own.id, minutes: own.extraMinutes } : null };
      }),
    maxMinutes: maxExtensionMinutes(date, shift, holidaySet) ?? 0,
    otherDays: [...otherDays.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([dateKey, items]) => ({ date: dateKey, label: dayLabel(dateKey, "short"), summary: items.join(" · ") })),
    error: jornada ?? null,
  };

  return (
    <AdminShell>
      <div className="mb-4">
        <ShiftExtensionCard {...extensionCard} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Operarios</CardTitle>
        </CardHeader>
        <CardContent>
          {error === "en-curso" && (
            <p role="alert" className="mb-4 rounded-[2px] border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
              No se puede eliminar: el operario tiene una actividad en curso. Debe terminarla primero.
            </p>
          )}
          <WorkersManager workers={workers} />
        </CardContent>
      </Card>
    </AdminShell>
  );
}
