"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { parseExtensionMinutes } from "@/lib/shift-extension-form";
import { bogotaDateKey, maxExtensionMinutes } from "@/lib/shift-time";
import { listHolidays } from "@/services/catalog";
import { shiftFromSettings } from "@/services/labor-time";
import { getSettings, mapSettings } from "@/services/settings";
import { cancelShiftExtension, setShiftExtension } from "@/services/shift-extensions";

// "Alargar jornada de hoy". Siempre es el día de hoy en Bogotá (lo decide el
// servidor, nunca el navegador). Errores → ?jornada=<código> en la página.

const PAGE = "/admin/operarios";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function setShiftExtensionAction(formData: FormData) {
  await requireAdmin();
  const today = bogotaDateKey(Date.now());
  const workerIdRaw = String(formData.get("worker_id") ?? "");
  const workerId = workerIdRaw === "" ? null : workerIdRaw;
  if (workerId !== null && !UUID_PATTERN.test(workerId)) {
    redirect(`${PAGE}?jornada=invalida`);
  }

  const [settingsRow, holidays] = await Promise.all([getSettings(), listHolidays()]);
  const max = maxExtensionMinutes(
    today,
    shiftFromSettings(mapSettings(settingsRow)),
    new Set(holidays.map((holiday) => holiday.date)),
  );
  if (max === null) {
    redirect(`${PAGE}?jornada=sin-jornada`);
  }

  const minutes = parseExtensionMinutes(
    {
      minutes: formData.get("minutes")?.toString(),
      hours: formData.get("hours")?.toString(),
      mins: formData.get("mins")?.toString(),
    },
    max,
    // "No extender" (0) solo tiene sentido para un operario: deja su cierre normal.
    { allowZero: workerId !== null },
  );
  if (minutes === null) {
    redirect(`${PAGE}?jornada=invalida`);
  }

  await setShiftExtension({ workDate: today, workerId, extraMinutes: minutes });
  revalidatePath(PAGE);
  redirect(PAGE);
}

export async function cancelShiftExtensionAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (UUID_PATTERN.test(id)) {
    await cancelShiftExtension(id, bogotaDateKey(Date.now()));
  }
  revalidatePath(PAGE);
  redirect(PAGE);
}
