/**
 * Sample markings for tests. They differ in every value, so that a filter on any of them tells
 * them apart.
 */
export const batteryMarking = {
  core: { version: "1.0.0" },
  productGroup: { code: "battery", version: "1.0.0" },
  productSubGroup: { code: "evb", version: "1.0.0" },
} as const;

export const textileMarking = {
  core: { version: "0.1.0" },
  productGroup: { code: "textile", version: "1.0.0-feb-27" },
} as const;
