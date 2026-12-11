import type { TestingModule } from "@nestjs/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APP_GUARD } from "@nestjs/core";
import { MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../database/config";
import { TransactionService } from "../../database/transaction.service";
import { EmailService } from "../../email/email.service";
import { AuthModule } from "../../identity/auth/auth.module";
import { AuthGuard } from "../../identity/auth/infrastructure/guards/auth.guard";
import { OrganizationsModule } from "../../identity/organizations/organizations.module";
import { UsersModule } from "../../identity/users/users.module";
import { TraceabilityEventsApplicationService } from "../application/services/traceability-events.application.service";
import {
  PendingIpCheckDocument,
  PendingIpCheckSchema,
} from "../infrastructure/pending-ip-check.document";
import { PendingIpChecksRepository } from "../infrastructure/pending-ip-checks.repository";
import {
  PendingIpErasureDocument,
  PendingIpErasureSchema,
} from "../infrastructure/pending-ip-erasure.document";
import { PendingIpErasuresRepository } from "../infrastructure/pending-ip-erasures.repository";
import {
  DppEventSchema,
  TraceabilityEventDocument,
} from "../infrastructure/traceability-event.document";
import { TraceabilityEventsService } from "../infrastructure/traceability-events.service";
import { TraceabilityEventsController } from "./traceability-events.controller";

describe("dppEventsController", () => {
  let controller: TraceabilityEventsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({
            ...generateMongoConfig(configService),
          }),
          inject: [EnvService],
        }),
        MongooseModule.forFeature([
          {
            name: TraceabilityEventDocument.name,
            schema: DppEventSchema,
          },
          {
            name: PendingIpCheckDocument.name,
            schema: PendingIpCheckSchema,
          },
          {
            name: PendingIpErasureDocument.name,
            schema: PendingIpErasureSchema,
          },
        ]),
        AuthModule,
        OrganizationsModule,
        UsersModule,
      ],
      controllers: [TraceabilityEventsController],
      providers: [
        TransactionService,
        TraceabilityEventsService,
        PendingIpChecksRepository,
        PendingIpErasuresRepository,
        TraceabilityEventsApplicationService,
        {
          provide: APP_GUARD,
          useClass: AuthGuard,
        },
      ],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();

    controller = module.get<TraceabilityEventsController>(TraceabilityEventsController);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });
});
