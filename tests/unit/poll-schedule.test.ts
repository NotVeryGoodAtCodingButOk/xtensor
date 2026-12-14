import { describe, expect, it } from "vitest";
import { isQuietHours } from "@/lib/poll-schedule";

/** Hora de Bogotá (UTC-5) → Date. */
const bogota = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 14, hh + 5, mm));

describe("isQuietHours", () => {
  it("polls during the shift and its margins (05:00–19:59 Bogotá)", () => {
    expect(isQuietHours(bogota(5, 0))).toBe(false);
    expect(isQuietHours(bogota(7, 0))).toBe(false);
    expect(isQuietHours(bogota(16, 30))).toBe(false);
    expect(isQuietHours(bogota(19, 59))).toBe(false);
  });

  it("stops at night (20:00–04:59 Bogotá)", () => {
    expect(isQuietHours(bogota(20, 0))).toBe(true);
    expect(isQuietHours(bogota(23, 30))).toBe(true);
    expect(isQuietHours(new Date(Date.UTC(2026, 11, 15, 7, 0)))).toBe(true); // 02:00
    expect(isQuietHours(new Date(Date.UTC(2026, 11, 15, 9, 59)))).toBe(true); // 04:59
  });
});
