import { ConflictError, NotFoundError, ValueError } from "@open-dpp/exception";
import { Permalink } from "./permalink";

/**
 * The permalinks of one passport. Rules that span several of them live here, such as which one is
 * official.
 */
export class PassportPermalinks {
  private constructor(
    private readonly passportId: string,
    private readonly isDraft: boolean,
    private readonly permalinks: ReadonlyArray<Permalink>,
  ) {}

  static create(
    passportId: string,
    isDraft: boolean,
    permalinks: ReadonlyArray<Permalink>,
  ): PassportPermalinks {
    if (permalinks.some((permalink) => permalink.passportId !== passportId)) {
      throw new ValueError(`All permalinks must belong to passport ${passportId}`);
    }
    return new PassportPermalinks(passportId, isDraft, permalinks);
  }

  /**
   * The permalinks to save, in this order within one transaction, when `added` joins the passport.
   * The new permalink is always the last one. The demoted one comes first, because a passport can
   * only store one official permalink.
   *
   * The first permalink always becomes official. Otherwise only a request on a draft moves the
   * flag: it goes to `added` unless `options.makeOfficial` is `false`. Without `options`, such as
   * for a system-created permalink, the current official permalink stays.
   *
   * @throws ConflictError if `options.makeOfficial` is `true` but the passport is no draft and already
   * has an official permalink
   */
  add(added: Permalink, options?: { makeOfficial?: boolean }): Permalink[] {
    if (added.passportId !== this.passportId) {
      throw new ValueError(`Permalink ${added.id} does not belong to passport ${this.passportId}`);
    }
    if (!this.permalinks.some((permalink) => permalink.isOfficial)) {
      return [added.withOfficial()];
    }
    if (options?.makeOfficial === true && !this.isDraft) {
      throw new ConflictError(
        "The official permalink can only be changed while the passport is a draft.",
      );
    }
    if (!options || !this.isDraft || options.makeOfficial === false) {
      return [added];
    }
    const demoted = this.permalinks
      .filter((permalink) => permalink.isOfficial)
      .map((permalink) => permalink.withoutOfficial());
    return [...demoted, added.withOfficial()];
  }

  /**
   * The permalinks that change when `permalinkId` becomes the official one. Save them in this
   * order within one transaction: the demoted one comes first, because a passport can only store
   * one official permalink.
   *
   * @throws ConflictError if the passport is no draft
   * @throws NotFoundError if the passport does not have `permalinkId`
   */
  makeOfficial(permalinkId: string): Permalink[] {
    if (!this.isDraft) {
      throw new ConflictError(
        "The official permalink can only be changed while the passport is a draft.",
      );
    }
    const next = this.permalinks.find((permalink) => permalink.id === permalinkId);
    if (!next) {
      throw new NotFoundError(`Permalink ${permalinkId} not found`);
    }
    if (next.isOfficial) {
      return [];
    }
    const demoted = this.permalinks
      .filter((permalink) => permalink.isOfficial)
      .map((permalink) => permalink.withoutOfficial());
    return [...demoted, next.withOfficial()];
  }

  /**
   * The permalinks to save once `permalinkId` is deleted. Delete it first, within the same
   * transaction: if it is the official one, the newest remaining permalink takes over the flag.
   *
   * @throws NotFoundError if the passport does not have `permalinkId`
   * @throws ConflictError if it is published or the last one of the passport
   */
  remove(permalinkId: string): Permalink[] {
    const removed = this.permalinks.find((permalink) => permalink.id === permalinkId);
    if (!removed) {
      throw new NotFoundError(`Permalink ${permalinkId} not found`);
    }
    if (removed.publishedUrl !== null) {
      throw new ConflictError(`Permalink ${permalinkId} has been published and cannot be deleted`);
    }
    const remaining = this.permalinks.filter((permalink) => permalink.id !== permalinkId);
    if (remaining.length === 0) {
      throw new ConflictError(
        `Permalink ${permalinkId} is the last one of its passport and cannot be deleted`,
      );
    }
    if (!removed.isOfficial) {
      return [];
    }
    const newest = remaining.reduce((latest, permalink) =>
      permalink.createdAt > latest.createdAt ? permalink : latest,
    );
    return [newest.withOfficial()];
  }
}
