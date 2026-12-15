import { Permalink } from "../../permalink/domain/permalink";

export class RegistryExportItem {
  private constructor(public readonly uniqueProductIdentifier: string) {}

  static create(data: { uniqueProductIdentifier: string }): RegistryExportItem {
    return new RegistryExportItem(data.uniqueProductIdentifier);
  }

  /**
   * Builds the item of one passport from its permalinks. The identifier is the published URL of
   * the official permalink. Returns undefined if no permalink is official or the official one has
   * no published URL; no other permalink substitutes it.
   */
  static fromPermalinks(permalinks: ReadonlyArray<Permalink>): RegistryExportItem | undefined {
    const official = permalinks.find((permalink) => permalink.isOfficial);
    return official?.publishedUrl
      ? RegistryExportItem.create({ uniqueProductIdentifier: official.publishedUrl })
      : undefined;
  }

  toPlain() {
    return { uniqueProductIdentifier: this.uniqueProductIdentifier };
  }
}
