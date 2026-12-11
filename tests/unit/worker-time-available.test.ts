import { describe, expect, it } from "vitest";
import type { FactoryShift } from "@/services/labor-time";
import { availableMinutesInRange } from "@/services/worker-time";

// 2026-06-01 es lunes. Jornada 07:00-16:00 con 1 h de pausa (8 h netas), sábado 07:00-13:00 (5 h netas).
const baseShift: FactoryShift = {
  start: "07:00",
  endByWeekday: { 0: null, 1: "16:00", 2: "16:00", 3: "16:00", 4: "16:00", 5: "16:00", 6: "13:00" },
  breaks: [{ start: "12:00", minutes: 60 }],
};
const noHolidays = new Set<string>();
const week = { startIso: "2026-06-01T00:00:00-05:00", endIso: "2026-06-08T00:00:00-05:00" };
const hours = (value: number) => value * 60;

describe("availableMinutesInRange", () => {
  it("clips an unfinished week to now (Mon + Tue + Wed until 13:00)", () => {
    const now = new Date("2026-06-03T13:00:00-05:00");
    expect(availableMinutesInRange(week, now, baseShift, noHolidays, "w1")).toBe(hours(8 + 8 + 5));
  });

  it("counts the whole week with Saturday once the period is over", () => {
    const now = new Date("2026-06-10T10:00:00-05:00");
    expect(availableMinutesInRange(week, now, baseShift, noHolidays, "w1")).toBe(hours(8 * 5 + 5));
  });

  it("sums a month", () => {
    const month = { startIso: "2026-06-01T00:00:00-05:00", endIso: "2026-07-01T00:00:00-05:00" };
    const now = new Date("2026-07-02T10:00:00-05:00");
    // 22 días entre semana x 8 h + 4 sábados x 5 h
    expect(availableMinutesInRange(month, now, baseShift, noHolidays, "w1")).toBe(hours(22 * 8 + 4 * 5));
  });

  it("gives 0 to a holiday", () => {
    const now = new Date("2026-06-10T10:00:00-05:00");
    expect(availableMinutesInRange(week, now, baseShift, new Set(["2026-06-02"]), "w1")).toBe(hours(8 * 4 + 5));
  });

  it("counts a worker only from their creation date", () => {
    const now = new Date("2026-06-10T10:00:00-05:00");
    // creado el jueves 09:00 -> jue 6 h (09-16 menos 1 h de pausa) + vie 8 h + sáb 5 h
    expect(availableMinutesInRange(week, now, baseShift, noHolidays, "w1", "2026-06-04T09:00:00-05:00")).toBe(
      hours(6 + 8 + 5),
    );
  });

  it("returns 0 when the range has not started or the worker was created after it", () => {
    expect(availableMinutesInRange(week, new Date("2026-05-30T10:00:00-05:00"), baseShift, noHolidays, "w1")).toBe(0);
    expect(
      availableMinutesInRange(week, new Date("2026-06-10T10:00:00-05:00"), baseShift, noHolidays, "w1", "2026-06-09T00:00:00-05:00"),
    ).toBe(0);
  });

  it("adds plant extensions; the worker's own override (incl. 0 = No extender) beats them", () => {
    const now = new Date("2026-06-10T10:00:00-05:00");
    const shift: FactoryShift = {
      ...baseShift,
      extensions: [
        { date: "2026-06-01", workerId: null, extraMinutes: 60 },
        { date: "2026-06-01", workerId: "w2", extraMinutes: 120 },
        { date: "2026-06-01", workerId: "w3", extraMinutes: 0 },
      ],
    };
    const base = 8 * 5 + 5;
    expect(availableMinutesInRange(week, now, shift, noHolidays, "w1")).toBe(hours(base + 1));
    expect(availableMinutesInRange(week, now, shift, noHolidays, "w2")).toBe(hours(base + 2));
    expect(availableMinutesInRange(week, now, shift, noHolidays, "w3")).toBe(hours(base));
  });

  it("subtracts recortes: a sick day ('No vino') and a short day", () => {
    const now = new Date("2026-06-10T10:00:00-05:00");
    const shift: FactoryShift = {
      ...baseShift,
      extensions: [
        { date: "2026-06-02", workerId: "w1", extraMinutes: -1440 },
        { date: "2026-06-03", workerId: "w1", extraMinutes: -1440 },
        { date: "2026-06-04", workerId: "w1", extraMinutes: -120 },
      ],
    };
    expect(availableMinutesInRange(week, now, shift, noHolidays, "w1")).toBe(hours(8 * 3 - 2 + 5));
    expect(availableMinutesInRange(week, now, shift, noHolidays, "w2")).toBe(hours(8 * 5 + 5));
  });

  it("takes a partial recorte off the end of today, not off the morning", () => {
    // Miércoles 10:00 con recorte de 2 h (sale a las 14:00): lleva 3 h disponibles, no 1 h.
    const now = new Date("2026-06-03T10:00:00-05:00");
    const shift: FactoryShift = { ...baseShift, extensions: [{ date: "2026-06-03", workerId: "w1", extraMinutes: -120 }] };
    expect(availableMinutesInRange(week, now, shift, noHolidays, "w1")).toBe(hours(8 + 8 + 3));
  });
});
