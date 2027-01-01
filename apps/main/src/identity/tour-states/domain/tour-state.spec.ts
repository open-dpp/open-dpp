import { describe, expect, it } from "vitest";
import { ValueError } from "@open-dpp/exception";
import { TourState } from "./tour-state";

describe("TourState", () => {
  const finished = TourState.create({
    userId: "user-1",
    tour: "first-passport",
    status: "done",
    version: 2,
  });

  it("takes over the progress of a newer version as a new object", () => {
    const next = finished.withProgress({ status: "done", version: 3 });

    expect(next.toPlain()).toEqual({ ...finished.toPlain(), version: 3 });
    expect(finished.version).toBe(2);
  });

  it("ignores the progress of an older version", () => {
    expect(finished.withProgress({ status: "done", version: 1 })).toBe(finished);
  });

  it("survives the way to its plain form and back", () => {
    expect(TourState.fromPlain(finished.toPlain())).toEqual(finished);
  });

  it("refuses a state without a user", () => {
    expect(() => TourState.fromPlain({ ...finished.toPlain(), userId: "" })).toThrow(ValueError);
  });
});
