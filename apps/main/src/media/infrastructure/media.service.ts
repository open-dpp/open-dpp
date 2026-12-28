import type { Model } from "mongoose";
import type { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { MEDIA_UPLOAD_MIME_TYPES, PolicyKeyList } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import _ from "lodash";
import { Client as S3Client } from "minio";
import { DbSessionOptions } from "../../database/query-options";
import { TransactionService } from "../../database/transaction.service";
import { findPageByCursor } from "../../lib/repositories";
import { Pagination } from "../../pagination/pagination";
import { PagingResult } from "../../pagination/paging-result";
import { PolicyService } from "../../policy/infrastructure/policy.service";
import { Media } from "../domain/media";
import { detectMediaProcessor } from "./media-upload/media-upload-processor";
import { MediaDoc } from "./media.schema";

export const BucketDefaultPaths = {
  PRODUCT_PASSPORT_FILES: "product-passport-files",
  ORGANIZATION_PROFILE_PICTURES: "organization-profile-pictures",
} as const;

/** Where an object is stored in the bucket. */
interface StoredObject {
  readonly bucket: string;
  readonly objectName: string;
}

export interface UploadMediaOptions {
  /** Types the file may have; detected from its content. Defaults to the media upload types. */
  readonly allowedMimeTypes?: readonly string[];
  /** Folders inside the bucket. Defaults to the product passport files folder. */
  readonly remoteFolders?: string[];
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly client: S3Client;
  private readonly bucketNameDefault: string;
  private readonly pathDelimiter = "/";
  private readonly fallbackMediaVersionId = "unversioned";

  private mediaDoc: Model<MediaDoc>;

  constructor(
    configService: EnvService,
    @InjectModel(MediaDoc.name)
    mediaDoc: Model<MediaDoc>,
    private readonly transactionService: TransactionService,
    private readonly policyService: PolicyService,
  ) {
    this.mediaDoc = mediaDoc;
    this.client = new S3Client({
      endPoint: configService.get("OPEN_DPP_S3_ENDPOINT") as string,
      port: configService.get("OPEN_DPP_S3_PORT"),
      useSSL: configService.get("OPEN_DPP_S3_SSL"),
      accessKey: configService.get("OPEN_DPP_S3_ACCESS_KEY"),
      secretKey: configService.get("OPEN_DPP_S3_SECRET_KEY"),
      region: "nbg1",
    });
    this.bucketNameDefault = configService.get("OPEN_DPP_S3_DEFAULT_BUCKET") as string;
  }

  buildBucketPath(objectName: string, remoteFolders: string[] = []) {
    return _.join([...remoteFolders, objectName], this.pathDelimiter);
  }

  async uploadFile(
    bucketName: string,
    buffer: Buffer,
    remoteFileBaseName: string,
    remoteFolders: string[] = [],
    size: number,
    mimeType: string,
  ) {
    const bucketExists = await this.client.bucketExists(bucketName);
    if (!bucketExists) {
      throw new Error(`Bucket ${bucketName} does not exist`);
    }
    const objectName = this.buildBucketPath(remoteFileBaseName, remoteFolders);
    const uploadInfo = await this.client.putObject(bucketName, objectName, buffer, size, {
      "Content-Type": mimeType,
    });
    return {
      info: uploadInfo,
      location: {
        bucket: bucketName,
        objectName,
      },
    };
  }

  /**
   * Deletes the media and frees its bytes of the storage Usage in one transaction, then removes
   * the object of its file. Two deletes of one media at the same time free its bytes once:
   * MongoDB aborts one of the two transactions, and when that one runs again the media is gone,
   * so it fails as not found.
   */
  async deleteFileById(id: string): Promise<void> {
    const deleted = await this.transactionService.withTransaction(async (options) => {
      const media = await this.findOneOrFail(id, options);
      await this.policyService.lowerUsage(
        media.ownedByOrganizationId,
        PolicyKeyList.MEDIA_STORAGE_LIMIT,
        media.size,
        options,
      );
      await this.mediaDoc.deleteOne({ _id: id }, options);
      return media;
    });
    await this.removeUnusedObject(deleted);
  }

  /**
   * Removes an object that no media points to any more. A failure is only logged: it leaves an
   * unused object in the bucket, while every media still points to a file that exists.
   */
  private async removeUnusedObject({ bucket, objectName }: StoredObject): Promise<void> {
    try {
      await this.client.removeObject(bucket, objectName);
    } catch (error) {
      this.logger.error(`Failed to remove unused object ${bucket}/${objectName}`, error);
    }
  }

  /**
   * Runs the transaction that stores the media of a file that is already in the bucket. If the
   * transaction fails, nothing of it was stored, so the object is removed again. Only a failed
   * commit leaves open whether the media was written: the database can apply a commit after the
   * connection was lost. The object then stays, because an unused object is better than a media
   * that points to a missing file.
   */
  private async storeMediaOfObject(
    object: StoredObject,
    store: (options: DbSessionOptions) => Promise<void>,
  ): Promise<void> {
    let reachedCommit = false;
    try {
      await this.transactionService.withTransaction(async (options) => {
        // MongoDB can run the transaction more than once
        reachedCommit = false;
        await store(options);
        reachedCommit = true;
      });
    } catch (error) {
      if (reachedCommit) {
        this.logger.warn(
          `Storing the media of object ${object.bucket}/${object.objectName} failed with an unknown outcome, keeping the object`,
        );
      } else {
        await this.removeUnusedObject(object);
      }
      throw error;
    }
  }

  async uploadMedia(
    originalFilename: string,
    buffer: Buffer,
    createdByUserId: string,
    ownedByOrganizationId: string,
    options: UploadMediaOptions = {},
  ) {
    const processor = await detectMediaProcessor(buffer);
    const processed = await processor.process(
      buffer,
      options.allowedMimeTypes ?? MEDIA_UPLOAD_MIME_TYPES,
    );
    const uuid = randomUUID();
    const uploadInfo = await this.uploadFile(
      this.bucketNameDefault,
      processed.buffer,
      uuid,
      options.remoteFolders ?? [BucketDefaultPaths.PRODUCT_PASSPORT_FILES],
      processed.buffer.length,
      processed.mimeType,
    );
    const media = Media.create({
      createdByUserId,
      ownedByOrganizationId,
      title: originalFilename,
      description: originalFilename,
      mimeType: processed.mimeType,
      fileExtension: processed.fileExtension,
      size: processed.buffer.length,
      originalFilename,
      uniqueProductIdentifier: null,
      dataFieldId: null,
      bucket: uploadInfo.location.bucket,
      objectName: uploadInfo.location.objectName,
      eTag: uploadInfo.info.etag,
      versionId: uploadInfo.info.versionId || this.fallbackMediaVersionId,
    });
    // The Usage moves first, so a file that is refused because the storage is full writes nothing.
    await this.storeMediaOfObject(media, async (sessionOptions) => {
      await this.policyService.raiseUsage(
        ownedByOrganizationId,
        PolicyKeyList.MEDIA_STORAGE_LIMIT,
        media.size,
        sessionOptions,
      );
      await this.save(media, sessionOptions);
    });
    return media;
  }

  async getFileStream(
    bucketName: string,
    remoteFileBaseName: string,
    remoteFolders: string[] = [],
  ) {
    const bucketExists = await this.client.bucketExists(bucketName);
    if (!bucketExists) {
      throw new Error("Bucket does not exist");
    }
    const objectName = this.buildBucketPath(remoteFileBaseName, remoteFolders);
    return await this.client.getObject(bucketName, objectName);
  }

  async getFilestreamById(id: string) {
    const media = await this.findOneOrFail(id);
    const stream = await this.getFilestreamOfMedia(media);
    return {
      stream,
      media,
    };
  }

  async getFilestreamOfMedia(media: Media) {
    return this.getFileStream(media.bucket, media.objectName);
  }

  convertToDomain(mediaDoc: MediaDoc): Media {
    return Media.loadFromDb({
      id: mediaDoc._id,
      ownedByOrganizationId: mediaDoc.ownedByOrganizationId,
      createdByUserId: mediaDoc.createdByUserId,
      title: mediaDoc.title,
      description: mediaDoc.description,
      mimeType: mediaDoc.mimeType,
      fileExtension: mediaDoc.fileExtension,
      size: mediaDoc.size,
      originalFilename: mediaDoc.originalFilename,
      createdAt: mediaDoc.createdAt,
      updatedAt: mediaDoc.updatedAt,
      uniqueProductIdentifier: mediaDoc.uniqueProductIdentifier,
      dataFieldId: mediaDoc.dataFieldId,
      bucket: mediaDoc.bucket,
      objectName: mediaDoc.objectName,
      eTag: mediaDoc.eTag,
      versionId: mediaDoc.versionId,
    });
  }

  async save(media: Media, options?: DbSessionOptions) {
    const dataModelDoc = await this.mediaDoc.findOneAndUpdate(
      { _id: media.id },
      {
        ownedByOrganizationId: media.ownedByOrganizationId,
        createdByUserId: media.createdByUserId,
        title: media.title,
        description: media.description,
        mimeType: media.mimeType,
        fileExtension: media.fileExtension,
        size: media.size,
        originalFilename: media.originalFilename,
        uniqueProductIdentifier: media.uniqueProductIdentifier,
        dataFieldId: media.dataFieldId,
        bucket: media.bucket,
        objectName: media.objectName,
        eTag: media.eTag,
        versionId: media.versionId,
        createdAt: media.createdAt,
        updatedAt: new Date(Date.now()),
      },
      {
        new: true, // Return the updated document
        upsert: true, // Create a new document if none found
        runValidators: true,
        session: options?.session,
      },
    );
    return this.convertToDomain(dataModelDoc);
  }

  async findByIds(ids: string[]): Promise<Media[]> {
    if (ids.length === 0) {
      return [];
    }
    const docs = await this.mediaDoc.find({ _id: { $in: ids } });
    return docs.map((d) => this.convertToDomain(d));
  }

  async findOneOrFail(id: string, options?: DbSessionOptions) {
    const mediaDocument = await this.mediaDoc.findById(id, null, options);
    if (!mediaDocument) {
      throw new NotFoundInDatabaseException(Media.name);
    }
    return this.convertToDomain(mediaDocument);
  }

  async findAll() {
    const mediaDocuments = await this.mediaDoc.find();
    return mediaDocuments.map((mediaDocument) => this.convertToDomain(mediaDocument));
  }

  /** One page of the organization's media, newest first, with the number of all its media. */
  async findPageByOrganizationId(
    organizationId: string,
    pagination: Pagination,
  ): Promise<PagingResult<Media>> {
    return findPageByCursor<Media>(
      this.mediaDoc,
      { ownedByOrganizationId: organizationId },
      (mediaDocument: MediaDoc) => this.convertToDomain(mediaDocument),
      { pagination, withTotalCount: true },
    );
  }

  /**
   * Calculates the total storage usage for an organization.
   * @param organizationId The organization ID
   * @returns The total storage usage in bytes
   */
  async calculateOrganizationStorageUsage(
    organizationId: string,
    options?: DbSessionOptions,
  ): Promise<number> {
    const result = await this.mediaDoc
      .aggregate([
        {
          $match: { ownedByOrganizationId: organizationId },
        },
        {
          $group: {
            _id: null,
            totalSize: { $sum: "$size" },
          },
        },
      ])
      .session(options?.session ?? null);
    return result.length > 0 ? result[0].totalSize : 0;
  }
}
