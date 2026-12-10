import type { Metadata } from "next";
import { AdminShell } from "@/components/app-shell";
import { ConfigWarning } from "@/components/config-warning";
import { DespachadosTablePanel } from "@/components/admin/despachados-table-panel";

export const metadata: Metadata = { title: "Despachados XTENSOR" };
import { hasSupabaseConfig } from "@/lib/env";
import { listHolidays } from "@/services/catalog";
import { attachMachineLabor } from "@/services/machine-labor";
import { listCalculatedMachines } from "@/services/machines";
import { getSettings, mapSettings } from "@/services/settings";
import { requireAdminPage } from "@/lib/admin-auth";

export default async function ShippedPage() {
  await requireAdminPage();
  if (!hasSupabaseConfig()) {
    return (
      <AdminShell>
        <ConfigWarning surface="Despachados" />
      </AdminShell>
    );
  }

  const settings = mapSettings(await getSettings());
  const holidays = await listHolidays();
  // H. máx con la venta y el % del equipo; H. finales = horas de producción de toda su vida.
  const machines = await attachMachineLabor(
    await listCalculatedMachines({
      settings,
      holidays,
      status: "shipped",
      shippedRetentionDays: settings.shippedRetentionDays,
    }),
    settings,
    { holidays },
  );

  return (
    <AdminShell>
      <div className="mb-5">
        <p className="xt-eyebrow">Administración</p>
        <h1 className="text-3xl font-bold">Despachados</h1>
        <p className="text-sm text-[var(--xt-steel)]">
          Histórico de despachos recientes. Se muestran los últimos {settings.shippedRetentionDays} días.
        </p>
      </div>
      <DespachadosTablePanel machines={machines} />
    </AdminShell>
  );
}
