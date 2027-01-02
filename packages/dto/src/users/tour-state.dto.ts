import { z } from "zod";

/** The guided tours of the application. */
export const TourDto = {
  FirstPassport: "first-passport",
} as const;

export const TourDtoEnum = z.enum(TourDto);
export type TourDtoType = z.infer<typeof TourDtoEnum>;

/** A tour the user has not started has no state at all. */
export const TourStatusDto = {
  Done: "done",
} as const;

export const TourStatusDtoEnum = z.enum(TourStatusDto);
export type TourStatusDtoType = z.infer<typeof TourStatusDtoEnum>;

export const TourProgressDtoSchema = z.object({
  status: TourStatusDtoEnum,
  /** The version of the tour the status is about. A client with a newer tour offers it again. */
  version: z.int().min(1),
});
export type TourProgressDto = z.infer<typeof TourProgressDtoSchema>;

export const TourStateDtoSchema = TourProgressDtoSchema.extend({
  tour: TourDtoEnum,
});
export type TourStateDto = z.infer<typeof TourStateDtoSchema>;
