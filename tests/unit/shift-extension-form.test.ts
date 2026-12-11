import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { clockAfter, formatExtraMinutes, parseExtensionMinutes } from "@/lib/shift-extension-form";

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

describe("ShiftExtensionCard", () => {
  it("shows the plant state, worker overrides and the buttons", async () => {
    const { ShiftExtensionCard } = await import("@/components/admin/shift-extension-card");
    const html = renderToStaticMarkup(
      createElement(ShiftExtensionCard, {
        todayLabel: "jueves, 10 de diciembre",
        shift: { start: "07:00", end: "16:30" },
        noShiftReason: "hoy no hay jornada",
        plant: { id: "p1", minutes: 60 },
        workers: [
          { id: "w1", name: "Ana", own: { id: "e1", minutes: 120 } },
          { id: "w2", name: "Beto", own: null },
          { id: "w3", name: "Juan", own: { id: "e3", minutes: 0 } },
        ],
        maxMinutes: 449,
        error: null,
      }),
    );
    expect(html).toContain("Alargar jornada de hoy");
    expect(html).toContain("Planta: hasta 17:30 (+1 h)");
    expect(html).toContain("Ana hasta 18:30");
    expect(html).toContain("como la planta, hasta 17:30");
    expect(html).toContain("Juan sin extensión");
    expect(html).toContain("sin extensión, hasta 16:30");
    // "No extender" solo por operario (3), no en el formulario de la planta.
    expect(html.match(/No extender/g)).toHaveLength(3);
    for (const label of ["30 min", "1 h", "1 h 30", "2 h", "3 h", "Aplicar", "Cancelar", "Quitar", "Por operario"]) {
      expect(html).toContain(label);
    }
  });

  it("offers nothing on a day without shift", async () => {
    const { ShiftExtensionCard } = await import("@/components/admin/shift-extension-card");
    const html = renderToStaticMarkup(
      createElement(ShiftExtensionCard, {
        todayLabel: "sábado, 12 de diciembre",
        shift: null,
        noShiftReason: "hoy no hay jornada",
        plant: null,
        workers: [{ id: "w1", name: "Ana", own: null }],
        maxMinutes: 0,
        error: null,
      }),
    );
    expect(html).toContain("hoy no hay jornada");
    expect(html).not.toContain("Aplicar");
  });
});
