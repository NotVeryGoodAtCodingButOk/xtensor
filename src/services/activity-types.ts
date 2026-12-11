import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { fetchAllPages } from "@/services/batching";
import type { Database } from "@/types/database";

export type ActivityTypeRow = Database["public"]["Tables"]["activity_types"]["Row"];

/** Catálogo de labores fuera de etapa: 5S, empaque/carga/instalación, arreglos, etc. */
export type ActivityTypeView = {
  id: string;
  name: string;
  /** Texto corto bajo el nombre en la tablet (p. ej. "Aseo, orden, limpieza y mantenimiento de planta"). */
  description: string | null;
  sortOrder: number;
  allowsMachine: boolean;
  isActive: boolean;
};

const NAME_MAX_LENGTH = 60;
export const DESCRIPTION_MAX_LENGTH = 120;

export function mapActivityType(row: ActivityTypeRow): ActivityTypeView {
  return {
    id: row.id,
    name: row.name,
    description: row.description?.trim() ? row.description.trim() : null,
    sortOrder: row.sort_order,
    allowsMachine: row.allows_machine,
    isActive: row.is_active,
  };
}

/**
 * Catálogo ordenado como se muestra en planta. `activeOnly` para la tablet.
 * Las actividades eliminadas (`deleted_at`) quedan ocultas salvo `includeDeleted`,
 * que usan las estadísticas para resolver nombres del historial.
 */
export async function listActivityTypes(activeOnly = false, includeDeleted = false): Promise<ActivityTypeView[]> {
  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("activity_types")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (!includeDeleted) {
    query = query.is("deleted_at", null);
  }

  if (activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`No se pudieron cargar las actividades: ${error.message}`);
  }

  return (data ?? []).map(mapActivityType);
}

export async function createActivityType(input: { name: string; allowsMachine: boolean; description?: string | null }) {
  const name = normalizeName(input.name);
  const description = normalizeDescription(input.description);
  const supabase = createSupabaseAdminClient();

  // Nueva actividad al final de la lista de planta.
  const { data: last, error: lastError } = await supabase
    .from("activity_types")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lastError) {
    throw new Error(`No se pudo crear la actividad: ${lastError.message}`);
  }

  const { data, error } = await supabase
    .from("activity_types")
    .insert({ name, description, allows_machine: input.allowsMachine, sort_order: (last?.sort_order ?? 0) + 1 })
    .select("*")
    .single();

  if (error) {
    throw new Error(friendlyActivityTypeError(error, "No se pudo crear la actividad"));
  }

  return mapActivityType(data);
}

export async function updateActivityType(
  id: string,
  input: { name?: string; allowsMachine?: boolean; isActive?: boolean; description?: string | null },
) {
  const supabase = createSupabaseAdminClient();
  const patch: Database["public"]["Tables"]["activity_types"]["Update"] = {};

  if (input.name !== undefined) patch.name = normalizeName(input.name);
  if (input.allowsMachine !== undefined) patch.allows_machine = input.allowsMachine;
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  if (input.description !== undefined) patch.description = normalizeDescription(input.description);

  const { data, error } = await supabase.from("activity_types").update(patch).eq("id", id).select("*").single();

  if (error) {
    throw new Error(friendlyActivityTypeError(error, "No se pudo actualizar la actividad"));
  }

  return mapActivityType(data);
}

/** activity_type_id → nº de sesiones vinculadas (las que no tienen uso no aparecen). */
export async function listActivityTypeUsage(): Promise<Record<string, number>> {
  const supabase = createSupabaseAdminClient();
  const rows = await fetchAllPages<{ activity_type_id: string }>("No se pudo consultar el uso de las actividades", (from, to) =>
    supabase
      .from("work_session_activity_types")
      .select("session_id, activity_type_id")
      .order("session_id", { ascending: true })
      .order("activity_type_id", { ascending: true })
      .range(from, to),
  );

  const usage: Record<string, number> = {};
  for (const row of rows) {
    usage[row.activity_type_id] = (usage[row.activity_type_id] ?? 0) + 1;
  }

  return usage;
}

/**
 * Elimina la actividad de las listas sin borrar la fila: las sesiones que ya
 * la usan conservan su nombre en el historial y las estadísticas. No se puede
 * si un operario tiene un cronómetro abierto en ella.
 */
export async function deleteActivityType(id: string): Promise<"deleted" | "in-progress"> {
  const supabase = createSupabaseAdminClient();
  const { count, error: openError } = await supabase
    .from("work_sessions")
    .select("id, work_session_activity_types!inner(activity_type_id)", { count: "exact", head: true })
    .eq("work_session_activity_types.activity_type_id", id)
    .is("ended_at", null);
  if (openError) {
    throw new Error(`No se pudo eliminar la actividad: ${openError.message}`);
  }
  if (count) return "in-progress";

  const { error } = await supabase
    .from("activity_types")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", id);

  if (error) {
    throw new Error(`No se pudo eliminar la actividad: ${error.message}`);
  }
  return "deleted";
}

function normalizeName(value: string): string {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) {
    throw new Error("Escribe el nombre de la actividad.");
  }
  if (name.length > NAME_MAX_LENGTH) {
    throw new Error(`El nombre debe tener máximo ${NAME_MAX_LENGTH} caracteres.`);
  }
  return name;
}

/** Texto corto bajo el nombre en la tablet; vacío = null. */
export function normalizeDescription(value: string | null | undefined): string | null {
  const description = (value ?? "").trim().replace(/\s+/g, " ");
  if (!description) {
    return null;
  }
  if (description.length > DESCRIPTION_MAX_LENGTH) {
    throw new Error(`La descripción debe tener máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`);
  }
  return description;
}

function friendlyActivityTypeError(error: { code?: string; message: string }, prefix: string): string {
  if (error.code === "23505") {
    return "Ya existe una actividad con ese nombre.";
  }
  return `${prefix}: ${error.message}`;
}
