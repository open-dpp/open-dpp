import { z } from "zod";
import { DisplayLanguageEnum } from "../users/display-language.dto";

/** A text a Participant reads, in every display language. */
export const LocalizedTextDtoSchema = z.record(DisplayLanguageEnum, z.string());
export type LocalizedTextDto = z.infer<typeof LocalizedTextDtoSchema>;
