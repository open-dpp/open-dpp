import { Type } from "@nestjs/common";
import { Migration } from "./domain/migration";
import { AlignOrganizationSlugsMigration } from "./scripts/20261013162954-align-organization-slugs";
import { DropUnusedMediaIndexMigration } from "./scripts/20261127142621-drop-unused-media-index";
import { UniquePassportFieldMediaMigration } from "./scripts/20261129172857-unique-passport-field-media";
import { CreateSessionIndexesMigration } from "./scripts/20261130093941-create-session-indexes";
import { SetOfficialPermalinksMigration } from "./scripts/20261202113000-set-official-permalinks";
import { SeedUsageCountsMigration } from "./scripts/20261213153206-seed-usage-counts";

export const MIGRATION_CLASSES: Type<Migration>[] = [
  AlignOrganizationSlugsMigration,
  DropUnusedMediaIndexMigration,
  UniquePassportFieldMediaMigration,
  CreateSessionIndexesMigration,
  SetOfficialPermalinksMigration,
  SeedUsageCountsMigration,
];
