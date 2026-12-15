import type express from "express";
import type { Media } from "../domain/media";
import {
  Controller,
  Delete,
  Get,
  Header,
  MaxFileSizeValidator,
  NotFoundException,
  Param,
  ParseFilePipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { CursorQueryParam } from "../../aas/presentation/aas.decorators";
import { Session } from "../../identity/auth/domain/session";
import { AuthSession } from "../../identity/auth/presentation/decorators/auth-session.decorator";
import { OrganizationId } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { MembersService } from "../../identity/organizations/application/services/members.service";
import { Pagination } from "../../pagination/pagination";
import { Policy } from "../../policy/presentation/policy.decorator";
import { BucketDefaultPaths, MediaService } from "../infrastructure/media.service";
import { MEDIA_CACHE_CONTROL, sendMediaFile, toPublicMediaInfo } from "./media-response";
import { VirusScanFileValidator } from "./virus-scan.file-validator";
import type { MediaInfoPaginationDto, PublicMediaInfoDto } from "@open-dpp/dto";
import {
  MEDIA_INFO_PAGE_MAX_SIZE,
  MEDIA_UPLOAD_MAX_SIZE_BYTES,
  MediaInfoPaginationDtoSchema,
  ORGANIZATION_PROFILE_UPLOAD_MIME_TYPES,
  PolicyKeyList,
} from "@open-dpp/dto";
import { NotFoundInDatabaseException, ZodValidationPipe } from "@open-dpp/exception";
import { z } from "zod";

/**
 * The `limit` of the media list. Bounded, unlike the limit of the other lists: without a lower
 * bound the query would run unlimited, and without an upper bound one request could still ask
 * for every file.
 */
const MediaPageLimitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(MEDIA_INFO_PAGE_MAX_SIZE)
  .default(MEDIA_INFO_PAGE_MAX_SIZE);

/**
 * Size and virus checks. The type is detected from the content by `MediaService`, which
 * rejects unsupported files with a 400.
 */
function uploadedMediaPipe(): ParseFilePipe {
  return new ParseFilePipe({
    validators: [
      new MaxFileSizeValidator({ maxSize: MEDIA_UPLOAD_MAX_SIZE_BYTES }),
      new VirusScanFileValidator({ storageType: "memory" }),
    ],
  });
}

/**
 * The only failures the download route collapses into a 404: the missing-record case from the
 * media lookup and the membership denial `loadMediaForMember` normalizes to the same
 * NotFoundException, so the response cannot be used to enumerate which mediaIds exist.
 * Database, object-store and other operational errors are unexpected and must surface as a 5xx
 * via Nest's exception layer instead of being masked.
 */
function isMediaNotFoundError(error: unknown): boolean {
  return error instanceof NotFoundInDatabaseException || error instanceof NotFoundException;
}

@Controller("media")
export class MediaController {
  private readonly filesService: MediaService;
  private readonly membersService: MembersService;

  constructor(filesService: MediaService, membersService: MembersService) {
    this.filesService = filesService;
    this.membersService = membersService;
  }

  @Get("by-organization")
  async getFileInfoByOrganization(
    @OrganizationId() organizationId: string,
    @Query("limit", new ZodValidationPipe(MediaPageLimitSchema)) limit: number,
    @CursorQueryParam() cursor: string | undefined,
  ): Promise<MediaInfoPaginationDto> {
    const page = await this.filesService.findPageByOrganizationId(
      organizationId,
      Pagination.create({ limit, cursor }),
    );
    return MediaInfoPaginationDtoSchema.parse(page.toPlain());
  }

  @Get(":id/download")
  @Header("Cache-Control", MEDIA_CACHE_CONTROL)
  async streamFile(
    @Param("id") id: string,
    @AuthSession() session: Session,
    @Res() res: express.Response,
  ): Promise<void> {
    try {
      const media = await this.loadMediaForMember(id, session.userId);
      const stream = await this.filesService.getFilestreamOfMedia(media);
      sendMediaFile(res, { media, stream });
    } catch (error) {
      if (!isMediaNotFoundError(error)) {
        throw error;
      }
      res.status(404).json({ error: "File not found" });
    }
  }

  @Get(":id/info")
  @Header("Cache-Control", MEDIA_CACHE_CONTROL)
  async getMediaInfo(
    @Param("id") id: string,
    @AuthSession() session: Session,
  ): Promise<PublicMediaInfoDto> {
    return toPublicMediaInfo(await this.loadMediaForMember(id, session.userId));
  }

  @Delete(":id")
  async deleteFile(@Param("id") id: string, @AuthSession() session: Session) {
    const media = await this.loadMediaForMember(id, session.userId);
    return await this.filesService.deleteFileById(media.id);
  }

  /**
   * Load a media by id, but only if the caller is a member of the media's OWNING organization
   * (derived from `media.ownedByOrganizationId`, not the request's active-org header — avoids the
   * cross-tenant IDOR where any authenticated user reads another org's media by id). 404 otherwise.
   */
  private async loadMediaForMember(id: string, userId: string): Promise<Media> {
    let media: Media;
    try {
      media = await this.filesService.findOneOrFail(id);
    } catch (error) {
      if (!(error instanceof NotFoundInDatabaseException)) {
        throw error;
      }
      // Collapse "does not exist" into the same 404 as "not a member" so the response shape
      // cannot be used to enumerate which mediaIds exist.
      throw new NotFoundException("Media not found");
    }
    if (!(await this.membersService.isMemberOfOrganization(userId, media.ownedByOrganizationId))) {
      throw new NotFoundException("Media not found");
    }
    return media;
  }

  @Post("upload")
  @Policy(PolicyKeyList.MEDIA_STORAGE_LIMIT)
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
    }),
  )
  async uploadFile(
    @UploadedFile(uploadedMediaPipe())
    file: Express.Multer.File,
    @OrganizationId() orgId: string,
    @AuthSession() session: Session,
  ): Promise<{
    mediaId: string;
  }> {
    const media = await this.filesService.uploadMedia(
      file.originalname,
      file.buffer,
      session.userId,
      orgId,
    );
    return {
      mediaId: media.id,
    };
  }

  @Post("organization-profile")
  @Policy(PolicyKeyList.MEDIA_STORAGE_LIMIT)
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
    }),
  )
  async uploadOrganizationProfile(
    @UploadedFile(uploadedMediaPipe())
    file: Express.Multer.File,
    @OrganizationId() orgId: string,
    @AuthSession() session: Session,
  ): Promise<{
    mediaId: string;
  }> {
    const media = await this.filesService.uploadMedia(
      file.originalname,
      file.buffer,
      session.userId,
      orgId,
      {
        allowedMimeTypes: ORGANIZATION_PROFILE_UPLOAD_MIME_TYPES,
        remoteFolders: [BucketDefaultPaths.ORGANIZATION_PROFILE_PICTURES],
      },
    );
    return {
      mediaId: media.id,
    };
  }
}
