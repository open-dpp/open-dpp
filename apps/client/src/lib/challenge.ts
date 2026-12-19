import type { ChallengeSummaryDto } from "@open-dpp/dto";
import { getShortLocale } from "../stores/language.ts";

/** A Challenge as the Challenge Mode admin page shows it. */
export interface Challenge {
  /** The title in the language of a locale such as `de` or `en-US`, English otherwise. */
  titleIn: (locale: string) => string;
  /** The link a Participant opens to start the Challenge. */
  linkOn: (origin: string) => string;
}

export function makeChallenge(dto: ChallengeSummaryDto): Challenge {
  return {
    titleIn: (locale) => dto.title[getShortLocale(locale)] ?? dto.title.en ?? dto.id,
    linkOn: (origin) => `${origin}/challenge/${dto.id}`,
  };
}

/**
 * The dock and the recorder stay off on every `/challenge/…` page, so a Challenge Session running
 * in this browser never sees the Access Code typed on the start page.
 */
export function hidesChallengeDock(path: string): boolean {
  return path.startsWith("/challenge/");
}
