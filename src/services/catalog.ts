import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

type CatalogRow = Database["public"]["Tables"]["equipment_catalog"]["Row"];

export async function listCatalog(): Promise<CatalogRow[]> {
  const supabase = createSupabaseAdminClient();

  // Paginate to work around any PostgREST max-rows project-level setting.
  const PAGE = 500;
  const rows: CatalogRow[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("equipment_catalog")
      .select("*")
      .order("code", { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) throw new Error(`No se pudo cargar el catálogo: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }

  return rows;
}

export async function createCustomEquipment(input: {
  name: string;
  line: string | null;
  defaultPriceCop: number | null;
}) {
  const supabase = createSupabaseAdminClient();
  const code = `CUSTOM-${Date.now()}`;
  const { data, error } = await supabase
    .from("equipment_catalog")
    .insert({
      code,
      name: input.name,
      line: input.line,
      default_price_cop: input.defaultPriceCop,
      is_custom: true,
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(`No se pudo crear el producto personalizado: ${error.message}`);
  }

  return data;
}

export async function listColors() {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("colors").select("*").order("name", { ascending: true });

  if (error) {
    throw new Error(`No se pudieron cargar los colores: ${error.message}`);
  }

  return data;
}

/**
 * Operarios eliminados (`deleted_at`) quedan ocultos salvo `includeDeleted`,
 * que usan las estadísticas para resolver nombres y costos del historial.
 */
export async function listWorkers(activeOnly = false, includeDeleted = false) {
  const supabase = createSupabaseAdminClient();
  let query = supabase.from("workers").select("*").order("full_name", { ascending: true });

  if (!includeDeleted) {
    query = query.is("deleted_at", null);
  }

  if (activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`No se pudieron cargar los operarios: ${error.message}`);
  }

  return data;
}

/** Un operario activo por id, solo con lo que pinta la planta (sin salario). */
export async function getActiveWorker(id: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("workers")
    .select("id, full_name, display_color")
    .eq("id", id)
    .eq("is_active", true)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo cargar el operario: ${error.message}`);
  }

  return data;
}

export async function listClients() {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("clients").select("*").order("name", { ascending: true });

  if (error) {
    throw new Error(`No se pudieron cargar los clientes: ${error.message}`);
  }

  return data;
}

/** client_id, status and created_at of every machine, for the clients page order status. */
export async function listClientOrderMachines() {
  const supabase = createSupabaseAdminClient();
  const PAGE = 1000;
  const rows: { client_id: string; status: Database["public"]["Tables"]["machines"]["Row"]["status"]; created_at: string }[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("machines")
      .select("client_id, status, created_at")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) throw new Error(`No se pudieron cargar las máquinas de los clientes: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

export async function listHolidays() {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("holidays").select("*").order("date", { ascending: true });

  if (error) {
    throw new Error(`No se pudieron cargar los festivos: ${error.message}`);
  }

  return data.map((holiday) => ({
    date: holiday.date,
    name: holiday.name,
    isCustom: holiday.is_custom,
  }));
}

export async function createColor(name: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("colors").insert({ name }).select("*").single();
  if (error) throw new Error(`No se pudo crear el color: ${error.message}`);
  return data;
}

export async function updateColor(id: string, name: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("colors").update({ name }).eq("id", id).select("*").single();
  if (error) throw new Error(`No se pudo actualizar el color: ${error.message}`);
  return data;
}

export async function deleteColor(id: string) {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("colors").delete().eq("id", id);
  if (error) throw new Error(`No se pudo eliminar el color: ${error.message}`);
}

export async function createWorker(input: {
  full_name: string;
  role: string;
  hourly_cost_cop: number | null;
  display_color: string | null;
  is_active: boolean;
}) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("workers").insert(input).select("*").single();
  if (error) throw new Error(`No se pudo crear el operario: ${error.message}`);
  return data;
}

export async function updateWorker(
  id: string,
  input: { full_name?: string; role?: string; hourly_cost_cop?: number | null; display_color?: string | null; is_active?: boolean },
) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("workers").update(input).eq("id", id).select("*").single();
  if (error) throw new Error(`No se pudo actualizar el operario: ${error.message}`);
  return data;
}

/**
 * Elimina al operario de las listas sin borrar la fila: su historial de horas,
 * etapas y costos sigue intacto. No se puede si tiene un cronómetro abierto.
 */
export async function deleteWorker(id: string): Promise<"deleted" | "in-progress"> {
  const supabase = createSupabaseAdminClient();
  const { count, error: openError } = await supabase
    .from("work_sessions")
    .select("id", { count: "exact", head: true })
    .eq("worker_id", id)
    .is("ended_at", null);
  if (openError) throw new Error(`No se pudo eliminar el operario: ${openError.message}`);
  if (count) return "in-progress";

  const { error } = await supabase
    .from("workers")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", id);
  if (error) throw new Error(`No se pudo eliminar el operario: ${error.message}`);
  return "deleted";
}

export async function createCatalogItem(input: {
  code: string;
  name: string;
  line: string | null;
  default_price_cop: number | null;
  /** % MO del equipo (fracción); null = usa el % general de Configuración. */
  labor_factor?: number | null;
}) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("equipment_catalog")
    .insert({ ...input, is_custom: false, is_active: true })
    .select("*")
    .single();
  if (error) throw new Error(`No se pudo crear el equipo: ${error.message}`);
  return data;
}

export async function updateCatalogItem(
  id: string,
  input: {
    code?: string;
    name?: string;
    line?: string | null;
    default_price_cop?: number | null;
    is_active?: boolean;
    /** % MO del equipo (fracción); null = usa el % general de Configuración. */
    labor_factor?: number | null;
  },
) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("equipment_catalog").update(input).eq("id", id).select("*").single();
  if (error) throw new Error(`No se pudo actualizar el equipo: ${error.message}`);
  return data;
}

/** % MO actual de un equipo (fracción o null), para saber si un cambio obliga a replanificar la cola. */
export async function getCatalogItemLaborFactor(id: string): Promise<number | null> {
  return (await getCatalogLaborFactors([id])).get(id) ?? null;
}

/** equipment_catalog.id → % MO propio (fracción) o null si usa el general. */
export async function getCatalogLaborFactors(ids: string[]): Promise<Map<string, number | null>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const result = new Map<string, number | null>();
  if (unique.length === 0) return result;

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("equipment_catalog").select("id, labor_factor").in("id", unique);
  if (error) throw new Error(`No se pudo cargar el % de mano de obra de los equipos: ${error.message}`);

  for (const row of data ?? []) {
    const value = row.labor_factor as number | string | null;
    result.set(row.id, value === null || value === undefined || value === "" ? null : Number(value));
  }
  return result;
}

export async function deleteCatalogItem(id: string) {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("equipment_catalog").delete().eq("id", id);
  if (error) {
    if (error.code === "23503") {
      throw new Error("No se puede eliminar este equipo porque tiene máquinas asociadas.");
    }
    throw new Error(`No se pudo eliminar el equipo: ${error.message}`);
  }
}

export async function createHoliday(date: string, name: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("holidays").insert({ date, name, is_custom: true }).select("*").single();
  if (error) throw new Error(`No se pudo crear el festivo: ${error.message}`);
  return data;
}

export async function deleteHoliday(date: string) {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("holidays").delete().eq("date", date);
  if (error) throw new Error(`No se pudo eliminar el festivo: ${error.message}`);
}
