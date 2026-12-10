import type { Metadata } from "next";
import { AdminShell } from "@/components/app-shell";
import { ConfigWarning } from "@/components/config-warning";
import { ExcelImportGuide } from "@/components/admin/excel-import-guide";

export const metadata: Metadata = { title: "Importar XTENSOR" };
import { ExcelImportManager } from "@/components/admin/excel-import-manager";
import { hasSupabaseConfig } from "@/lib/env";
import { listCatalog, listColors, listHolidays } from "@/services/catalog";
import { listCalculatedMachines } from "@/services/machines";
import { getSettings, mapSettings } from "@/services/settings";
import { requireAdminPage } from "@/lib/admin-auth";

export default async function ImportQuotePage() {
  await requireAdminPage();
  if (!hasSupabaseConfig()) {
    return (
      <AdminShell>
        <ConfigWarning surface="Importar cotización" />
      </AdminShell>
    );
  }

  const settings = mapSettings(await getSettings());
  const [catalog, holidays, colors] = await Promise.all([listCatalog(), listHolidays(), listColors()]);
  const machines = await listCalculatedMachines({ settings, holidays, status: "in_production" });

  const queueEndDate =
    machines.reduce<string | null>((latest, machine) => {
      if (!machine.estimatedDate) return latest;
      return !latest || machine.estimatedDate > latest ? machine.estimatedDate : latest;
    }, null) ?? new Date().toISOString().slice(0, 10);

  const catalogOptions = catalog
    .filter((item) => item.is_active)
    .map((item) => ({ id: item.id, code: item.code, name: item.name }));

  return (
    <AdminShell>
      <ExcelImportGuide templateHref="/admin/importar/plantilla" />
      <ExcelImportManager catalog={catalogOptions} colors={colors} queueEndDate={queueEndDate} />
    </AdminShell>
  );
}
