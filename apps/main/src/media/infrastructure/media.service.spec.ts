import type { MediaService } from "./media.service";
import { Buffer } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import {
  MEDIA_UPLOAD_MIME_TYPES,
  ORGANIZATION_PROFILE_UPLOAD_MIME_TYPES,
  PolicyKeyList,
} from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import { mongo } from "mongoose";
import { DbSessionOptions } from "../../database/query-options";
import { TransactionService } from "../../database/transaction.service";
import { LimitExceededError } from "../../policy/domain/limit-exceeded.error";
import { PolicyService } from "../../policy/infrastructure/policy.service";
import { Media } from "../domain/media";
import { MediaDoc } from "./media.schema";

// `vi.mock` is hoisted above the imports, so its factories may only use what `vi.hoisted` declares.
const { mockS3Client, mockDetectMediaProcessor, mockProcess } = vi.hoisted(() => {
  const mockProcess = vi.fn<any>();
  return {
    mockS3Client: {
      bucketExists: vi.fn<any>(),
      putObject: vi.fn<any>(),
      getObject: vi.fn<any>(),
      removeObject: vi.fn<any>(),
    },
    mockProcess,
    // Every upload gets a processor whose `process` is `mockProcess`.
    mockDetectMediaProcessor: vi.fn<any>(async () => ({ process: mockProcess })),
  };
});

vi.mock("minio", () => ({
  // `new Client(...)` needs a constructible implementation, not an arrow function.
  Client: vi.fn(function () {
    return mockS3Client;
  }),
}));

// Detection, sanitizing and re-encoding are covered by media-upload-processor.spec.ts.
vi.mock("./media-upload/media-upload-processor", () => ({
  detectMediaProcessor: mockDetectMediaProcessor,
}));

const processedPdf = {
  buffer: Buffer.from("processed"),
  mimeType: "application/pdf",
  fileExtension: "pdf",
};

