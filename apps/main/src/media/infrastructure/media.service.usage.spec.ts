import type { TestingModule } from "@nestjs/testing";
import type { Model } from "mongoose";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitterModule } from "@nestjs/event-emitter";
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
}));

const MEGABYTE = 1024 * 1024;
const { MEDIA_STORAGE_LIMIT, PASSPORT_CREATE_LIMIT } = PolicyKeyList;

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
        // `MediaModule` imports the organizations module, which emits events.
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({ ...generateMongoConfig(configService) }),
          inject: [EnvService],
        }),
        MediaModule,
      ],
    }).compile();

    // The passport module is not part of this test, so an Organization has no passports.
    registerEmptyUsageSources(module, [PASSPORT_CREATE_LIMIT]);
    service = module.get(MediaService);
    policyService = module.get(PolicyService, { strict: false });
    policyManagement = module.get(PolicyManagementService, { strict: false });
    mediaModel = module.get(getModelToken(MediaDoc.name));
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

  const mediaOf = (organizationId: string) =>
    mediaModel.find({ ownedByOrganizationId: organizationId }).lean();

  describe("upload", () => {
    it("counts the bytes of an uploaded file", async () => {
      const organizationId = await organizationWithLimit(10);

      await upload(organizationId, 1000);
      await upload(organizationId, 500);

      await expectUsage(organizationId, 1500);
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
  });
});
