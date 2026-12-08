import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { DatabaseModule } from "../database/database.module";
import { UsersModule } from "../identity/users/users.module";
import { TraceabilityEventsApplicationService } from "./application/services/traceability-events.application.service";
import {
  PendingIpCheckDocument,
  PendingIpCheckSchema,
} from "./infrastructure/pending-ip-check.document";
import { PendingIpChecksRepository } from "./infrastructure/pending-ip-checks.repository";
import {
  PendingIpErasureDocument,
  PendingIpErasureSchema,
} from "./infrastructure/pending-ip-erasure.document";
import { PendingIpErasuresRepository } from "./infrastructure/pending-ip-erasures.repository";
import {
  DppEventSchema,
  TraceabilityEventDocument,
} from "./infrastructure/traceability-event.document";
import { TraceabilityEventsService } from "./infrastructure/traceability-events.service";
import { TraceabilityEventsController } from "./presentation/traceability-events.controller";

@Module({
  imports: [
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
    DatabaseModule,
    // UsersModule imports this module to clear the ips of the events of a deleted User
    forwardRef(() => UsersModule),
  ],
  providers: [
    TraceabilityEventsService,
    PendingIpChecksRepository,
    PendingIpErasuresRepository,
    TraceabilityEventsApplicationService,
  ],
  controllers: [TraceabilityEventsController],
  exports: [TraceabilityEventsService, TraceabilityEventsApplicationService],
})
export class TraceabilityEventsModule {}
