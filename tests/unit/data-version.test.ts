import { beforeEach, describe, expect, it, vi } from "vitest";
import { dataCacheKey } from "@/services/data-version";

const mocks = vi.hoisted(() => ({
  version: "7",
  getFloorSnapshot: vi.fn(),
}));

vi.mock("@/lib/factory-session", () => ({ isFactoryUnlocked: async () => true }));
vi.mock("@/services/floor-snapshot", () => ({ getFloorSnapshot: mocks.getFloorSnapshot }));
vi.mock("@/services/data-version", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/data-version")>()),
  getDataVersion: async () => mocks.version,
}));

describe("dataCacheKey", () => {
  it("combines the data version, the Bogotá day and the deployment", () => {
    // 2026-12-15 03:00 UTC = 14 dic 22:00 en Bogotá.
    const at = Date.UTC(2026, 11, 15, 3, 0);
    expect(dataCacheKey("12", at, "dpl_1")).toBe("v12-2026-12-14-dpl_1");
    expect(dataCacheKey("13", at, "dpl_1")).not.toBe(dataCacheKey("12", at, "dpl_1"));
    expect(dataCacheKey("12", at, "dpl_2")).not.toBe(dataCacheKey("12", at, "dpl_1"));
  });
});

describe("GET /planta/api/piso", () => {
  beforeEach(() => {
    mocks.version = "7";
    mocks.getFloorSnapshot.mockReset();
    mocks.getFloorSnapshot.mockResolvedValue({ version: 1, serverTime: 1000, workers: [] });
  });

  it("returns 304 without building the snapshot when the data version is unchanged", async () => {
    const { GET } = await import("@/app/planta/api/piso/route");
    const first = await GET(new Request("http://x/planta/api/piso"));
    expect(first.status).toBe(200);
    expect(mocks.getFloorSnapshot).toHaveBeenCalledTimes(1);

    const etag = first.headers.get("etag")!;
    const second = await GET(new Request("http://x/planta/api/piso", { headers: { "if-none-match": etag } }));
    expect(second.status).toBe(304);
    expect(second.headers.get("x-server-time")).toBeTruthy();
    expect(mocks.getFloorSnapshot).toHaveBeenCalledTimes(1);
  });

  it("builds a new snapshot once the data version changes", async () => {
    const { GET } = await import("@/app/planta/api/piso/route");
    const etag = (await GET(new Request("http://x/planta/api/piso"))).headers.get("etag")!;

    mocks.version = "8";
    const next = await GET(new Request("http://x/planta/api/piso", { headers: { "if-none-match": etag } }));
    expect(next.status).toBe(200);
    expect(next.headers.get("etag")).not.toBe(etag);
    expect(mocks.getFloorSnapshot).toHaveBeenCalledTimes(2);
  });
});
