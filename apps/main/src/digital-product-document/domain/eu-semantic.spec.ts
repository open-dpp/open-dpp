import { ValueError } from "@open-dpp/exception";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { EuSemantic, EuSemanticSchema } from "./eu-semantic";

const electricVehicle = {
  core: { version: "1.0.0" },
  productGroup: { code: "battery", version: "1.0.0-feb-27" },
  productSubGroup: { code: "evb", version: "1.0.0" },
};

const textile = {
  core: { version: "1.0.0" },
  productGroup: { code: "textile", version: "0.1.0" },
};

describe("EuSemantic", () => {
  it("keeps a marking with a sub-group through plain data", () => {
    expect(EuSemantic.fromPlain(electricVehicle).toPlain()).toStrictEqual(electricVehicle);
  });

  it("leaves the sub-group out when there is none", () => {
    expect(EuSemantic.fromPlain(textile).toPlain()).toStrictEqual(textile);
  });
});

describe("EuSemantic sub-group rules", () => {
  it.each(["evb", "lmt", "ind"])("accepts the battery sub-group %s", (code) => {
    const plain = { ...electricVehicle, productSubGroup: { code, version: "1.0.0" } };
    expect(EuSemantic.fromPlain(plain).toPlain()).toStrictEqual(plain);
  });

  it("accepts battery without a sub-group", () => {
    const plain = { ...textile, productGroup: { code: "battery", version: "1.0.0" } };
    expect(EuSemantic.fromPlain(plain).toPlain()).toStrictEqual(plain);
  });

  it.each(["textile", "iron-steel"])("rejects a battery sub-group on %s", (code) => {
    const plain = { ...electricVehicle, productGroup: { code, version: "1.0.0" } };
    expect(() => EuSemantic.fromPlain(plain)).toThrow(
      new ValueError(`Product sub-group "evb" does not belong to product group "${code}"`),
    );
  });

  it.each([{ code: "evb" }, { version: "1.0.0" }])(
    "rejects an incomplete sub-group %o",
    (productSubGroup) => {
      expect(() => EuSemantic.fromPlain({ ...electricVehicle, productSubGroup })).toThrow(ZodError);
    },
  );
});

describe("EuSemantic closed lists", () => {
  it.each(["0.1.0", "1.0.0", "0.1.0-feb-27", "1.0.0-feb-27"])("accepts version %s", (version) => {
    const plain = {
      core: { version },
      productGroup: { code: "battery", version },
      productSubGroup: { code: "lmt", version },
    };
    expect(EuSemantic.fromPlain(plain).toPlain()).toStrictEqual(plain);
  });

  it.each([
    ["core version", { core: { version: "2.0.1" } }],
    ["product group", { productGroup: { code: "batery", version: "1.0.0" } }],
    ["product group version", { productGroup: { code: "battery", version: "1.0.0-aug-27" } }],
    ["sub-group", { productSubGroup: { code: "ltm", version: "1.0.0" } }],
    ["sub-group version", { productSubGroup: { code: "evb", version: "1.0" } }],
  ])("rejects an unknown %s", (_, override) => {
    expect(() => EuSemantic.fromPlain({ ...electricVehicle, ...override })).toThrow(ZodError);
  });

  it.each(["core", "productGroup"])("requires %s", (key) => {
    expect(() => EuSemantic.fromPlain({ ...textile, [key]: undefined })).toThrow(ZodError);
  });

  it.each([
    ["at the top", { productSubgroup: { code: "evb", version: "1.0.0" } }],
    ["inside a level", { core: { version: "1.0.0", versoin: "1.0.0" } }],
  ])("rejects a misspelled key %s instead of dropping it", (_, override) => {
    expect(() => EuSemantic.fromPlain({ ...textile, ...override })).toThrow(ZodError);
  });
});

describe("EuSemantic.createIfPresent", () => {
  it("creates the marking when there is data", () => {
    const data = EuSemanticSchema.parse(electricVehicle);

    expect(EuSemantic.createIfPresent(data)?.toPlain()).toStrictEqual(electricVehicle);
  });

  it("returns null when there is none", () => {
    expect(EuSemantic.createIfPresent(undefined)).toBeNull();
  });
});
