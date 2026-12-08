import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { Environment } from "../../aas/domain/environment";
import { EuSemantic } from "../../digital-product-document/domain/eu-semantic";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../digital-product-document/domain/digital-product-document-status";
import { EditingMode } from "../../digital-product-document/domain/editing-mode";
import { Template } from "./template";

describe("template", () => {
  it("should be published", () => {
    const template = Template.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });
    expect(template.isPublished()).toBeFalsy();
    template.publish();
    expect(template.isPublished()).toBeTruthy();
  });

  it("should be archived", () => {
    const template = Template.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });
    expect(template.isArchived()).toBeFalsy();
    template.archive();
    expect(template.isArchived()).toBeTruthy();
  });

  it("should be restored", () => {
    const template = Template.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Archived,
      }),
    });
    expect(template.isArchived()).toBeTruthy();
    template.restore();
    expect(template.isDraft()).toBeTruthy();
  });

  describe("editing mode", () => {
    function createTemplate(status?: DigitalProductDocumentStatusChange) {
      return Template.create({
        organizationId: randomUUID(),
        environment: Environment.create({}),
        lastStatusChange: status,
      });
    }

    it("is Full and fully editable while a draft", () => {
      const template = createTemplate();
      expect(template.getEditingMode()).toEqual(EditingMode.Full);
      expect(() => template.assertStructureEditable()).not.toThrow();
      expect(() => template.assertDataEditable()).not.toThrow();
    });

    it("is ReadOnly once published", () => {
      const template = createTemplate();
      template.publish();
      expect(template.getEditingMode()).toEqual(EditingMode.ReadOnly);
      expect(() => template.assertStructureEditable()).toThrow(
        `Template ${template.id} is read-only; changes are not allowed`,
      );
      expect(() => template.assertDataEditable()).toThrow(
        `Template ${template.id} is read-only; changes are not allowed`,
      );
    });

    it("is ReadOnly when archived, also if it was archived from draft", () => {
      const template = createTemplate();
      template.archive();
      expect(template.getEditingMode()).toEqual(EditingMode.ReadOnly);
    });

    it("is editable again when restored to draft and read-only when restored to published", () => {
      const fromDraft = createTemplate();
      fromDraft.archive();
      fromDraft.restore();
      expect(fromDraft.getEditingMode()).toEqual(EditingMode.Full);

      const fromPublished = createTemplate();
      fromPublished.publish();
      fromPublished.archive();
      fromPublished.restore();
      expect(fromPublished.getEditingMode()).toEqual(EditingMode.ReadOnly);
    });
  });
});

describe("template EU semantic marking", () => {
  const marking = {
    core: { version: "1.0.0" },
    productGroup: { code: "battery", version: "1.0.0" },
    productSubGroup: { code: "evb", version: "1.0.0" },
  };

  it("keeps the marking through plain data", () => {
    const template = Template.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
      euSemantic: EuSemantic.fromPlain(marking),
    });

    const plain = template.toPlain();

    expect(plain.euSemantic).toStrictEqual(marking);
    expect(Template.fromPlain(plain).euSemantic?.toPlain()).toStrictEqual(marking);
  });

  it("has no marking unless one is given", () => {
    const template = Template.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });

    expect(template.euSemantic).toBeNull();
    expect(template.toPlain()).not.toHaveProperty("euSemantic");
    expect(Template.fromPlain(template.toPlain()).euSemantic).toBeNull();
  });
});
