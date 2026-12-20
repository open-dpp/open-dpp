import { describe, expect, it } from "vitest";
import { meetsExpectedValue } from "./expected-value";

const MODEL_PATH = ["identifiersAndProductData", "batteryModelIdentifier"];
const MASS_PATH = ["identifiersAndProductData", "batteryMass"];

/** Reads the stored values of one Passport, keyed by their idShort path. */
function storedValues(values: Record<string, string | null>) {
  return (path: readonly string[]) => values[path.join(".")] ?? null;
}

function massOf(value: string | null, unit: string | null) {
  return storedValues({
    "identifiersAndProductData.batteryMass.gramKilogramValue": value,
    "identifiersAndProductData.batteryMass.gramKilogramUnit": unit,
  });
}

describe("meetsExpectedValue", () => {
  describe("a text", () => {
    const model = { type: "text", path: MODEL_PATH, equals: "NR-E36-17" } as const;

    it.each([["NR-E36-17"], ["  nr-e36-17 "], ["Nr-E36-17"]])(
      "ignores surrounding spaces and letter case: %j",
      (stored) => {
        const read = storedValues({ "identifiersAndProductData.batteryModelIdentifier": stored });

        expect(meetsExpectedValue(model, read)).toBe(true);
      },
    );

    it.each([["VB-E36-14"], ["NR-E36-1"], ["NR E36 17"], [""], [null]])(
      "is not met by %j",
      (stored) => {
        const read = storedValues({ "identifiersAndProductData.batteryModelIdentifier": stored });

        expect(meetsExpectedValue(model, read)).toBe(false);
      },
    );
  });

  describe("a mass, compared as a number", () => {
    const mass = { type: "mass", path: MASS_PATH, kilograms: 2.9 } as const;

    it.each([
      ["2.9", "kg"],
      ["2.90", "kg"],
      ["2900", "g"],
      ["2900.0", "g"],
      [" 2.9 ", " KG "],
    ])("is met by %j %j", (value, unit) => {
      expect(meetsExpectedValue(mass, massOf(value, unit))).toBe(true);
    });

    it.each([
      // "2.9" typed in German, where the point separates thousands
      ["29", "kg"],
      // the Template's example value
      ["2.6", "kg"],
      ["2.9", "g"],
      ["2900", "kg"],
      ["2.9", "lb"],
      ["2.9", null],
      ["", "kg"],
      [null, "kg"],
      ["abc", "kg"],
    ])("is not met by %j %j", (value, unit) => {
      expect(meetsExpectedValue(mass, massOf(value, unit))).toBe(false);
    });
  });
});
