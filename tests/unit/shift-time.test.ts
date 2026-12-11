import { describe, expect, it } from "vitest";
import {
  bogotaDateKey,
  effectiveWorkedMs,
  extensionMinutesFor,
  maxExtensionMinutes,
  ABSENT_MINUTES,
  shiftLengthMinutes,
  shiftStateAt,
  timerExtensions,
  toActiveShiftExtensions,
  type ShiftCalendar,
  type ShiftExtension,
} from "@/lib/shift-time";
import { availableShiftMinutes, shiftFromSettings, workedMinutes } from "@/services/labor-time";
import { DEFAULT_SETTINGS } from "@/services/calculations";

// Jornada real confirmada (settings en vivo): L-J 07:00-16:30, V 07:00-14:45,
// sábado y domingo sin turno, pausas 09:00 (15 min) y 12:30 (30 min).
// Semana del 7 dic 2026: lun 7, mar 8 (festivo: Inmaculada Concepción), jue 10, vie 11, sáb 12.
const settings = {
  ...DEFAULT_SETTINGS,
  shiftStart: "07:00",
  shiftEndMonThu: "16:30",
  shiftEndFri: "14:45",
  shiftEndSat: null,
  shiftBreaks: [
    { start: "09:00", minutes: 15 },
    { start: "12:30", minutes: 30 },
  ],
};
const holidays = new Set(["2026-12-08"]);
const WORKER_A = "worker-a";
const WORKER_B = "worker-b";

function at(local: string): number {
  return new Date(`${local}:00-05:00`).getTime();
}

function calendar(extensions: ShiftExtension[] = []): ShiftCalendar {
  return shiftFromSettings(settings, extensions);
}

function minutes(from: string, to: string, extensions: ShiftExtension[] = [], workerId: string | null = WORKER_A) {
  return effectiveWorkedMs(at(from), at(to), calendar(extensions), holidays, workerId) / 60_000;
}

describe("effectiveWorkedMs (jornada de planta)", () => {
  it("freezes during the breaks", () => {
    expect(minutes("2026-12-10T08:50", "2026-12-10T09:20")).toBe(10 + 5);
    expect(minutes("2026-12-10T12:00", "2026-12-10T13:30")).toBe(30 + 30);
    // Jueves completo: 9 h 30 menos 45 min de pausas.
    expect(minutes("2026-12-10T00:00", "2026-12-11T00:00")).toBe(525);
  });

  it("stops after the shift end and resumes on the next work day (session open overnight)", () => {
    // Jue 16:00 → vie 07:30: 30 min el jueves + 30 min el viernes.
    expect(minutes("2026-12-10T16:00", "2026-12-11T07:30")).toBe(60);
  });

  it("ends Friday at 14:45", () => {
    expect(minutes("2026-12-11T14:00", "2026-12-11T16:00")).toBe(45);
  });

  it("counts zero on Saturday, Sunday and holidays, and resumes on Monday", () => {
    expect(minutes("2026-12-12T08:00", "2026-12-12T12:00")).toBe(0);
    expect(minutes("2026-12-08T08:00", "2026-12-08T12:00")).toBe(0);
    // Vie 14:00 → lun 7:30 (14 dic): 45 min viernes + 30 min lunes.
    expect(minutes("2026-12-11T14:00", "2026-12-14T07:30")).toBe(75);
  });

  it("matches the report clipping (workedMinutes) for the same interval", () => {
    const shift = calendar([{ date: "2026-12-10", workerId: null, extraMinutes: 45 }]);
    const from = "2026-12-09T15:10:00-05:00";
    const to = "2026-12-11T10:03:00-05:00";
    expect(workedMinutes(from, to, shift, holidays, WORKER_A)).toBe(
      effectiveWorkedMs(new Date(from).getTime(), new Date(to).getTime(), shift, holidays, WORKER_A) / 60_000,
    );
  });
});

