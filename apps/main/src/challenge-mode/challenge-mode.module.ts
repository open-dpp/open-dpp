import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EnvService } from "@open-dpp/env";
import { AasModule } from "../aas/aas.module";
import { DatabaseModule } from "../database/database.module";
import { ApiKeysModule } from "../identity/api-keys/api-keys.module";
import { AuthModule } from "../identity/auth/auth.module";
import { AuthController } from "../identity/auth/presentation/auth.controller";
import { OrganizationsModule } from "../identity/organizations/organizations.module";
import { UsersModule } from "../identity/users/users.module";
import { PassportsModule } from "../passports/passports.module";
import { PermalinkModule } from "../permalink/permalink.module";
import { TemplatesModule } from "../templates/templates.module";
import { ChallengeModeSwitchListener } from "./application/listeners/challenge-mode-switch.listener";
import { ChallengeBindingService } from "./application/services/challenge-binding.service";
import { ChallengeParticipantService } from "./application/services/challenge-participant.service";
import { ChallengeReplayService } from "./application/services/challenge-replay.service";
import { ReplayDeletionService } from "./application/services/replay-deletion.service";
import { TypedAccessCodeFinder } from "./application/services/typed-access-code.finder";
import { ParticipantSessionFinder } from "./application/services/participant-session.finder";
import { ChallengeFactsReader } from "./application/services/challenge-facts.reader";
import { ChallengeSessionEndingService } from "./application/services/challenge-session-ending.service";
import {
  CHALLENGE_PREPARATION_TIMEOUT_MS,
  ChallengeStartService,
  DEFAULT_CHALLENGE_PREPARATION_TIMEOUT_MS,
} from "./application/services/challenge-start.service";
import { PreparedOrganizationPreparation } from "./application/services/prepared-organization.preparation";
import { SimulatedClockReader } from "./application/services/simulated-clock.reader";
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
import { ReplayBatchRepository } from "./infrastructure/adapters/replay-batch.repository";
import { AccessCodeDoc, AccessCodeSchema } from "./infrastructure/schemas/access-code.schema";
import {
  ChallengeSessionDoc,
  ChallengeSessionSchema,
} from "./infrastructure/schemas/challenge-session.schema";
import { ReplayBatchDoc, ReplayBatchSchema } from "./infrastructure/schemas/replay-batch.schema";
import { ChallengeBindingListener } from "./presentation/challenge-binding.listener";
import { ChallengeModeAdminController } from "./presentation/challenge-mode-admin.controller";
import { ChallengeParticipantController } from "./presentation/challenge-participant.controller";
import { ChallengeSignOutMiddleware } from "./presentation/challenge-sign-out.middleware";
import { ChallengeStartController } from "./presentation/challenge-start.controller";
import { ChallengeWithdrawalController } from "./presentation/challenge-withdrawal.controller";
import { SimulatedClockMiddleware } from "./presentation/simulated-clock.middleware";

/** The Challenge definitions the registry checks; tests replace them to prove the check. */
export const CHALLENGE_DEFINITIONS = Symbol("CHALLENGE_DEFINITIONS");

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ChallengeSessionDoc.name, schema: ChallengeSessionSchema },
      { name: AccessCodeDoc.name, schema: AccessCodeSchema },
      { name: ReplayBatchDoc.name, schema: ReplayBatchSchema },
    ]),
    InstanceSettingsModule,
    UsersModule,
    AuthModule,
    ApiKeysModule,
    OrganizationsModule,
    TemplatesModule,
    PassportsModule,
    PermalinkModule,
    AasModule,
    DatabaseModule,
  ],
  controllers: [
    ChallengeModeAdminController,
    ChallengeStartController,
    ChallengeParticipantController,
    ChallengeWithdrawalController,
  ],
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
    {
      provide: CHALLENGE_PREPARATION_TIMEOUT_MS,
      useValue: DEFAULT_CHALLENGE_PREPARATION_TIMEOUT_MS,
    },
    ChallengeSessionRepository,
    AccessCodeRepository,
    AccessCodesService,
    ChallengeSessionEndingService,
    PreparedOrganizationPreparation,
    ChallengeStartService,
    ChallengeModeSwitchListener,
    ChallengeBindingService,
    ChallengeBindingListener,
    ParticipantSessionFinder,
    ChallengeParticipantService,
    ReplayBatchRepository,
    ChallengeReplayService,
    ReplayDeletionService,
    TypedAccessCodeFinder,
    ChallengeFactsReader,
    SimulatedClockReader,
  ],
  exports: [ChallengeRegistry, ChallengeSessionRepository],
})
export class ChallengeModeModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // better-auth's sign-out runs behind the AuthController's catch-all route
    consumer.apply(ChallengeSignOutMiddleware).forRoutes(AuthController);
    // Before the guards, on every route: work a request starts keeps its offset
    consumer.apply(SimulatedClockMiddleware).forRoutes({ path: "*", method: RequestMethod.ALL });
  }
}
