import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { TourDtoType } from "@open-dpp/dto";
import { Model } from "mongoose";
import type { DbSessionOptions } from "../../../../database/query-options";
import { convertToDomain, save } from "../../../../lib/repositories";
import { TourState } from "../../domain/tour-state";
import { TourStateDoc, TourStateSchemaVersion } from "../schemas/tour-state.schema";

const fromPlain = async (plain: unknown) => TourState.fromPlain(plain);

@Injectable()
export class TourStatesRepository {
  constructor(@InjectModel(TourStateDoc.name) private readonly model: Model<TourStateDoc>) {}

  async save(tourState: TourState, options?: DbSessionOptions): Promise<TourState> {
    return save(
      tourState,
      this.model,
      TourStateSchemaVersion.v1_0_0,
      fromPlain,
      undefined,
      options,
    );
  }

  async findAllByUserId(userId: string): Promise<TourState[]> {
    const docs = await this.model.find({ userId: { $eq: userId } });
    return Promise.all(docs.map((doc) => convertToDomain(doc, fromPlain)));
  }

  async findByUserIdAndTour(
    userId: string,
    tour: TourDtoType,
    options?: DbSessionOptions,
  ): Promise<TourState | null> {
    const doc = await this.model
      .findOne({ userId: { $eq: userId }, tour: { $eq: tour } })
      .session(options?.session ?? null);
    return doc ? convertToDomain(doc, fromPlain) : null;
  }

  async deleteAllByUserId(userId: string, options?: DbSessionOptions): Promise<void> {
    await this.model.deleteMany({ userId: { $eq: userId } }, options);
  }
}