describe("MediaService", () => {
  let service: MediaService;
  let MediaServiceClass: typeof MediaService;

  const mockConfigService = {
    get: vi.fn((key: string) => {
      const config: Record<string, any> = {
        OPEN_DPP_S3_ENDPOINT: "localhost",
        OPEN_DPP_S3_PORT: 9000,
        OPEN_DPP_S3_SSL: false,
        OPEN_DPP_S3_ACCESS_KEY: "test-access-key",
        OPEN_DPP_S3_SECRET_KEY: "test-secret-key",
        OPEN_DPP_S3_DEFAULT_BUCKET: "default-bucket",
        OPEN_DPP_S3_PROFILE_PICTURE_BUCKET: "profile-bucket",
      };
      return config[key];
    }),
  };

  const mockMediaModel = {
    find: vi.fn<any>(),
    findOneAndUpdate: vi.fn<any>(),
    findById: vi.fn<any>(),
    deleteOne: vi.fn<any>(),
  };

  /** What the work of a transaction gets. The mocked model ignores it. */
  const transactionOptions: DbSessionOptions = {};
  type TransactionWork = (options: DbSessionOptions) => Promise<unknown>;
  /** Runs the work once, as a transaction that commits. MongoDB itself is covered by
   * media.service.usage.spec.ts. */
  const committingTransaction = async (work: TransactionWork) => work(transactionOptions);
  /** Runs the work once, then fails as a commit whose answer never arrived. */
  const failingCommit = (commitError: Error) => async (work: TransactionWork) => {
    await work(transactionOptions);
    throw commitError;
  };
  const mockTransactionService = {
    withTransaction: vi.fn<(work: TransactionWork) => Promise<unknown>>(committingTransaction),
  };
  const mockPolicyService = {
    raiseUsage: vi.fn<any>(),
    lowerUsage: vi.fn<any>(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    if (!MediaServiceClass) {
      const module = await import("./media.service");
      MediaServiceClass = module.MediaService;
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaServiceClass,
        {
          provide: EnvService,
          useValue: mockConfigService,
        },
        {
          provide: getModelToken(MediaDoc.name),
          useValue: mockMediaModel,
        },
        { provide: TransactionService, useValue: mockTransactionService },
        { provide: PolicyService, useValue: mockPolicyService },
      ],
    }).compile();

    service = module.get(MediaServiceClass);
  });

  afterEach(() => {
    // Puts back what `vi.spyOn` replaced; the `vi.fn` mocks above are untouched.
    vi.restoreAllMocks();
    // `vi.clearAllMocks` keeps queued `...Once` results; a test that fails early leaves them.
    mockTransactionService.withTransaction.mockReset().mockImplementation(committingTransaction);
    mockPolicyService.raiseUsage.mockReset();
    mockPolicyService.lowerUsage.mockReset();
    mockMediaModel.findOneAndUpdate.mockReset();
    mockMediaModel.findById.mockReset();
    mockMediaModel.deleteOne.mockReset();
    mockS3Client.removeObject.mockReset();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("buildBucketPath", () => {
    it("should build path correctly", () => {
      const path = service.buildBucketPath("file.txt", ["folder1", "folder2"]);
      expect(path).toBe("folder1/folder2/file.txt");
    });
  });

  describe("uploadFile", () => {
    it("should upload file successfully", async () => {
      mockS3Client.bucketExists.mockResolvedValue(true);
      mockS3Client.putObject.mockResolvedValue({ etag: "etag123", versionId: "v1" });

      const result = await service.uploadFile(
        "bucket",
        Buffer.from("test"),
        "file.txt",
        [],
        4,
        "text/plain",
      );

      expect(mockS3Client.bucketExists).toHaveBeenCalledWith("bucket");
      expect(mockS3Client.putObject).toHaveBeenCalled();
      expect(result.location.objectName).toBe("file.txt");
      expect(result.info.etag).toBe("etag123");
    });

    it("should throw if bucket does not exist", async () => {
      mockS3Client.bucketExists.mockResolvedValue(false);
      await expect(
        service.uploadFile("bucket", Buffer.from("test"), "file", [], 4, "text/plain"),
      ).rejects.toThrow("Bucket bucket does not exist");
    });
  });

  const validMediaDoc = {
    _id: "media-id",
    ownedByOrganizationId: "org-id",
    createdByUserId: "user-id",
    title: "file.pdf",
    description: "file.pdf",
    mimeType: "application/pdf",
    fileExtension: "pdf",
    size: 4,
    originalFilename: "file.pdf",
    createdAt: new Date(),
    updatedAt: new Date(),
    uniqueProductIdentifier: "upid",
    dataFieldId: "field-id",
    bucket: "default-bucket",
    objectName: "folder/upid/field-id",
    eTag: "etag",
    versionId: "v1",
  };

  describe("uploadMedia", () => {
    it("should upload media", async () => {
      const upload = Buffer.from("test");
      mockProcess.mockResolvedValue(processedPdf);
      mockS3Client.bucketExists.mockResolvedValue(true);
      mockS3Client.putObject.mockResolvedValue({ etag: "etag" });
      mockMediaModel.findOneAndUpdate.mockResolvedValue(validMediaDoc);

      const result = await service.uploadMedia("file.pdf", upload, "uid", "oid");

      expect(mockDetectMediaProcessor).toHaveBeenCalledWith(upload);
      expect(mockProcess).toHaveBeenCalledWith(upload, MEDIA_UPLOAD_MIME_TYPES);
      expect(mockS3Client.putObject).toHaveBeenCalledWith(
        "default-bucket",
        expect.stringMatching(/^product-passport-files\//),
        processedPdf.buffer,
        processedPdf.buffer.length,
        { "Content-Type": "application/pdf" },
      );
      expect(mockMediaModel.findOneAndUpdate).toHaveBeenCalled();
      expect(result).toBeInstanceOf(Media);
    });

    it("checks the file against the given types and stores it in the given folders", async () => {
      const upload = Buffer.from("logo");
      mockProcess.mockResolvedValue({
        buffer: Buffer.from("<svg/>"),
        mimeType: "image/svg+xml",
        fileExtension: "svg",
      });
      mockS3Client.bucketExists.mockResolvedValue(true);
      mockS3Client.putObject.mockResolvedValue({ etag: "etag" });
      mockMediaModel.findOneAndUpdate.mockResolvedValue(validMediaDoc);

      await service.uploadMedia("logo.svg", upload, "uid", "oid", {
        allowedMimeTypes: ORGANIZATION_PROFILE_UPLOAD_MIME_TYPES,
        remoteFolders: ["organization-profile-pictures"],
      });

      expect(mockDetectMediaProcessor).toHaveBeenCalledWith(upload);
      expect(mockProcess).toHaveBeenCalledWith(upload, ORGANIZATION_PROFILE_UPLOAD_MIME_TYPES);
      expect(mockS3Client.putObject).toHaveBeenCalledWith(
        "default-bucket",
        expect.stringMatching(/^organization-profile-pictures\//),
        Buffer.from("<svg/>"),
        6,
        { "Content-Type": "image/svg+xml" },
      );
    });

    describe("and the storage usage", () => {
      beforeEach(() => {
        mockProcess.mockResolvedValue(processedPdf);
        mockS3Client.bucketExists.mockResolvedValue(true);
        mockS3Client.putObject.mockResolvedValue({ etag: "etag", versionId: "v1" });
        mockS3Client.removeObject.mockResolvedValue(undefined);
      });

      const upload = () => service.uploadMedia("file.pdf", Buffer.from("test"), "uid", "oid");
      const uploadedObjectName = () => mockS3Client.putObject.mock.calls[0][1];

      it("counts the bytes of the stored file before it saves the media, in one transaction", async () => {
        mockMediaModel.findOneAndUpdate.mockResolvedValue(validMediaDoc);

        await upload();

        expect(mockTransactionService.withTransaction).toHaveBeenCalledTimes(1);
        expect(mockPolicyService.raiseUsage.mock.calls).toEqual([
          [
            "oid",
            PolicyKeyList.MEDIA_STORAGE_LIMIT,
            processedPdf.buffer.length,
            transactionOptions,
          ],
        ]);
        expect(mockPolicyService.raiseUsage.mock.invocationCallOrder[0]).toBeLessThan(
          mockMediaModel.findOneAndUpdate.mock.invocationCallOrder[0],
        );
        expect(mockS3Client.removeObject).not.toHaveBeenCalled();
      });

      it("removes the uploaded object and saves nothing when the storage of the organization is full", async () => {
        const refusal = new LimitExceededError({ key: "MEDIA_STORAGE_LIMIT", limit: 1, used: 1 });
        mockPolicyService.raiseUsage.mockRejectedValue(refusal);

        await expect(upload()).rejects.toBe(refusal);

        expect(mockMediaModel.findOneAndUpdate).not.toHaveBeenCalled();
        expect(mockS3Client.removeObject.mock.calls).toEqual([
          ["default-bucket", uploadedObjectName()],
        ]);
      });

      it("removes the uploaded object when the media cannot be saved", async () => {
        const saveError = new Error("the media was refused");
        mockMediaModel.findOneAndUpdate.mockRejectedValue(saveError);

        await expect(upload()).rejects.toBe(saveError);

        expect(mockS3Client.removeObject.mock.calls).toEqual([
          ["default-bucket", uploadedObjectName()],
        ]);
      });

      it("reports the save error when the uploaded object cannot be removed either", async () => {
        vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
        const saveError = new Error("the media was refused");
        mockMediaModel.findOneAndUpdate.mockRejectedValue(saveError);
        mockS3Client.removeObject.mockRejectedValue(new Error("bucket unavailable"));

        await expect(upload()).rejects.toBe(saveError);

        expect(mockS3Client.removeObject).toHaveBeenCalledTimes(1);
      });

      it("keeps the uploaded object when the commit fails, because the media may be stored", async () => {
        // The database can still apply the commit after the client stopped waiting for the answer.
        const commitError = new mongo.MongoNetworkError("connection reset");
        mockTransactionService.withTransaction.mockImplementationOnce(failingCommit(commitError));
        mockMediaModel.findOneAndUpdate.mockResolvedValue(validMediaDoc);
        const warnSpy = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

        await expect(upload()).rejects.toBe(commitError);

        expect(mockS3Client.removeObject).not.toHaveBeenCalled();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining(`default-bucket/${uploadedObjectName()}`),
        );
      });
    });
  });

  describe("getFileStream", () => {
    it("should return stream", async () => {
      mockS3Client.bucketExists.mockResolvedValue(true);
      const streamMock = "stream";
      mockS3Client.getObject.mockResolvedValue(streamMock);

      const result = await service.getFileStream("bucket", "file");
      expect(result).toBe(streamMock);
    });

    it("should throw if bucket does not exist", async () => {
      mockS3Client.bucketExists.mockResolvedValue(false);
      await expect(service.getFileStream("bucket", "file")).rejects.toThrow();
    });
  });

  describe("getFilestreamById", () => {
    it("should return stream and media", async () => {
      mockMediaModel.findById.mockResolvedValue(validMediaDoc);
      mockS3Client.bucketExists.mockResolvedValue(true);
      mockS3Client.getObject.mockResolvedValue("stream");

      const result = await service.getFilestreamById("id");
      expect(result.stream).toBe("stream");
      expect(result.media).toBeInstanceOf(Media);
    });
  });

  describe("getFilestreamOfMedia", () => {
    it("should return stream", async () => {
      mockS3Client.bucketExists.mockResolvedValue(true);
      mockS3Client.getObject.mockResolvedValue("stream");
      const media = Media.loadFromDb({ ...validMediaDoc, id: "id" } as any);

      const result = await service.getFilestreamOfMedia(media);
      expect(result).toBe("stream");
    });
  });

  describe("convertToDomain", () => {
    it("should convert to domain", () => {
      const media = service.convertToDomain(validMediaDoc as any);
      expect(media).toBeInstanceOf(Media);
      expect(media.title).toBe(validMediaDoc.title);
    });
  });

  describe("save", () => {
    it("should save and return domain object", async () => {
      mockMediaModel.findOneAndUpdate.mockResolvedValue(validMediaDoc);
      const media = Media.loadFromDb({ ...validMediaDoc, id: "id" } as any);
      const result = await service.save(media);
      expect(mockMediaModel.findOneAndUpdate).toHaveBeenCalled();
      expect(result).toBeInstanceOf(Media);
    });
  });

  describe("findOneOrFail", () => {
    it("should return domain object", async () => {
      mockMediaModel.findById.mockResolvedValue(validMediaDoc);
      const result = await service.findOneOrFail("id");
      expect(result).toBeInstanceOf(Media);
    });

    it("should throw if not found", async () => {
      mockMediaModel.findById.mockResolvedValue(null);
      await expect(service.findOneOrFail("id")).rejects.toThrow();
    });
  });

  describe("findAll", () => {
    it("should return array of domain objects", async () => {
      mockMediaModel.find.mockResolvedValue([validMediaDoc, validMediaDoc]);
      const result = await service.findAll();
      expect(result).toHaveLength(2);
      expect(result[0]).toBeInstanceOf(Media);
    });
  });

  describe("deleteFileById", () => {
    it("deletes the media first, then removes the object of its file", async () => {
      mockMediaModel.findById.mockResolvedValue(validMediaDoc);
      let finishDelete!: (result: { deletedCount: number }) => void;
      mockMediaModel.deleteOne.mockReturnValue(
        new Promise((resolve) => {
          finishDelete = resolve;
        }),
      );
      mockS3Client.removeObject.mockResolvedValue(undefined);

      const deletion = service.deleteFileById("media-id");

      // While the media may still exist, its file stays.
      await vi.waitFor(() => expect(mockMediaModel.deleteOne).toHaveBeenCalled());
      await new Promise((resolve) => setImmediate(resolve));
      expect(mockS3Client.removeObject).not.toHaveBeenCalled();

      finishDelete({ deletedCount: 1 });
      await deletion;

      expect(mockTransactionService.withTransaction).toHaveBeenCalledTimes(1);
      expect(mockMediaModel.deleteOne).toHaveBeenCalledWith(
        { _id: "media-id" },
        transactionOptions,
      );
      expect(mockS3Client.removeObject.mock.calls).toEqual([
        [validMediaDoc.bucket, validMediaDoc.objectName],
      ]);
    });

    it("frees the bytes of the media before it deletes it", async () => {
      mockMediaModel.findById.mockResolvedValue(validMediaDoc);
      mockMediaModel.deleteOne.mockResolvedValue({ deletedCount: 1 });
      mockS3Client.removeObject.mockResolvedValue(undefined);

      await service.deleteFileById("media-id");

      expect(mockPolicyService.lowerUsage.mock.calls).toEqual([
        ["org-id", PolicyKeyList.MEDIA_STORAGE_LIMIT, validMediaDoc.size, transactionOptions],
      ]);
      expect(mockPolicyService.lowerUsage.mock.invocationCallOrder[0]).toBeLessThan(
        mockMediaModel.deleteOne.mock.invocationCallOrder[0],
      );
    });

    it("reports a media that does not exist as not found", async () => {
      mockMediaModel.findById.mockResolvedValue(null);

      await expect(service.deleteFileById("media-id")).rejects.toBeInstanceOf(
        NotFoundInDatabaseException,
      );
      expect(mockPolicyService.lowerUsage).not.toHaveBeenCalled();
      expect(mockMediaModel.deleteOne).not.toHaveBeenCalled();
      expect(mockS3Client.removeObject).not.toHaveBeenCalled();
    });

    it("keeps the file when the media could not be deleted", async () => {
      const databaseError = new Error("database unavailable");
      mockMediaModel.findById.mockResolvedValue(validMediaDoc);
      mockMediaModel.deleteOne.mockRejectedValue(databaseError);

      await expect(service.deleteFileById("media-id")).rejects.toBe(databaseError);
      expect(mockS3Client.removeObject).not.toHaveBeenCalled();
    });

    it("keeps the file when the commit of the delete fails", async () => {
      const commitError = new mongo.MongoNetworkError("connection reset");
      mockTransactionService.withTransaction.mockImplementationOnce(failingCommit(commitError));
      mockMediaModel.findById.mockResolvedValue(validMediaDoc);
      mockMediaModel.deleteOne.mockResolvedValue({ deletedCount: 1 });

      await expect(service.deleteFileById("media-id")).rejects.toBe(commitError);
      expect(mockS3Client.removeObject).not.toHaveBeenCalled();
    });

    it("deletes the media and logs through the Logger when its file cannot be removed", async () => {
      const errorSpy = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const storageError = new Error("storage unavailable");
      mockMediaModel.findById.mockResolvedValue(validMediaDoc);
      mockMediaModel.deleteOne.mockResolvedValue({ deletedCount: 1 });
      mockS3Client.removeObject.mockRejectedValue(storageError);

      await service.deleteFileById("media-id");

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining(validMediaDoc.objectName),
        storageError,
      );
      expect(consoleSpy).not.toHaveBeenCalled();
    });
  });
});
