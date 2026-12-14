import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { bogotaDateKey } from "@/lib/shift-time";

/**
 * Contador global que sube con cada escritura en las tablas que leen la planta
 * y la cartelera (triggers de 0044_data_version.sql). Leerlo cuesta una fila:
 * los sondeos lo comparan antes de volver a pedir todos los datos.
 */
export async function getDataVersion(): Promise<string> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("data_version").select("version").eq("id", 1).single();
  if (error) {
    throw new Error(`No se pudo leer la versión de los datos: ${error.message}`);
  }
  return String(data.version);
}

/**
 * Llave de caché para datos que dependen de la base, del día (festivos,
 * extensiones y ventanas que se recortan por fecha) y del código desplegado.
 */
export function dataCacheKey(version: string, now = Date.now(), deployment = process.env.VERCEL_DEPLOYMENT_ID ?? "dev") {
  return `v${version}-${bogotaDateKey(now)}-${deployment}`;
}
