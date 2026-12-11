import type { Metadata } from "next";
import { AdminShell } from "@/components/app-shell";
import { ClientsManager } from "@/components/admin/clients-manager";

export const metadata: Metadata = { title: "Clientes XTENSOR" };
import { ConfigWarning } from "@/components/config-warning";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasSupabaseConfig } from "@/lib/env";
import { listClientOrderMachines, listClients } from "@/services/catalog";
import { summarizeClientOrders } from "@/services/client-orders";
import { buildClientUrl } from "@/services/clients";
import { requireAdminPage } from "@/lib/admin-auth";

export default async function ClientsPage() {
  await requireAdminPage();
  if (!hasSupabaseConfig()) {
    return (
      <AdminShell>
        <ConfigWarning surface="Clientes" />
      </AdminShell>
    );
  }

  const [clients, machines] = await Promise.all([listClients(), listClientOrderMachines()]);
  const clientsWithUrls = summarizeClientOrders(clients, machines).map((c) => ({
    ...c,
    clientUrl: buildClientUrl(c.magic_link_token),
  }));

  return (
    <AdminShell>
      <Card>
        <CardHeader>
          <CardTitle>Clientes y enlaces</CardTitle>
        </CardHeader>
        <CardContent>
          <ClientsManager clients={clientsWithUrls} />
        </CardContent>
      </Card>
    </AdminShell>
  );
}
