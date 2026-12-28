import { describe, expect, it } from "vitest";
import { DeleteMeDtoSchema } from "./delete-me.dto";

describe("DeleteMeDtoSchema", () => {
  it("parses a password", () => {
    expect(DeleteMeDtoSchema.parse({ password: "hunter2" })).toEqual({ password: "hunter2" });
  });

  it("rejects a missing or an empty password", () => {
    expect(() => DeleteMeDtoSchema.parse({})).toThrow();
    expect(() => DeleteMeDtoSchema.parse({ password: "" })).toThrow();
  });

  it("rejects a password of more than 1024 characters", () => {
    expect(() => DeleteMeDtoSchema.parse({ password: "a".repeat(1025) })).toThrow();
  });
});
