import { Injectable } from "@nestjs/common";
import { AasRepository } from "../../../aas/infrastructure/aas.repository";
import { TemplateRepository } from "../../infrastructure/template.repository";

/** What the Templates of an Organization describe, read across their shells. */
@Injectable()
export class TemplateAssetsService {
  constructor(
    private readonly templateRepository: TemplateRepository,
    private readonly aasRepository: AasRepository,
  ) {}

  /**
   * Whether the Organization holds a Template whose shell carries one of these `globalAssetId`s.
   * An official template file fixes the id, and a duplicate of the Template keeps it.
   */
  async holdsTemplateForAnyAsset(
    organizationId: string,
    globalAssetIds: readonly string[],
  ): Promise<boolean> {
    const shellIds = await this.templateRepository.findShellIdsByOrganizationId(organizationId);
    if (shellIds.length === 0) {
      return false;
    }
    const shells = await this.aasRepository.findByIds(shellIds);
    return [...shells.values()].some((shell) =>
      globalAssetIds.includes(shell.assetInformation.globalAssetId ?? ""),
    );
  }
}
