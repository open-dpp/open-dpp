import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { MongooseModule } from "@nestjs/mongoose";
import { EnvModule } from "@open-dpp/env";
import { DatabaseModule } from "../database/database.module";
import { LimitRepository } from "./infrastructure/limit.repository";
import { LimitDoc, LimitSchema } from "./infrastructure/limit.schema";
import { PolicyService } from "./infrastructure/policy.service";
import { QuotaRepository } from "./infrastructure/quota.repository";
import { QuotaDoc, QuotaSchema } from "./infrastructure/quota.schema";
import { UsageSourceRegistry } from "./infrastructure/usage-source.registry";
import { PolicyManagementService } from "./application/services/policy-management.service";
import { LimitExceededErrorFilter } from "./presentation/limit-exceeded.filter";
import { PolicyController } from "./presentation/policy.controller";

/**
 * Depends on no module that holds counted data. Passports, media and Members import this module
 * and register a `UsageSource` with the `UsageSourceRegistry` instead.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LimitDoc.name, schema: LimitSchema },
      { name: QuotaDoc.name, schema: QuotaSchema },
    ]),
    EnvModule,
    DatabaseModule,
  ],
  controllers: [PolicyController],
  providers: [
    PolicyService,
    PolicyManagementService,
    UsageSourceRegistry,
    LimitRepository,
    QuotaRepository,
    // Global, so that every app that has this module answers a refusal in the same way.
    { provide: APP_FILTER, useClass: LimitExceededErrorFilter },
  ],
  exports: [PolicyService, PolicyManagementService, UsageSourceRegistry],
})
export class PolicyModule {}
