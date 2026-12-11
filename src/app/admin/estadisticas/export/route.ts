import { buildProductivityWorkbook } from "@/services/excel";
import { listHolidays } from "@/services/catalog";
import { getSettings, mapSettings } from "@/services/settings";
import { getStatisticsDashboard, resolveStatisticsRange } from "@/services/statistics";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return new Response("No autorizado.", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const range = resolveStatisticsRange(searchParams.get("rango") ?? undefined);
  const settings = mapSettings(await getSettings());
  const holidays = await listHolidays();
  const dashboard = await getStatisticsDashboard({ range, settings, holidays, productivityLimit: null });

  const buffer = await buildProductivityWorkbook(dashboard.productivityByMachine);
  const date = new Date().toISOString().slice(0, 10);
  const filename = `productividad - ${dashboard.range.preset} - ${date}.xlsx`;

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
