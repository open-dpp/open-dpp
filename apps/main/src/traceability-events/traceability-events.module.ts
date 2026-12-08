import { forwardRef, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { UsersModule } from "../identity/users/users.module";
import {
  PendingIpErasureDocument,
  PendingIpErasureSchema,
} from "./infrastructure/pending-ip-erasure.document";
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
  providers: [TraceabilityEventsService],
  controllers: [TraceabilityEventsController],
  exports: [TraceabilityEventsService],
})
export class TraceabilityEventsModule {}
