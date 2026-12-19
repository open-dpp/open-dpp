import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EnvService } from "@open-dpp/env";
import { UsersModule } from "../identity/users/users.module";
import { InstanceSettingsModule } from "../instance-settings/instance-settings.module";
import {
  ACCESS_CODE_HASHER,
  AccessCodesService,
} from "./application/services/access-codes.service";
import { ChallengeRegistry } from "./domain/challenge-registry";
import { challengeDefinitions } from "./domain/definitions/challenge-definitions";
import { AccessCodeRepository } from "./infrastructure/adapters/access-code.repository";
import { ChallengeSessionRepository } from "./infrastructure/adapters/challenge-session.repository";
import { HmacAccessCodeHasher } from "./infrastructure/adapters/hmac-access-code-hasher";
import { AccessCodeDoc, AccessCodeSchema } from "./infrastructure/schemas/access-code.schema";
import {
  ChallengeSessionDoc,
  ChallengeSessionSchema,
} from "./infrastructure/schemas/challenge-session.schema";
import { ChallengeModeAdminController } from "./presentation/challenge-mode-admin.controller";

/** The Challenge definitions the registry checks; tests replace them to prove the check. */
export const CHALLENGE_DEFINITIONS = Symbol("CHALLENGE_DEFINITIONS");

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ChallengeSessionDoc.name, schema: ChallengeSessionSchema },
      { name: AccessCodeDoc.name, schema: AccessCodeSchema },
    ]),
    InstanceSettingsModule,
    UsersModule,
  ],
  controllers: [ChallengeModeAdminController],
  providers: [
    { provide: CHALLENGE_DEFINITIONS, useValue: challengeDefinitions },
    {
      // Checked whether or not Challenge Mode is on: a broken definition stops the backend
      provide: ChallengeRegistry,
      useFactory: (definitions: readonly unknown[]) => ChallengeRegistry.create(definitions),
      inject: [CHALLENGE_DEFINITIONS],
    },
    {
      provide: ACCESS_CODE_HASHER,
      useFactory: (envService: EnvService) =>
        new HmacAccessCodeHasher(envService.get("OPEN_DPP_AUTH_SECRET")),
      inject: [EnvService],
    },
    ChallengeSessionRepository,
    AccessCodeRepository,
    AccessCodesService,
  ],
  exports: [ChallengeRegistry, ChallengeSessionRepository],
})
export class ChallengeModeModule {}
