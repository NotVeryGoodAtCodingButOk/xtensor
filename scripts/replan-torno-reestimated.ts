/**
 * One-off: corre la Reestimada de la cola por el cambio de pesos de la etapa
 * Torno (migración 0039), igual que cualquier replan (planQueueReplan →
 * shiftReestimatedDates): cada máquina en producción mueve su Reestimada los
 * mismos días que se movió su Actualizada al pasar de 7 a 8 etapas.
 *
 * Correr JUSTO DESPUÉS de aplicar 0039 (necesita la etapa 8 en la base).
 *
 *   1) Simulación (por defecto, no escribe): calcula el plan, imprime
 *      serial / Actualizada antes → después / Reestimada antes → después y
 *      guarda el plan en el archivo de --plan.
 *        pnpm exec tsx scripts/replan-torno-reestimated.ts --dry-run --plan <archivo.json>
 *   2) Aplicar: lee ESE plan (no lo recalcula) y escribe.
 *        pnpm exec tsx scripts/replan-torno-reestimated.ts --apply --plan <archivo.json>
 *
 * Idempotente: --apply solo escribe una fila si su reestimated_date sigue
 * siendo la "antes" del plan (comparar y escribir en el mismo UPDATE). Una
 * segunda corrida no encuentra filas con el valor viejo y no mueve nada; si
 * alguien replanificó la cola entre la simulación y el apply, esa máquina se
 * salta y se reporta. Por eso el apply usa el plan guardado: recalcular
 * daría otra vez la diferencia 7 → 8 etapas y correría dos veces.
 */
import fs from "node:fs";
import path from "node:path";
import { createSupabaseAdminClient } from "../src/lib/supabase/admin";
import { loadQueueContext } from "../src/services/machines";
import { planTornoReplan, TORNO_STAGE_ID, type TornoReplanRow } from "../src/services/torno-replan";

type PlanFile = { createdAt: string; rows: TornoReplanRow[] };

function loadEnv() {
  const file = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

function parseArgs(argv: string[]) {
  const apply = argv.includes("--apply");
  if (apply && argv.includes("--dry-run")) throw new Error("Usa --dry-run o --apply, no los dos.");
  const planIndex = argv.indexOf("--plan");
  const planPath = planIndex >= 0 ? argv[planIndex + 1] : undefined;
  if (!planPath) throw new Error("Falta --plan <archivo.json> (la simulación lo escribe, el apply lo lee).");
  return { apply, planPath: path.resolve(planPath) };
}

function printPlan(rows: TornoReplanRow[]) {
  const changed = rows.filter((row) => row.reestimatedAfter !== row.reestimatedBefore);
  console.log("serial | Actualizada antes → después | Reestimada antes → después");
  for (const row of rows) {
    const mark = row.reestimatedAfter !== row.reestimatedBefore ? "  *" : "";
    console.log(
      `${row.serialNumber} | ${row.estimatedBefore} → ${row.estimatedAfter} | ${row.reestimatedBefore ?? "—"} → ${row.reestimatedAfter ?? "—"}${mark}`,
    );
  }
  console.log(`\n${changed.length} de ${rows.length} máquina(s) en producción cambian de Reestimada (*).`);
}

async function main() {
  loadEnv();
  const { apply, planPath } = parseArgs(process.argv.slice(2));
  const supabase = createSupabaseAdminClient();

  if (!apply) {
    const { data: torno, error } = await supabase.from("stages").select("id").eq("id", TORNO_STAGE_ID).maybeSingle();
    if (error) throw new Error(`No se pudieron cargar las etapas: ${error.message}`);
    if (!torno) throw new Error("La etapa Torno (id 8) no existe: aplica la migración 0039 primero.");

    const startDate = new Date();
    const rows = planTornoReplan(await loadQueueContext(supabase), startDate);
    printPlan(rows);
    const plan: PlanFile = { createdAt: startDate.toISOString(), rows };
    fs.writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`);
    console.log(`Plan guardado en ${planPath}. Simulación: no se escribió nada en la base.`);
    return;
  }

  const plan = JSON.parse(fs.readFileSync(planPath, "utf8")) as PlanFile;
  console.log(`Plan del ${plan.createdAt}.`);
  let updated = 0;
  const skipped: number[] = [];
  for (const row of plan.rows) {
    if (row.reestimatedAfter === row.reestimatedBefore || row.reestimatedAfter === null) continue;

    let query = supabase
      .from("machines")
      .update({ reestimated_date: row.reestimatedAfter })
      .eq("id", row.id)
      .eq("status", "in_production");
    query = row.reestimatedBefore === null ? query.is("reestimated_date", null) : query.eq("reestimated_date", row.reestimatedBefore);
    const { data, error } = await query.select("id");
    if (error) throw new Error(`No se pudo actualizar la máquina ${row.serialNumber}: ${error.message}`);

    if ((data ?? []).length === 1) {
      updated += 1;
      console.log(`${row.serialNumber}: ${row.reestimatedBefore ?? "—"} → ${row.reestimatedAfter}`);
    } else {
      skipped.push(row.serialNumber);
    }
  }

  console.log(`\nReestimada corrida en ${updated} máquina(s).`);
  if (skipped.length > 0) {
    console.log(
      `Sin cambio (ya aplicado, o la máquina cambió de Reestimada o salió de producción después de la simulación): ${skipped.join(", ")}`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
