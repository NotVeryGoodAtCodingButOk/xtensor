import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  clockAfter,
  formatExtraMinutes,
  isFullDayShorten,
  parseExtensionMinutes,
  parseShortenMinutes,
  resolveAdjustDate,
} from "@/lib/shift-extension-form";
import { ABSENT_MINUTES } from "@/lib/shift-time";

// Vitest compila JSX con el runtime clásico: el componente necesita React global.
(globalThis as { React?: typeof React }).React = React;

vi.mock("@/app/admin/operarios/actions", () => ({
  setShiftExtensionAction: vi.fn(),
  cancelShiftExtensionAction: vi.fn(),
}));

describe("Alargar jornada: formulario", () => {
  it("reads a preset button or the custom h:min field", () => {
    expect(parseExtensionMinutes({ minutes: "90" }, 449)).toBe(90);
    expect(parseExtensionMinutes({ minutes: "custom", hours: "1", mins: "45" }, 449)).toBe(105);
    expect(parseExtensionMinutes({ minutes: "custom", hours: "", mins: "20" }, 449)).toBe(20);
    expect(parseExtensionMinutes({ minutes: "custom", hours: "2", mins: "" }, 449)).toBe(120);
  });

  it("'No extender' is 0 only for a worker", () => {
    expect(parseExtensionMinutes({ minutes: "none" }, 449, { allowZero: true })).toBe(0);
    expect(parseExtensionMinutes({ minutes: "none" }, 449)).toBeNull();
    // El campo libre en 0 sigue sin valer (para no extender está el botón).
    expect(parseExtensionMinutes({ minutes: "custom", hours: "0", mins: "0" }, 449, { allowZero: true })).toBeNull();
  });

  it("rejects zero, negatives, fractions, bad minutes and anything past midnight", () => {
    expect(parseExtensionMinutes({ minutes: "custom", hours: "", mins: "" }, 449)).toBeNull();
    expect(parseExtensionMinutes({ minutes: "0" }, 449)).toBeNull();
    expect(parseExtensionMinutes({ minutes: "-30" }, 449)).toBeNull();
    expect(parseExtensionMinutes({ minutes: "custom", hours: "1.5", mins: "0" }, 449)).toBeNull();
    expect(parseExtensionMinutes({ minutes: "custom", hours: "1", mins: "75" }, 449)).toBeNull();
    expect(parseExtensionMinutes({ minutes: "custom", hours: "8", mins: "0" }, 449)).toBeNull();
    expect(parseExtensionMinutes({ minutes: "abc" }, 449)).toBeNull();
  });

  it("formats the extra time and the new closing time", () => {
    expect(formatExtraMinutes(30)).toBe("30 min");
    expect(formatExtraMinutes(60)).toBe("1 h");
    expect(formatExtraMinutes(90)).toBe("1 h 30");
    expect(formatExtraMinutes(185)).toBe("3 h 05");
    expect(clockAfter("16:30", 60)).toBe("17:30");
    expect(clockAfter("14:45", 90)).toBe("16:15");
  });
});

describe("Recortar jornada: formulario", () => {
  it("returns a negative number; the whole shift or more is 'No vino'", () => {
    expect(parseShortenMinutes({ minutes: "120" }, 570)).toBe(-120);
    expect(parseShortenMinutes({ minutes: "custom", hours: "3", mins: "15" }, 570)).toBe(-195);
    expect(parseShortenMinutes({ minutes: "absent" }, 570)).toBe(ABSENT_MINUTES);
    expect(parseShortenMinutes({ minutes: "custom", hours: "9", mins: "30" }, 570)).toBe(ABSENT_MINUTES);
    expect(parseShortenMinutes({ minutes: "custom", hours: "0", mins: "0" }, 570)).toBeNull();
    expect(parseShortenMinutes({ minutes: "none" }, 570)).toBeNull();
    expect(isFullDayShorten(ABSENT_MINUTES, 570)).toBe(true);
    expect(isFullDayShorten(-120, 570)).toBe(false);
    expect(isFullDayShorten(60, 570)).toBe(false);
  });

  it("accepts dates in the window around today; empty = today", () => {
    expect(resolveAdjustDate("", "2026-12-11")).toBe("2026-12-11");
    expect(resolveAdjustDate("2026-12-07", "2026-12-11")).toBe("2026-12-07");
    expect(resolveAdjustDate("2026-02-30", "2026-12-11")).toBeNull();
    expect(resolveAdjustDate("2025-01-01", "2026-12-11")).toBeNull();
    expect(resolveAdjustDate("2027-06-01", "2026-12-11")).toBeNull();
    expect(resolveAdjustDate("ayer", "2026-12-11")).toBeNull();
  });
});

