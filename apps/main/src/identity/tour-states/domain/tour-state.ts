import { randomUUID } from "node:crypto";
import type { TourDtoType, TourProgressDto, TourStatusDtoType } from "@open-dpp/dto";
import { TourProgressDtoSchema, TourStateDtoSchema } from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { z } from "zod";

const TourStatePlainSchema = TourStateDtoSchema.extend({
  id: z.string().min(1),
  userId: z.string().min(1),
});
export type TourStatePlain = z.infer<typeof TourStatePlainSchema>;

/** How far a User got with one guided tour. A tour the User never started has no TourState. */
export class TourState {
  private constructor(
    public readonly id: string,
    public readonly userId: string,
    public readonly tour: TourDtoType,
    public readonly status: TourStatusDtoType,
    public readonly version: number,
  ) {}

  static create(data: Omit<TourStatePlain, "id">): TourState {
    return TourState.fromPlain({ ...data, id: randomUUID() });
  }

  static fromPlain(plain: unknown): TourState {
    const parsed = TourStatePlainSchema.safeParse(plain);
    if (!parsed.success) {
      throw new ValueError(z.prettifyError(parsed.error));
    }
    const { id, userId, tour, status, version } = parsed.data;
    return new TourState(id, userId, tour, status, version);
  }

  /**
   * The progress of an older version of the tour changes nothing: it comes from a tab that was
   * opened before the newer one, and would make the newer tour start again.
   */
  withProgress(progress: TourProgressDto): TourState {
    const { status, version } = TourProgressDtoSchema.parse(progress);
    return version < this.version
      ? this
      : new TourState(this.id, this.userId, this.tour, status, version);
  }

  toPlain(): TourStatePlain {
    return {
      id: this.id,
      userId: this.userId,
      tour: this.tour,
      status: this.status,
      version: this.version,
    };
  }
}
