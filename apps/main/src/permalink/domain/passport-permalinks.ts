import { ValueError } from "@open-dpp/exception";
import { Permalink } from "./permalink";

/**
 * The permalinks of one passport. Rules that span several of them live here, such as which one is
 * official.
 */
export class PassportPermalinks {
  private constructor(private readonly permalinks: ReadonlyArray<Permalink>) {}

  static create(passportId: string, permalinks: ReadonlyArray<Permalink>): PassportPermalinks {
    if (permalinks.some((permalink) => permalink.passportId !== passportId)) {
      throw new ValueError(`All permalinks must belong to passport ${passportId}`);
    }
    return new PassportPermalinks(permalinks);
  }

  /**
   * The permalinks that change when `permalinkId` becomes the official one. Save them in this
   * order within one transaction: the demoted one comes first, because a passport can only store
   * one official permalink.
   */
  makeOfficial(permalinkId: string): Permalink[] {
    const next = this.permalinks.find((permalink) => permalink.id === permalinkId);
    if (!next) {
      throw new ValueError(`Permalink ${permalinkId} does not belong to this passport`);
    }
    if (next.isOfficial) {
      return [];
    }
    const demoted = this.permalinks
      .filter((permalink) => permalink.isOfficial)
      .map((permalink) => permalink.withoutOfficial());
    return [...demoted, next.withOfficial()];
  }
}
