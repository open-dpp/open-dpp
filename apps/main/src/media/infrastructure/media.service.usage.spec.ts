import type { TestingModule } from "@nestjs/testing";
import type { Model } from "mongoose";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import { expectUsageToEqualRecount, registerEmptyUsageSources } from "../../../test/usage.for.test";
import { generateMongoConfig } from "../../database/config";
import { PolicyManagementService } from "../../policy/application/services/policy-management.service";
import { LimitExceededError } from "../../policy/domain/limit-exceeded.error";
import { PolicyService } from "../../policy/infrastructure/policy.service";
import { MediaModule } from "../media.module";
import { MediaDoc } from "./media.schema";
import { MediaService } from "./media.service";

// S3 is replaced by an in-memory object store; file processing and MongoDB are real.
const { objectStore } = vi.hoisted(() => ({
  objectStore: new Map<string, Buffer>(),
}));

vi.mock("minio", () => ({
  // `new Client(...)` needs a constructible implementation, not an arrow function.
  Client: vi.fn(function () {
    return {
      bucketExists: async () => true,
      putObject: async (bucket: string, objectName: string, buffer: Buffer) => {
        objectStore.set(`${bucket}/${objectName}`, Buffer.from(buffer));
        return { etag: "etag", versionId: null };
      },
      removeObject: async (bucket: string, objectName: string) => {
        objectStore.delete(`${bucket}/${objectName}`);
      },
    };
  }),
  S3Error: class S3Error extends Error {},
}));

const MEGABYTE = 1024 * 1024;
const { MEDIA_STORAGE_LIMIT, PASSPORT_CREATE_LIMIT, ORGANIZATION_MEMBER_LIMIT } = PolicyKeyList;

/** A PDF of exactly `bytes` bytes. PDFs are stored unchanged, so the media has this size. */
function pdfOfSize(bytes: number): Buffer {
  const head = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%");
  const tail = Buffer.from("\n%%EOF\n");
  return Buffer.concat([head, Buffer.alloc(bytes - head.length - tail.length, "x"), tail]);
}