describe("Alargar jornada", () => {
  const plantHour: ShiftExtension = { date: "2026-12-10", workerId: null, extraMinutes: 60 };

  it("a plant-wide extension moves the end for every worker", () => {
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", [plantHour], WORKER_A)).toBe(90);
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", [plantHour], WORKER_B)).toBe(90);
    // Otro día no cambia.
    expect(minutes("2026-12-09T16:00", "2026-12-09T18:00", [plantHour], WORKER_A)).toBe(30);
    expect(availableShiftMinutes("2026-12-10", calendar([plantHour]), holidays, WORKER_A)).toBe(525 + 60);
  });

  it("a worker's own extension overrides the plant-wide one for that worker only", () => {
    const extensions: ShiftExtension[] = [plantHour, { date: "2026-12-10", workerId: WORKER_A, extraMinutes: 30 }];
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", extensions, WORKER_A)).toBe(60);
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", extensions, WORKER_B)).toBe(90);
    // Más larga que la de la planta también reemplaza.
    const longer: ShiftExtension[] = [plantHour, { date: "2026-12-10", workerId: WORKER_A, extraMinutes: 120 }];
    expect(minutes("2026-12-10T16:00", "2026-12-10T20:00", longer, WORKER_A)).toBe(150);
  });

  it("'No extender' (worker 0) keeps that worker at the normal end even if the plant is extended", () => {
    const extensions: ShiftExtension[] = [plantHour, { date: "2026-12-10", workerId: WORKER_A, extraMinutes: 0 }];
    expect(extensionMinutesFor(extensions, "2026-12-10", WORKER_A)).toBe(0);
    expect(extensionMinutesFor(extensions, "2026-12-10", WORKER_B)).toBe(60);
    // A se congela a las 16:30; B sigue hasta las 17:30.
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", extensions, WORKER_A)).toBe(30);
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", extensions, WORKER_B)).toBe(90);
    expect(shiftStateAt(at("2026-12-10T16:45"), calendar(extensions), holidays, WORKER_A)).toMatchObject({ reason: "off" });
    expect(availableShiftMinutes("2026-12-10", calendar(extensions), holidays, WORKER_A)).toBe(525);
    // La fila de 0 del operario cuenta como vigente; una de planta en 0 no vale.
    expect(
      toActiveShiftExtensions([
        { workDate: "2026-12-10", workerId: WORKER_A, extraMinutes: 0, cancelledAt: null },
        { workDate: "2026-12-10", workerId: null, extraMinutes: 0, cancelledAt: null },
      ]),
    ).toEqual([{ date: "2026-12-10", workerId: WORKER_A, extraMinutes: 0 }]);
  });

  it("a worker-only extension does not affect other workers", () => {
    const extensions: ShiftExtension[] = [{ date: "2026-12-10", workerId: WORKER_A, extraMinutes: 60 }];
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", extensions, WORKER_A)).toBe(90);
    expect(minutes("2026-12-10T16:00", "2026-12-10T18:00", extensions, WORKER_B)).toBe(30);
  });

  it("ignores cancelled extensions (falls back to the plant, or to the normal end)", () => {
    const rows = [
      { workDate: "2026-12-10", workerId: null, extraMinutes: 60, cancelledAt: null },
      { workDate: "2026-12-10", workerId: WORKER_A, extraMinutes: 180, cancelledAt: "2026-12-10T16:00:00-05:00" },
    ];
    const active = toActiveShiftExtensions(rows);
    expect(active).toEqual([plantHour]);
    expect(minutes("2026-12-10T16:00", "2026-12-10T20:00", active, WORKER_A)).toBe(90);

    const allCancelled = toActiveShiftExtensions([{ ...rows[0], cancelledAt: "2026-12-10T15:00:00-05:00" }]);
    expect(minutes("2026-12-10T16:00", "2026-12-10T20:00", allCancelled, WORKER_A)).toBe(30);
  });

  it("an extension added after the shift ended counts from the normal end until the extra time is used", () => {
    // Timer corriendo desde las 16:00; a las 17:00 el admin alarga 1 h.
    // Antes de la extensión el cronómetro estaba quieto a los 30 min.
    expect(minutes("2026-12-10T16:00", "2026-12-10T17:00", [])).toBe(30);
    // Con la extensión, 16:30-17:30 cuenta: 60 min a las 17:00 y se congela en 90 a las 17:30.
    expect(minutes("2026-12-10T16:00", "2026-12-10T17:00", [plantHour])).toBe(60);
    expect(minutes("2026-12-10T16:00", "2026-12-10T19:00", [plantHour])).toBe(90);
  });

  it("has no effect on a day without shift", () => {
    const saturday: ShiftExtension = { date: "2026-12-12", workerId: null, extraMinutes: 120 };
    expect(minutes("2026-12-12T08:00", "2026-12-12T20:00", [saturday])).toBe(0);
    expect(maxExtensionMinutes("2026-12-12", calendar(), holidays)).toBeNull();
    expect(maxExtensionMinutes("2026-12-08", calendar(), holidays)).toBeNull();
    // Jueves: de 16:30 hasta las 23:59.
    expect(maxExtensionMinutes("2026-12-10", calendar(), holidays)).toBe(7 * 60 + 29);
  });

  it("resolves the minutes per worker", () => {
    const extensions: ShiftExtension[] = [plantHour, { date: "2026-12-10", workerId: WORKER_A, extraMinutes: 30 }];
    expect(extensionMinutesFor(extensions, "2026-12-10", WORKER_A)).toBe(30);
    expect(extensionMinutesFor(extensions, "2026-12-10", WORKER_B)).toBe(60);
    expect(extensionMinutesFor(extensions, "2026-12-10", null)).toBe(60);
    expect(extensionMinutesFor(extensions, "2026-12-11", WORKER_A)).toBe(0);
  });
});

