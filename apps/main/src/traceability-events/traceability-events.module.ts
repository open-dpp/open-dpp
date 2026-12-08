import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { UsersModule } from "../identity/users/users.module";
import { TraceabilityEventsApplicationService } from "./application/services/traceability-events.application.service";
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
        name: PendingIpErasureDocument.name,
        schema: PendingIpErasureSchema,
      },
    ]),
    // UsersModule imports this module to clear the ips of the events of a deleted User
    forwardRef(() => UsersModule),
  ],
  providers: [
    TraceabilityEventsService,
    PendingIpErasuresRepository,
    TraceabilityEventsApplicationService,
  ],
  controllers: [TraceabilityEventsController],
  exports: [TraceabilityEventsService, TraceabilityEventsApplicationService],
})
export class TraceabilityEventsModule {}