const cardBase = {
  date: "2026-12-10",
  dateLabel: "jueves, 10 de diciembre",
  isToday: true,
  prevDate: "2026-12-09",
  nextDate: "2026-12-11",
  minDate: "2026-08-12",
  maxDate: "2027-02-08",
  noShiftReason: "no hay jornada",
  maxMinutes: 449,
  otherDays: [],
  error: null,
};

describe("ShiftExtensionCard", () => {
  it("shows the plant state, worker overrides and the buttons", async () => {
    const { ShiftExtensionCard } = await import("@/components/admin/shift-extension-card");
    const html = renderToStaticMarkup(
      createElement(ShiftExtensionCard, {
        ...cardBase,
        shift: { start: "07:00", end: "16:30", lengthMinutes: 570 },
        plant: { id: "p1", minutes: 60 },
        workers: [
          { id: "w1", name: "Ana", own: { id: "e1", minutes: 120 } },
          { id: "w2", name: "Beto", own: null },
          { id: "w3", name: "Juan", own: { id: "e3", minutes: 0 } },
          { id: "w4", name: "Luis", own: { id: "e4", minutes: ABSENT_MINUTES } },
          { id: "w5", name: "Rosa", own: { id: "e5", minutes: -120 } },
        ],
      }),
    );
    expect(html).toContain("Alargar o recortar jornada");
    expect(html).toContain("Planta: hasta 17:30 (+1 h)");
    expect(html).toContain("Ana hasta 18:30");
    expect(html).toContain("como la planta, hasta 17:30");
    expect(html).toContain("Juan sin extensión");
    expect(html).toContain("sin extensión, hasta 16:30");
    expect(html).toContain("Luis no vino (día completo)");
    expect(html).toContain("recortada 2 h (cuenta hasta 14:30)");
    // "No extender" y "No vino" solo por operario (5), no en la planta.
    expect(html.match(/No extender/g)).toHaveLength(5);
    expect(html.match(/No vino/g)?.length).toBeGreaterThanOrEqual(5);
    expect(html).toContain("Día completo");
    for (const label of ["+30 min", "+1 h", "+1 h 30", "+2 h", "+3 h", "−1 h", "−4 h", "Aplicar", "Recortar", "Cancelar", "Quitar", "Por operario"]) {
      expect(html).toContain(label);
    }
  });

  it("offers nothing on a day without shift", async () => {
    const { ShiftExtensionCard } = await import("@/components/admin/shift-extension-card");
    const html = renderToStaticMarkup(
      createElement(ShiftExtensionCard, {
        ...cardBase,
        dateLabel: "domingo, 13 de diciembre",
        shift: null,
        plant: null,
        workers: [{ id: "w1", name: "Ana", own: null }],
        maxMinutes: 0,
        otherDays: [{ date: "2026-12-07", label: "lunes, 7 de diciembre", summary: "Ana no vino" }],
      }),
    );
    expect(html).toContain("no hay jornada");
    expect(html).toContain("Ana no vino");
    expect(html).not.toContain("Aplicar");
  });
});
