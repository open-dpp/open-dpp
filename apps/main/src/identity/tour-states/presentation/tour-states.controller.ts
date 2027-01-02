import { Body, Controller, Get, Param, Put } from "@nestjs/common";
import type { TourDtoType, TourProgressDto, TourStateDto } from "@open-dpp/dto";
import { TourDtoEnum, TourProgressDtoSchema, TourStateDtoSchema } from "@open-dpp/dto";
import type { Session } from "../../auth/domain/session";
import { AuthSession } from "../../auth/presentation/decorators/auth-session.decorator";
import { TourStatesService } from "../application/services/tour-states.service";

@Controller("users/me/tours")
export class TourStatesController {
  constructor(private readonly tourStatesService: TourStatesService) {}

  /** A tour the user has not started is missing from the list. */
  @Get()
  async list(@AuthSession() session: Session): Promise<TourStateDto[]> {
    const tourStates = await this.tourStatesService.findAllByUserId(session.userId);
    return tourStates.map((tourState) => TourStateDtoSchema.parse(tourState.toPlain()));
  }

  @Put(":tour")
  async saveProgress(
    @AuthSession() session: Session,
    @Param("tour", { schema: TourDtoEnum }) tour: TourDtoType,
    @Body({ schema: TourProgressDtoSchema }) body: TourProgressDto,
  ): Promise<TourStateDto> {
    const tourState = await this.tourStatesService.saveProgress(session.userId, tour, body);
    return TourStateDtoSchema.parse(tourState.toPlain());
  }
}