describe("Recortar jornada (permiso, incapacidad, no vino)", () => {
  it("lowers the available minutes from the end of the day", () => {
    const twoHours: ShiftExtension[] = [{ date: "2026-12-10", workerId: WORKER_A, extraMinutes: -120 }];
    expect(availableShiftMinutes("2026-12-10", calendar(twoHours), holidays, WORKER_A)).toBe(525 - 120);
    expect(availableShiftMinutes("2026-12-10", calendar(twoHours), holidays, WORKER_B)).toBe(525);
    // "No vino": nada disponible ese día.
    const absent: ShiftExtension[] = [{ date: "2026-12-10", workerId: WORKER_A, extraMinutes: ABSENT_MINUTES }];
    expect(availableShiftMinutes("2026-12-10", calendar(absent), holidays, WORKER_A)).toBe(0);
    // Recorte de la planta: baja a todos, salvo quien tenga su propio ajuste.
    const plant: ShiftExtension[] = [
      { date: "2026-12-10", workerId: null, extraMinutes: -240 },
      { date: "2026-12-10", workerId: WORKER_A, extraMinutes: 0 },
    ];
    expect(availableShiftMinutes("2026-12-10", calendar(plant), holidays, WORKER_B)).toBe(525 - 240 + 30);
    expect(availableShiftMinutes("2026-12-10", calendar(plant), holidays, WORKER_A)).toBe(525);
  });

  it("never cuts the timers: worked time still counts until the normal close", () => {
    const extensions: ShiftExtension[] = [
      { date: "2026-12-10", workerId: null, extraMinutes: 60 },
      { date: "2026-12-10", workerId: WORKER_A, extraMinutes: ABSENT_MINUTES },
    ];
    // A tiene su recorte: no se le alarga, pero lo que registró cuenta hasta las 16:30.
    expect(minutes("2026-12-10T07:00", "2026-12-10T18:00", extensions, WORKER_A)).toBe(525);
    expect(minutes("2026-12-10T07:00", "2026-12-10T18:00", extensions, WORKER_B)).toBe(525 + 60);
    expect(shiftStateAt(at("2026-12-10T10:00"), calendar(extensions), holidays, WORKER_A)).toEqual({ working: true });
  });

  it("the iPad gets the recortes as 'No extender' (worker) or not at all (plant)", () => {
    expect(
      timerExtensions([
        { date: "2026-12-10", workerId: null, extraMinutes: -60 },
        { date: "2026-12-10", workerId: WORKER_A, extraMinutes: ABSENT_MINUTES },
        { date: "2026-12-10", workerId: WORKER_B, extraMinutes: 30 },
      ]),
    ).toEqual([
      { date: "2026-12-10", workerId: WORKER_A, extraMinutes: 0 },
      { date: "2026-12-10", workerId: WORKER_B, extraMinutes: 30 },
    ]);
  });

  it("keeps negative rows as active and knows each day's length", () => {
    expect(
      toActiveShiftExtensions([{ workDate: "2026-12-10", workerId: WORKER_A, extraMinutes: -90, cancelledAt: null }]),
    ).toEqual([{ date: "2026-12-10", workerId: WORKER_A, extraMinutes: -90 }]);
    const shift = shiftFromSettings(settings);
    expect(shiftLengthMinutes("2026-12-10", shift, holidays)).toBe(570);
    expect(shiftLengthMinutes("2026-12-11", shift, holidays)).toBe(465);
    expect(shiftLengthMinutes("2026-12-08", shift, holidays)).toBeNull();
  });
});

describe("shiftStateAt (aviso del cronómetro en el iPad)", () => {
  const shift = calendar([{ date: "2026-12-10", workerId: WORKER_A, extraMinutes: 30 }]);

  it("says why the timer is frozen", () => {
    expect(shiftStateAt(at("2026-12-10T08:00"), shift, holidays, WORKER_A)).toEqual({ working: true });
    expect(shiftStateAt(at("2026-12-10T09:05"), shift, holidays, WORKER_A)).toMatchObject({
      reason: "break",
      label: "En pausa (descanso)",
    });
    expect(shiftStateAt(at("2026-12-10T12:45"), shift, holidays, WORKER_A)).toMatchObject({
      reason: "break",
      label: "En pausa (almuerzo)",
    });
    expect(shiftStateAt(at("2026-12-10T06:59"), shift, holidays, WORKER_A)).toMatchObject({ label: "Fuera de turno" });
    expect(shiftStateAt(at("2026-12-12T10:00"), shift, holidays, WORKER_A)).toMatchObject({ reason: "off" });
    expect(shiftStateAt(at("2026-12-08T10:00"), shift, holidays, WORKER_A)).toMatchObject({ reason: "off" });
  });

  it("keeps running during the worker's extension and stops when it is used", () => {
    expect(shiftStateAt(at("2026-12-10T16:45"), shift, holidays, WORKER_A)).toEqual({ working: true });
    expect(shiftStateAt(at("2026-12-10T16:45"), shift, holidays, WORKER_B)).toMatchObject({ reason: "off" });
    expect(shiftStateAt(at("2026-12-10T17:00"), shift, holidays, WORKER_A)).toMatchObject({ reason: "off" });
  });

  it("uses Bogotá dates regardless of the process time zone", () => {
    // 23:30 en Bogotá = 04:30 UTC del día siguiente.
    expect(bogotaDateKey(at("2026-12-10T23:30"))).toBe("2026-12-10");
    expect(bogotaDateKey(at("2026-12-11T00:00"))).toBe("2026-12-11");
  });
});
