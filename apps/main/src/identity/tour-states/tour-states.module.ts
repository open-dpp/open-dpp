import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { DatabaseModule } from "../../database/database.module";
import { TourStatesService } from "./application/services/tour-states.service";
import { TourStatesRepository } from "./infrastructure/adapters/tour-states.repository";
import { TourStateDoc, TourStateSchema } from "./infrastructure/schemas/tour-state.schema";
import { TourStatesController } from "./presentation/tour-states.controller";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: TourStateDoc.name, schema: TourStateSchema }]),
    DatabaseModule,
  ],
  controllers: [TourStatesController],
  providers: [TourStatesService, TourStatesRepository],
  exports: [TourStatesRepository],
})
export class TourStatesModule {}
