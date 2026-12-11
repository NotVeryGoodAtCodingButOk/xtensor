import type { MachineStatus } from "@/types/database";

export type ClientOrderMachine = {
  client_id: string;
  status: MachineStatus;
  created_at: string;
};

export type ClientOrderStatus = "shipped" | "partial" | "pending" | "none";

export type ClientOrderSummary = {
  totalMachines: number;
  shippedMachines: number;
  orderStatus: ClientOrderStatus;
  /** Most recent machine registered for the client; the client's own creation date if it has none. */
  lastOrderAt: string;
};

/**
 * Adds the order status to each client and sorts them most recent order first,
 * so the clients that still need work (or their link) show at the top.
 */
export function summarizeClientOrders<C extends { id: string; created_at: string }>(
  clients: C[],
  machines: ClientOrderMachine[],
): (C & ClientOrderSummary)[] {
  const byClient = new Map<string, { total: number; shipped: number; last: string }>();
  for (const machine of machines) {
    const entry = byClient.get(machine.client_id) ?? { total: 0, shipped: 0, last: "" };
    entry.total += 1;
    if (machine.status === "shipped") entry.shipped += 1;
    if (machine.created_at > entry.last) entry.last = machine.created_at;
    byClient.set(machine.client_id, entry);
  }

  return clients
    .map((client) => {
      const entry = byClient.get(client.id);
      const total = entry?.total ?? 0;
      const shipped = entry?.shipped ?? 0;
      const orderStatus: ClientOrderStatus =
        total === 0 ? "none" : shipped === total ? "shipped" : shipped > 0 ? "partial" : "pending";
      return {
        ...client,
        totalMachines: total,
        shippedMachines: shipped,
        orderStatus,
        lastOrderAt: entry?.last || client.created_at,
      };
    })
    .sort((a, b) => b.lastOrderAt.localeCompare(a.lastOrderAt));
}
