import { z } from "zod";

/** The user confirms the deletion of their own account with their password. */
export const DeleteAccountDtoSchema = z.object({
  password: z.string().min(1).max(1024),
});

export type DeleteAccountDto = z.infer<typeof DeleteAccountDtoSchema>;
