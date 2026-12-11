import { describe, expect, it } from "vitest";
import { filterBySerial, matchesSerial, serialQueryDigits } from "@/lib/floor/serial-search";

describe("búsqueda por serial (D12)", () => {
  it("matches the digits anywhere in the serial, ignoring anything that is not a digit", () => {
    expect(serialQueryDigits(" #12-3a ")).toBe("123");
    expect(matchesSerial(4123, "41")).toBe(true); // al inicio
    expect(matchesSerial(4123, "123")).toBe(true); // contenido
    expect(matchesSerial(4123, "124")).toBe(false);
    expect(matchesSerial(4123, "")).toBe(true);
  });

  it("filters keeping the queue order and returns everything without a query", () => {
    const machines = [{ serial: 2301 }, { serial: 1023 }, { serial: 777 }];
    expect(filterBySerial(machines, "23", (machine) => machine.serial)).toEqual([{ serial: 2301 }, { serial: 1023 }]);
    expect(filterBySerial(machines, "abc", (machine) => machine.serial)).toBe(machines);
  });
});
