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
import { bogotaDateKey, maxExtensionMinutes, shiftWindowOfDay, weekdayOfDateKey } from "@/lib/shift-time";
import { shiftFromSettings } from "@/services/labor-time";
import { getSettings, mapSettings } from "@/services/settings";
import { listShiftExtensionsForDate } from "@/services/shift-extensions";

export default async function WorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; jornada?: string }>;
}) {
  await requireAdminPage();
  const { error, jornada } = await searchParams;
  if (!hasSupabaseConfig()) {
    return (
      <AdminShell>
        <ConfigWarning surface="Operarios" />
      </AdminShell>
    );
  }

  const today = bogotaDateKey(Date.now());
  const [workers, settingsRow, holidays, extensions] = await Promise.all([
    listWorkers(),
    getSettings(),
    listHolidays(),
    listShiftExtensionsForDate(today),
  ]);
  const settings = mapSettings(settingsRow);
  const holidaySet = new Set(holidays.map((holiday) => holiday.date));
  const shift = shiftFromSettings(settings);
  const window = shiftWindowOfDay(today, shift, holidaySet, null);
  const endTime = shift.endByWeekday[weekdayOfDateKey(today)];

  // Vigentes de hoy: la última de cada alcance (hay una sola por el índice único).
  const plantRow = extensions.filter((row) => row.workerId === null).at(-1) ?? null;
  const ownByWorker = new Map(extensions.filter((row) => row.workerId !== null).map((row) => [row.workerId, row]));

  const extensionCard: ShiftExtensionCardProps = {
    todayLabel: new Intl.DateTimeFormat("es-CO", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "America/Bogota",
    }).format(new Date()),
    shift: window && endTime ? { start: settings.shiftStart, end: endTime } : null,
    noShiftReason: holidaySet.has(today) ? "hoy es festivo, no hay jornada" : "hoy no hay jornada",
    plant: plantRow ? { id: plantRow.id, minutes: plantRow.extraMinutes } : null,
    workers: workers
      .filter((worker) => worker.is_active)
      .map((worker) => {
        const own = ownByWorker.get(worker.id);
        return { id: worker.id, name: worker.full_name, own: own ? { id: own.id, minutes: own.extraMinutes } : null };
      }),
    maxMinutes: maxExtensionMinutes(today, shift, holidaySet) ?? 0,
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
