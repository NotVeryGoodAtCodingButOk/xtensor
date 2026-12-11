"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { parseExtensionMinutes, parseShortenMinutes, resolveAdjustDate } from "@/lib/shift-extension-form";
import { bogotaDateKey, maxExtensionMinutes, shiftLengthMinutes } from "@/lib/shift-time";
import { listHolidays } from "@/services/catalog";
import { shiftFromSettings } from "@/services/labor-time";
import { getSettings, mapSettings } from "@/services/settings";
import { cancelShiftExtension, setShiftExtension } from "@/services/shift-extensions";

// "Alargar o recortar jornada". El día viene del formulario (hoy por defecto)
// y se valida contra hoy en Bogotá (lo decide el servidor, nunca el
// navegador). Errores → ?jornada=<código> en la página.

const PAGE = "/admin/operarios";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pageFor(date: string | null, today: string, error?: string) {
  const params = new URLSearchParams();
  if (date && date !== today) params.set("fecha", date);
  if (error) params.set("jornada", error);
  const query = params.toString();
  return query ? `${PAGE}?${query}` : PAGE;
}

export async function setShiftExtensionAction(formData: FormData) {
  await requireAdmin();
  const today = bogotaDateKey(Date.now());
  const date = resolveAdjustDate(formData.get("work_date")?.toString(), today);
  if (date === null) {
    redirect(pageFor(null, today, "fecha"));
  }
  const workerIdRaw = String(formData.get("worker_id") ?? "");
  const workerId = workerIdRaw === "" ? null : workerIdRaw;
  if (workerId !== null && !UUID_PATTERN.test(workerId)) {
    redirect(pageFor(date, today, "invalida"));
  }

  const [settingsRow, holidays] = await Promise.all([getSettings(), listHolidays()]);
  const shift = shiftFromSettings(mapSettings(settingsRow));
  const holidaySet = new Set(holidays.map((holiday) => holiday.date));
  const max = maxExtensionMinutes(date, shift, holidaySet);
  const length = shiftLengthMinutes(date, shift, holidaySet);
  if (max === null || length === null) {
    redirect(pageFor(date, today, "sin-jornada"));
  }

  const input = {
    minutes: formData.get("minutes")?.toString(),
    hours: formData.get("hours")?.toString(),
    mins: formData.get("mins")?.toString(),
  };
  const minutes =
    formData.get("direction") === "recortar"
      ? parseShortenMinutes(input, length)
      : // "No extender" (0) solo tiene sentido para un operario: deja su cierre normal.
        parseExtensionMinutes(input, max, { allowZero: workerId !== null });
  if (minutes === null) {
    redirect(pageFor(date, today, "invalida"));
  }

  await setShiftExtension({ workDate: date, workerId, extraMinutes: minutes });
  revalidatePath(PAGE);
  redirect(pageFor(date, today));
}

export async function cancelShiftExtensionAction(formData: FormData) {
  await requireAdmin();
  const today = bogotaDateKey(Date.now());
  const date = resolveAdjustDate(formData.get("work_date")?.toString(), today);
  const id = String(formData.get("id") ?? "");
  if (date !== null && UUID_PATTERN.test(id)) {
    await cancelShiftExtension(id, date);
  }
  revalidatePath(PAGE);
  redirect(pageFor(date, today));
}
