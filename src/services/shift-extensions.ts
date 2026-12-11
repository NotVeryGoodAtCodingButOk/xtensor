import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { toActiveShiftExtensions, type ShiftExtension } from "@/lib/shift-time";

// "Alargar o recortar jornada" (tabla shift_extensions; negativo = recorte).
// Solo se escribe desde el admin; los reportes y el snapshot del iPad leen las
// vigentes (no canceladas).

export type ShiftExtensionRow = {
  id: string;
  workDate: string;
  workerId: string | null;
  extraMinutes: number;
  createdAt: string;
};

/** Vigentes desde `fromDate` (incluida), la más vieja primero. Sin fecha: todas. */
export async function listActiveShiftExtensions(fromDate?: string): Promise<ShiftExtension[]> {
  return toActiveShiftExtensions(await listActiveRows(fromDate ? { from: fromDate } : {}));
}

/** Vigentes de un día, con id para cancelarlas desde el admin. */
export async function listShiftExtensionsForDate(workDate: string): Promise<ShiftExtensionRow[]> {
  return listActiveRows({ from: workDate, to: workDate });
}

/** Vigentes entre dos fechas (incluidas), con id. */
export async function listShiftExtensionsBetween(from: string, to: string): Promise<ShiftExtensionRow[]> {
  return listActiveRows({ from, to });
}

/**
 * Deja `extraMinutes` como la extensión vigente del alcance (planta si
 * workerId es null, o ese operario) para el día: cancela la anterior y crea
 * una nueva, así acortar o alargar deja historial.
 */
export async function setShiftExtension(input: { workDate: string; workerId: string | null; extraMinutes: number }) {
  const supabase = createSupabaseAdminClient();
  let cancel = supabase
    .from("shift_extensions")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("work_date", input.workDate)
    .is("cancelled_at", null);
  cancel = input.workerId === null ? cancel.is("worker_id", null) : cancel.eq("worker_id", input.workerId);
  const { error: cancelError } = await cancel;
  if (cancelError) {
    throw new Error(`No se pudo actualizar la jornada: ${cancelError.message}`);
  }

  const { error } = await supabase.from("shift_extensions").insert({
    work_date: input.workDate,
    worker_id: input.workerId,
    extra_minutes: input.extraMinutes,
  });
  if (error) {
    throw new Error(`No se pudo ajustar la jornada: ${error.message}`);
  }
}

/** Cancela un ajuste vigente de ese día (no toca los de otros días). */
export async function cancelShiftExtension(id: string, workDate: string) {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase
    .from("shift_extensions")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("work_date", workDate)
    .is("cancelled_at", null);
  if (error) {
    throw new Error(`No se pudo cancelar: ${error.message}`);
  }
}

async function listActiveRows(range: { from?: string; to?: string }): Promise<ShiftExtensionRow[]> {
  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("shift_extensions")
    .select("id, work_date, worker_id, extra_minutes, created_at")
    .is("cancelled_at", null)
    .order("created_at", { ascending: true });
  if (range.from) query = query.gte("work_date", range.from);
  if (range.to) query = query.lte("work_date", range.to);

  const { data, error } = await query;
  if (error) {
    // Antes de aplicar 0038 la tabla no existe: sin extensiones, pero los
    // reportes y el snapshot del iPad siguen funcionando.
    if (error.code === "42P01" || error.code === "PGRST205") {
      console.error("shift_extensions no existe todavía (migración 0038 pendiente)");
      return [];
    }
    throw new Error(`No se pudieron cargar las extensiones de jornada: ${error.message}`);
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    workDate: row.work_date,
    workerId: row.worker_id,
    extraMinutes: row.extra_minutes,
    createdAt: row.created_at,
  }));
}
