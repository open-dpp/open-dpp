import type { ExpectedValue } from "./challenge";

/** The stored value at an idShort path of a Passport, from its submodel down; null if absent. */
export type ReadStoredValue = (path: readonly string[]) => string | null;

/** The kilograms in one unit of each unit the mass collections allow. */
const KILOGRAMS_PER_UNIT: Readonly<Record<string, number>> = { kg: 1, g: 0.001 };

/** Tolerates the rounding of converting grams, nothing a Participant could type. */
const MASS_TOLERANCE_KG = 1e-9;

function normalizedText(value: string): string {
  return value.trim().toLowerCase();
}

/** A stored Double as a number; the editor stores "2,9" typed in German as "2.9". */
function storedNumber(value: string | null): number | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : undefined;
}

function storedKilograms(path: readonly string[], read: ReadStoredValue): number | undefined {
  const value = storedNumber(read([...path, "gramKilogramValue"]));
  const unit = read([...path, "gramKilogramUnit"]);
  const kilogramsPerUnit = unit === null ? undefined : KILOGRAMS_PER_UNIT[normalizedText(unit)];
  return value === undefined || kilogramsPerUnit === undefined
    ? undefined
    : value * kilogramsPerUnit;
}

/**
 * Whether a Passport holds the value a Task asks for: a text ignoring surrounding spaces and
 * letter case, or a mass compared as a number in either unit.
 */
export function meetsExpectedValue(expected: ExpectedValue, read: ReadStoredValue): boolean {
  switch (expected.type) {
    case "text": {
      const stored = read(expected.path);
      return stored !== null && normalizedText(stored) === normalizedText(expected.equals);
    }
    case "mass": {
      const kilograms = storedKilograms(expected.path, read);
      return (
        kilograms !== undefined && Math.abs(kilograms - expected.kilograms) <= MASS_TOLERANCE_KG
      );
    }
  }
}
