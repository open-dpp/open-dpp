import type { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DigitalProductDocumentStatus } from "../domain/digital-product-document-status";
import { EuSemantic } from "../domain/eu-semantic";
import { batteryMarking, textileMarking } from "../domain/eu-semantic-fixtures.test-helpers";

type MarkedDocument = { id: string; euSemantic: EuSemantic | null; publish: () => void };

type Options<T extends MarkedDocument> = {
  create: (euSemantic?: EuSemantic) => T;
  // getters, because both only exist once the testing module of the spec has started
  repository: () => {
    save: (document: T) => Promise<unknown>;
    findOneOrFail: (id: string) => Promise<T>;
  };
  model: () => Model<any>;
  versionBeforeMarking: string;
  latestVersion: string;
  /** Fields a stored document of this type has beyond the shared ones. */
  storedFields?: Record<string, unknown>;
};

/** How a template or passport repository has to store the EU semantic marking. */
export function describeEuSemanticPersistence<T extends MarkedDocument>({
  create,
  repository,
  model,
  versionBeforeMarking,
  latestVersion,
  storedFields = {},
}: Options<T>) {
  describe("EU semantic marking", () => {
    const createMarked = (marking: unknown) => create(EuSemantic.fromPlain(marking));
    const findRaw = (id: string) => model().collection.findOne({ _id: id as any });

    it.each([batteryMarking, textileMarking])(
      "stores and loads exactly the given marking %o",
      async (marking) => {
        const document = createMarked(marking);
        await repository().save(document);

        expect((await findRaw(document.id))?.euSemantic).toStrictEqual(marking);
        const found = await repository().findOneOrFail(document.id);
        expect(found.euSemantic?.toPlain()).toStrictEqual(marking);
      },
    );

    it("stores nothing for an unmarked document", async () => {
      const document = create();
      await repository().save(document);

      expect(await findRaw(document.id)).not.toHaveProperty("euSemantic");
      expect((await repository().findOneOrFail(document.id)).euSemantic).toBeNull();
    });

    it("keeps the marking when the document is saved again", async () => {
      const document = createMarked(batteryMarking);
      await repository().save(document);
      const loaded = await repository().findOneOrFail(document.id);
      loaded.publish();
      await repository().save(loaded);

      const found = await repository().findOneOrFail(document.id);
      expect(found.euSemantic?.toPlain()).toStrictEqual(batteryMarking);
    });

    it("loads a document stored before the marking existed and saves it with the latest version", async () => {
      const id = randomUUID();
      const now = new Date();
      await model().collection.insertOne({
        _id: id as any,
        _schemaVersion: versionBeforeMarking,
        organizationId: randomUUID(),
        environment: { submodels: [], assetAdministrationShells: [], conceptDescriptions: [] },
        createdAt: now,
        updatedAt: now,
        lastStatusChange: { currentStatus: DigitalProductDocumentStatus.Draft },
        ...storedFields,
      });

      const found = await repository().findOneOrFail(id);
      expect(found.euSemantic).toBeNull();
      await repository().save(found);

      expect((await findRaw(id))?._schemaVersion).toEqual(latestVersion);
    });
  });
}
