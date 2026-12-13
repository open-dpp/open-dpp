import { Injectable } from "@nestjs/common";
import { PolicyKeyList } from "@open-dpp/dto";
import { DbSessionOptions } from "../../database/query-options";
import {
  UsageSource,
  UsageSourceRegistry,
} from "../../policy/infrastructure/usage-source.registry";
import { MediaService } from "./media.service";

/** The Usage of the media storage limit is the size of all media of the Organization, in bytes. */
@Injectable()
export class MediaUsageSource implements UsageSource {
  readonly key = PolicyKeyList.MEDIA_STORAGE_LIMIT;

  constructor(
    private readonly mediaService: MediaService,
    registry: UsageSourceRegistry,
  ) {
    registry.register(this);
  }

  async count(organizationId: string, options?: DbSessionOptions): Promise<number> {
    return await this.mediaService.calculateOrganizationStorageUsage(organizationId, options);
  }
}
