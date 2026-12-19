import { HttpModule } from "@nestjs/axios";
import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AasModule } from "../aas/aas.module";

import { SubmodelRegistryInitializer } from "../aas/presentation/submodel-registry-initializer";
import { BulkImportModule } from "../bulk-import/bulk-import.module";
import { DatabaseModule } from "../database/database.module";
import { AuthModule } from "../identity/auth/auth.module";
import { OrganizationsModule } from "../identity/organizations/organizations.module";
import { PresentationConfigurationsModule } from "../presentation-configurations/presentation-configurations.module";
import { OrganizationCreatedListener } from "./application/listeners/organization-created.listener";
import { OfficialTemplatesImportService } from "./application/services/official-templates-import.service";
import { TemplateAssetsService } from "./application/services/template-assets.service";
import { TemplateService } from "./application/template.service";
import { OfficialTemplateRepository } from "./infrastructure/official-template.repository";
import { TemplateRepository } from "./infrastructure/template.repository";
import { TemplateDoc, TemplateSchema } from "./infrastructure/template.schema";
import { TemplateController } from "./presentation/template.controller";
import { ActivityHistoryModule } from "../activity-history/activity-history.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: TemplateDoc.name,
        schema: TemplateSchema,
      },
    ]),
    ActivityHistoryModule,
    AasModule,
    AuthModule,
    HttpModule.register({ timeout: 60_000 }),
    DatabaseModule,
    forwardRef(() => BulkImportModule),
    OrganizationsModule,
    PresentationConfigurationsModule,
  ],
  controllers: [TemplateController],
  providers: [
    SubmodelRegistryInitializer,
    TemplateRepository,
    TemplateService,
    OfficialTemplateRepository,
    OfficialTemplatesImportService,
    OrganizationCreatedListener,
    TemplateAssetsService,
  ],
  exports: [TemplateRepository, TemplateService, TemplateAssetsService],
})
export class TemplatesModule {}
