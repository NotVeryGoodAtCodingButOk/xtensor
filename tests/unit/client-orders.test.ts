import { describe, expect, it } from "vitest";
import { summarizeClientOrders } from "@/services/client-orders";

const clients = [
  { id: "old", created_at: "2026-06-01T00:00:00+00:00" },
  { id: "empty", created_at: "2026-11-01T00:00:00+00:00" },
  { id: "new", created_at: "2026-05-01T00:00:00+00:00" },
  { id: "mixed", created_at: "2026-05-01T00:00:00+00:00" },
];

const machines = [
  { client_id: "old", status: "shipped" as const, created_at: "2026-06-02T00:00:00+00:00" },
  { client_id: "new", status: "in_production" as const, created_at: "2026-12-10T00:00:00+00:00" },
  { client_id: "new", status: "pending" as const, created_at: "2026-12-01T00:00:00+00:00" },
  { client_id: "mixed", status: "shipped" as const, created_at: "2026-10-01T00:00:00+00:00" },
  { client_id: "mixed", status: "finished" as const, created_at: "2026-10-02T00:00:00+00:00" },
];

describe("summarizeClientOrders", () => {
  const result = summarizeClientOrders(clients, machines);

  it("sorts by most recent order, falling back to the client creation date", () => {
    expect(result.map((c) => c.id)).toEqual(["new", "empty", "mixed", "old"]);
    expect(result[0].lastOrderAt).toBe("2026-12-10T00:00:00+00:00");
    expect(result[1].lastOrderAt).toBe("2026-11-01T00:00:00+00:00");
  });

  it("tells whether the order was shipped", () => {
    const byId = Object.fromEntries(result.map((c) => [c.id, c]));
    expect(byId.old.orderStatus).toBe("shipped");
    expect(byId.new.orderStatus).toBe("pending");
    expect(byId.empty.orderStatus).toBe("none");
    expect(byId.mixed).toMatchObject({ orderStatus: "partial", shippedMachines: 1, totalMachines: 2 });
  });
});
