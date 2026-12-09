import { z } from "zod";

/** The body of `DELETE /users/me`: a User confirms their own deletion with their current password. */
export const DeleteMeDtoSchema = z.object({
  password: z.string().min(1).max(1024),
});

export type DeleteMeDto = z.infer<typeof DeleteMeDtoSchema>;
