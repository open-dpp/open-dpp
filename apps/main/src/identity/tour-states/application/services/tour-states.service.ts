import { Injectable } from "@nestjs/common";
import type { TourDtoType, TourProgressDto } from "@open-dpp/dto";
import { TransactionService } from "../../../../database/transaction.service";
import { TourState } from "../../domain/tour-state";
import { TourStatesRepository } from "../../infrastructure/adapters/tour-states.repository";

@Injectable()
export class TourStatesService {
  constructor(
    private readonly tourStatesRepository: TourStatesRepository,
    private readonly transactionService: TransactionService,
  ) {}

  async findAllByUserId(userId: string): Promise<TourState[]> {
    return this.tourStatesRepository.findAllByUserId(userId);
  }

  // In a transaction, which is retried when another tab of the user saves at the same time
  async saveProgress(
    userId: string,
    tour: TourDtoType,
    progress: TourProgressDto,
  ): Promise<TourState> {
    return this.transactionService.withTransaction(async (options) => {
      const current = await this.tourStatesRepository.findByUserIdAndTour(userId, tour, options);
      const next =
        current?.withProgress(progress) ?? TourState.create({ userId, tour, ...progress });
      return this.tourStatesRepository.save(next, options);
    });
  }
}
