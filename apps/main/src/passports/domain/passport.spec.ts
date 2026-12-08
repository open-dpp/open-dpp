import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { Environment } from "../../aas/domain/environment";
import { EuSemantic } from "../../digital-product-document/domain/eu-semantic";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../digital-product-document/domain/digital-product-document-status";
import { PassportEditingMode } from "../../digital-product-document/domain/editing-mode";
import { Passport } from "./passport";

describe("passport", () => {
  it("should be published", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });
    expect(passport.isPublished()).toBeFalsy();
    passport.publish();
    expect(passport.isPublished()).toBeTruthy();
  });

  it("should be archived", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });
    expect(passport.isArchived()).toBeFalsy();
    passport.archive();
    expect(passport.isArchived()).toBeTruthy();
  });

  it("should be restored", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Archived,
      }),
    });
    expect(passport.isArchived()).toBeTruthy();
    passport.restore();
    expect(passport.isDraft()).toBeTruthy();
  });

  it("should only allow data edits when editing is restricted to data", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      templateId: randomUUID(),
      environment: Environment.create({}),
      editingMode: PassportEditingMode.DataOnly,
    });
    expect(() => passport.assertStructureEditable()).toThrow(
      `Passport ${passport.id} editing is restricted to data; structural changes are not allowed`,
    );
    expect(() => passport.assertDataEditable()).not.toThrow();
  });

  it("should allow structure and data edits when fully editable", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });
    expect(() => passport.assertStructureEditable()).not.toThrow();
    expect(() => passport.assertDataEditable()).not.toThrow();
  });

  it("should not allow any edit of an archived passport", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Archived,
      }),
    });
    const message = "Cannot modify an archived digital product document";
    expect(() => passport.assertStructureEditable()).toThrow(message);
    expect(() => passport.assertDataEditable()).toThrow(message);
  });
});

describe("passport EU semantic marking", () => {
  const marking = {
    core: { version: "1.0.0" },
    productGroup: { code: "battery", version: "1.0.0" },
    productSubGroup: { code: "evb", version: "1.0.0" },
  };

  it("keeps the marking through plain data", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
      euSemantic: EuSemantic.fromPlain(marking),
    });

    const plain = passport.toPlain();

    expect(plain.euSemantic).toStrictEqual(marking);
    expect(Passport.fromPlain(plain).euSemantic?.toPlain()).toStrictEqual(marking);
  });

  it("has no marking unless one is given", () => {
    const passport = Passport.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });

    expect(passport.euSemantic).toBeNull();
    expect(passport.toPlain()).not.toHaveProperty("euSemantic");
    expect(Passport.fromPlain(passport.toPlain()).euSemantic).toBeNull();
  });
});