describe("MediaService and the usage of the media storage limit", () => {
  let module: TestingModule;
  let service: MediaService;
  let policyService: PolicyService;
  let policyManagement: PolicyManagementService;
  let mediaModel: Model<MediaDoc>;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({ ...generateMongoConfig(configService) }),
          inject: [EnvService],
        }),
        MediaModule,
      ],
    }).compile();

    registerEmptyUsageSources(module, [PASSPORT_CREATE_LIMIT, ORGANIZATION_MEMBER_LIMIT]);
    service = module.get(MediaService);
    policyService = module.get(PolicyService, { strict: false });
    policyManagement = module.get(PolicyManagementService, { strict: false });
    mediaModel = module.get(getModelToken(MediaDoc.name));
    // The unique index of a passport field is built asynchronously; the races need it in place.
    await mediaModel.syncIndexes();
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => {
    objectStore.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** An Organization with a stored Usage of 0 and the given cap in MB (0 means unlimited). */
  async function organizationWithLimit(megabytes: number): Promise<string> {
    const organizationId = randomUUID();
    await policyService.getOrCreateLimit(organizationId, MEDIA_STORAGE_LIMIT);
    await policyManagement.setLimits(organizationId, { [MEDIA_STORAGE_LIMIT]: megabytes });
    return organizationId;
  }

  const expectUsage = (organizationId: string, bytes: number) =>
    expectUsageToEqualRecount(module, organizationId, MEDIA_STORAGE_LIMIT, bytes / MEGABYTE);

  const upload = (organizationId: string, bytes: number) =>
    service.uploadMedia("file.pdf", pdfOfSize(bytes), "user-id", organizationId);

  const uploadToField = (organizationId: string, uniqueProductIdentifier: string, bytes: number) =>
    service.uploadFileOfProductPassport(
      "manual.pdf",
      pdfOfSize(bytes),
      "manual",
      uniqueProductIdentifier,
      "user-id",
      organizationId,
    );

  const mediaOf = (organizationId: string) =>
    mediaModel.find({ ownedByOrganizationId: organizationId }).lean();

  describe("upload", () => {
    it("counts the bytes of an uploaded file", async () => {
      const organizationId = await organizationWithLimit(10);

      await upload(organizationId, 1000);
      await upload(organizationId, 500);

      await expectUsage(organizationId, 1500);
    });

    it("counts the first file of a passport field", async () => {
      const organizationId = await organizationWithLimit(10);

      await uploadToField(organizationId, randomUUID(), 800);

      await expectUsage(organizationId, 800);
    });

    it("accepts the file that pushes the usage over the limit", async () => {
      const organizationId = await organizationWithLimit(1);

      await upload(organizationId, MEGABYTE + 1000);

      await expectUsage(organizationId, MEGABYTE + 1000);
    });

    it("refuses a file once the storage is full, and leaves neither a media nor a file behind", async () => {
      const organizationId = await organizationWithLimit(1);
      await upload(organizationId, MEGABYTE);
      const objectsBefore = [...objectStore.keys()];

      await expect(upload(organizationId, 200)).rejects.toThrow(LimitExceededError);

      expect(await mediaOf(organizationId)).toHaveLength(1);
      expect([...objectStore.keys()]).toEqual(objectsBefore);
      await expectUsage(organizationId, MEGABYTE);
    });

    it("refuses nothing while the limit is 0", async () => {
      const organizationId = await organizationWithLimit(0);

      await upload(organizationId, 2 * MEGABYTE);
      await upload(organizationId, 2 * MEGABYTE);

      await expectUsage(organizationId, 4 * MEGABYTE);
    });

    it("counts every one of several uploads that run at the same time", async () => {
      const organizationId = await organizationWithLimit(0);

      await Promise.all([300, 400, 500, 600].map((bytes) => upload(organizationId, bytes)));

      await expectUsage(organizationId, 1800);
    });

    it("leaves the usage and the bucket as they were when the media cannot be saved", async () => {
      const organizationId = await organizationWithLimit(10);
      vi.spyOn(service, "save").mockRejectedValueOnce(new Error("the media was refused"));

      await expect(upload(organizationId, 700)).rejects.toThrow("the media was refused");

      expect(await mediaOf(organizationId)).toHaveLength(0);
      expect([...objectStore.keys()]).toEqual([]);
      await expectUsage(organizationId, 0);
    });
  });

  describe("replacing the file of a passport field", () => {
    it("counts the difference when the new file is larger", async () => {
      const organizationId = await organizationWithLimit(10);
      const uniqueProductIdentifier = randomUUID();
      await uploadToField(organizationId, uniqueProductIdentifier, 800);

      await uploadToField(organizationId, uniqueProductIdentifier, 1300);

      expect(await mediaOf(organizationId)).toHaveLength(1);
      await expectUsage(organizationId, 1300);
    });

    it("frees the difference when the new file is smaller", async () => {
      const organizationId = await organizationWithLimit(10);
      const uniqueProductIdentifier = randomUUID();
      await uploadToField(organizationId, uniqueProductIdentifier, 1300);

      await uploadToField(organizationId, uniqueProductIdentifier, 800);

      await expectUsage(organizationId, 800);
    });

    it("keeps counting for the organization that owns the media, whoever replaces the file", async () => {
      const organizationId = await organizationWithLimit(10);
      const otherOrganizationId = await organizationWithLimit(10);
      const uniqueProductIdentifier = randomUUID();
      await uploadToField(organizationId, uniqueProductIdentifier, 800);

      await uploadToField(otherOrganizationId, uniqueProductIdentifier, 1300);

      await expectUsage(organizationId, 1300);
      await expectUsage(otherOrganizationId, 0);
    });

    it("refuses a larger file once the storage is full and keeps the file the field has", async () => {
      const organizationId = await organizationWithLimit(1);
      const uniqueProductIdentifier = randomUUID();
      const first = await uploadToField(organizationId, uniqueProductIdentifier, MEGABYTE);
      const objectsBefore = [...objectStore.keys()];

      await expect(
        uploadToField(organizationId, uniqueProductIdentifier, MEGABYTE + 500),
      ).rejects.toThrow(LimitExceededError);

      const [media] = await mediaOf(organizationId);
      expect(media.objectName).toBe(first.objectName);
      expect([...objectStore.keys()]).toEqual(objectsBefore);
      await expectUsage(organizationId, MEGABYTE);
    });

    it("counts one file when two first uploads to a field run at the same time", async () => {
      const organizationId = await organizationWithLimit(10);
      const uniqueProductIdentifier = randomUUID();

      const [first, second] = await Promise.all([
        uploadToField(organizationId, uniqueProductIdentifier, 900),
        uploadToField(organizationId, uniqueProductIdentifier, 900),
      ]);

      expect(second.id).toBe(first.id);
      expect(await mediaOf(organizationId)).toHaveLength(1);
      await expectUsage(organizationId, 900);
    });

    it("removes the further media a field had and frees their bytes", async () => {
      const organizationId = await organizationWithLimit(10);
      const uniqueProductIdentifier = randomUUID();
      await uploadToField(organizationId, uniqueProductIdentifier, 800);
      // A database where the unique index could not be built can hold several media of a field.
      await mediaModel.collection.dropIndex("uniqueProductIdentifier_1_dataFieldId_1");
      try {
        const [first] = await mediaOf(organizationId);
        await mediaModel.collection.insertOne({
          ...first,
          _id: `zz-${randomUUID()}`,
          size: 400,
        } as never);
        await policyService.recount(organizationId, MEDIA_STORAGE_LIMIT);
        await expectUsage(organizationId, 1200);

        await uploadToField(organizationId, uniqueProductIdentifier, 1000);

        expect(await mediaOf(organizationId)).toHaveLength(1);
        await expectUsage(organizationId, 1000);
      } finally {
        await mediaModel.syncIndexes();
      }
    });
  });

  describe("delete", () => {
    it("frees the bytes of a deleted media and removes its file", async () => {
      const organizationId = await organizationWithLimit(10);
      const kept = await upload(organizationId, 1000);
      const deleted = await upload(organizationId, 500);

      await service.deleteFileById(deleted.id);

      expect((await mediaOf(organizationId)).map((media) => media._id)).toEqual([kept.id]);
      expect([...objectStore.keys()]).toEqual([`${kept.bucket}/${kept.objectName}`]);
      await expectUsage(organizationId, 1000);
    });

    it("frees the bytes once when a media is deleted twice at the same time", async () => {
      const organizationId = await organizationWithLimit(10);
      await upload(organizationId, 1000);
      const deleted = await upload(organizationId, 500);

      const outcomes = await Promise.allSettled([
        service.deleteFileById(deleted.id),
        service.deleteFileById(deleted.id),
      ]);

      expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
      const [refusal] = outcomes.filter((outcome) => outcome.status === "rejected");
      expect(refusal.reason).toBeInstanceOf(NotFoundInDatabaseException);
      await expectUsage(organizationId, 1000);
    });

    it("frees the bytes of the replacement when the file is replaced while its media is deleted", async () => {
      const organizationId = await organizationWithLimit(10);
      const uniqueProductIdentifier = randomUUID();
      const media = await uploadToField(organizationId, uniqueProductIdentifier, 800);
      // The replacement runs after the delete read the media and before it deletes anything.
      const findOneOrFail = service.findOneOrFail.bind(service);
      vi.spyOn(service, "findOneOrFail").mockImplementationOnce(async (id, options) => {
        const read = await findOneOrFail(id, options);
        await uploadToField(organizationId, uniqueProductIdentifier, 1300);
        return read;
      });

      await service.deleteFileById(media.id);

      await expectUsage(organizationId, 0);
    });
  });
});
