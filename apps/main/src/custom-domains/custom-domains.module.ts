import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EnvModule } from "@open-dpp/env";
import { DatabaseModule } from "../database/database.module";
import { InstanceSettingsModule } from "../instance-settings/instance-settings.module";
import { CustomDomainService } from "./application/services/custom-domain.service";
import { CustomDomainProbe } from "./infrastructure/custom-domain-probe";
import { CustomDomainRepository } from "./infrastructure/custom-domain.repository";
import { CustomDomainDoc, CustomDomainSchema } from "./infrastructure/custom-domain.schema";

/**
 * The custom domains themselves. Everything that also needs permalinks (the settings, the host
 * gate) is in `CustomDomainHostingModule`, because the permalinks need this module for their links.
 */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: CustomDomainDoc.name, schema: CustomDomainSchema }]),
    DatabaseModule,
    EnvModule,
    InstanceSettingsModule,
  ],
  providers: [CustomDomainRepository, CustomDomainProbe, CustomDomainService],
  exports: [CustomDomainService],
})
export class CustomDomainsModule {}
