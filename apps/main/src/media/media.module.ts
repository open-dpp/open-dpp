import { HttpModule } from "@nestjs/axios";
import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EnvModule } from "@open-dpp/env";
import { DatabaseModule } from "../database/database.module";
import { OrganizationsModule } from "../identity/organizations/organizations.module";
import { PolicyModule } from "../policy/policy.module";
import { MediaUsageSource } from "./infrastructure/media-usage.source";
import { MediaDbSchema, MediaDoc } from "./infrastructure/media.schema";
import { MediaService } from "./infrastructure/media.service";
import { MediaController } from "./presentation/media.controller";

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: MediaDoc.name,
        schema: MediaDbSchema,
      },
    ]),
    HttpModule,
    EnvModule,
    OrganizationsModule,
    DatabaseModule,
    PolicyModule,
  ],
  providers: [MediaService, MediaUsageSource],
  controllers: [MediaController],
  exports: [MediaService],
})
export class MediaModule {}
