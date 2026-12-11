import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteActivityType,
  listActivityTypes,
  DESCRIPTION_MAX_LENGTH,
  mapActivityType,
  normalizeDescription,
} from "@/services/activity-types";

type Row = { id: string; name: string; sort_order: number; is_active: boolean; deleted_at: string | null };
const db = vi.hoisted(() => ({ activities: [] as unknown[], sessionLinks: [] as unknown[] }));

vi.mock("@/lib/supabase/admin", () => ({
  /** Fake mínimo de PostgREST: filtros .is/.eq, .order y update().eq() sobre una tabla en memoria. */
  createSupabaseAdminClient: () => ({
    from(table: string) {
      if (table !== "activity_types") throw new Error(`tabla inesperada ${table}`);
      const rows = db.activities as Row[];
      const filters: Array<(row: Row) => boolean> = [];
      let patch: Partial<Row> | null = null;
      const run = () => {
        const matched = rows.filter((row) => filters.every((f) => f(row)));
        if (patch) matched.forEach((row) => Object.assign(row, patch));
        return { data: patch ? null : matched, error: null };
      };
      const builder: Record<string, unknown> = {
        select: () => builder,
        order: () => builder,
        update: (value: Partial<Row>) => ((patch = value), builder),
        is: (column: keyof Row, value: null) => (filters.push((row) => row[column] === value), builder),
        eq: (column: keyof Row, value: unknown) => (filters.push((row) => row[column] === value), builder),
        then: (resolve: (value: unknown) => unknown) => resolve(run()),
      };
      return builder;
    },
  }),
}));

function seed() {
  db.activities = [
    { id: "a1", name: "5S", description: null, sort_order: 1, allows_machine: false, is_active: true, created_at: "x", deleted_at: null },
    { id: "a2", name: "Torno", description: null, sort_order: 2, allows_machine: true, is_active: true, created_at: "x", deleted_at: null },
  ];
  // Torno tiene horas registradas.
  db.sessionLinks = [{ session_id: "s1", activity_type_id: "a2" }];
}

describe("activity type soft delete", () => {
  beforeEach(seed);

  it("keeps the row and its session links when the activity has hours", async () => {
    await deleteActivityType("a2");
    const torno = (db.activities as Row[]).find((row) => row.id === "a2")!;
    expect(torno.deleted_at).toEqual(expect.any(String));
    expect(torno.is_active).toBe(false);
    expect(db.activities).toHaveLength(2);
    expect(db.sessionLinks).toHaveLength(1);
  });

  it("hides deleted activities from the catalog and the floor list", async () => {
    await deleteActivityType("a2");
    expect((await listActivityTypes()).map((type) => type.name)).toEqual(["5S"]);
    expect((await listActivityTypes(true)).map((type) => type.name)).toEqual(["5S"]);
  });

  it("still resolves deleted names for stats with includeDeleted", async () => {
    await deleteActivityType("a2");
    const all = await listActivityTypes(false, true);
    expect(all.map((type) => type.name)).toEqual(["5S", "Torno"]);
  });
});

describe("activity type description", () => {
  it("trims, collapses spaces and turns empty into null", () => {
    expect(normalizeDescription("  Aseo,  orden y   limpieza ")).toBe("Aseo, orden y limpieza");
    expect(normalizeDescription("   ")).toBeNull();
    expect(normalizeDescription(undefined)).toBeNull();
  });

  it("rejects descriptions longer than the tablet allows", () => {
    expect(() => normalizeDescription("x".repeat(DESCRIPTION_MAX_LENGTH + 1))).toThrow(/máximo 120/);
    expect(normalizeDescription("x".repeat(DESCRIPTION_MAX_LENGTH))).toHaveLength(DESCRIPTION_MAX_LENGTH);
  });

  it("maps the description from the row", () => {
    const view = mapActivityType({
      id: "a1",
      name: "5S",
      description: "Aseo, orden, limpieza y mantenimiento de planta",
      sort_order: 1,
      allows_machine: false,
      is_active: true,
      created_at: "2026-09-17T13:21:07Z",
      deleted_at: null,
    });
    expect(view.description).toBe("Aseo, orden, limpieza y mantenimiento de planta");
  });
});
