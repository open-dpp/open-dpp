import { randomUUID } from "node:crypto";
import { type Mock, beforeEach, describe, expect, it, vi } from "vitest";
import { PermalinkKind } from "@open-dpp/dto";
import { NotFoundError } from "@open-dpp/exception";
import { gs1DataAttributesPlainFactory, passportsPlainFactory } from "@open-dpp/testing";
import { DigitalProductDocumentStatus } from "../../../digital-product-document/domain/digital-product-document-status";
import { Pagination } from "../../../pagination/pagination";
import { PagingResult } from "../../../pagination/paging-result";
import { Permalink } from "../../../permalink/domain/permalink";
import { PermalinkRepository } from "../../../permalink/infrastructure/permalink.repository";
import { Period } from "../../../time/period";
import { Passport } from "../../domain/passport";
import { RegistryExportFile } from "../../domain/registry-export-file";
import { PassportRepository } from "../../infrastructure/passport.repository";
import { EuRegistryExportService } from "./eu-registry-export.service";

function passport(): Passport {
  return Passport.fromPlain(passportsPlainFactory.build());
}

function publishedOpenDpp(passportId: string, createdAt = new Date("2026-01-01")) {
  return Permalink.create({ passportId, createdAt }).withPublishedUrl(
    `https://open-dpp.example/p/${randomUUID()}`,
  );
}

function officialPublishedOpenDpp(passportId: string) {
  return publishedOpenDpp(passportId).withOfficial();
}

describe("euRegistryExportService", () => {
  const organizationId = randomUUID();
  let passportRepository: { findAllByOrganizationId: Mock<any> };
  let permalinkRepository: { findAllByPassportId: Mock<any> };
  let service: EuRegistryExportService;
  let permalinksByPassport: Map<string, Permalink[]>;

  /** Pages are served newest first, like the repository does. */
  function servePassports(newestFirst: Passport[], pageSize = 100) {
    passportRepository.findAllByOrganizationId.mockImplementation(
      async (_org: any, options: any) => {
        const pagination: Pagination = options.pagination;
        const start = pagination.cursor ? Number(pagination.cursor) : 0;
        const items = newestFirst.slice(start, start + pageSize);
        const next = start + pageSize;
        pagination.setCursor(next < newestFirst.length ? String(next) : null);
        return PagingResult.create({ pagination, items });
      },
    );
  }

  beforeEach(() => {
    permalinksByPassport = new Map();
    passportRepository = { findAllByOrganizationId: vi.fn() };
    permalinkRepository = {
      findAllByPassportId: vi.fn(async (id: any) => permalinksByPassport.get(id) ?? []),
    };
    service = new EuRegistryExportService(
      passportRepository as unknown as PassportRepository,
      permalinkRepository as unknown as PermalinkRepository,
    );
  });

  async function run(filter: any = {}, onFile?: (file: RegistryExportFile) => void) {
    const files: RegistryExportFile[] = [];
    const generator = service.exportFiles(organizationId, filter);
    let step = await generator.next();
    while (!step.done) {
      files.push(step.value);
      onFile?.(step.value);
      step = await generator.next();
    }
    return { ...step.value, files };
  }

  it("throws NotFoundError before yielding when no published passport matches", async () => {
    servePassports([]);
    const onFile = vi.fn<(file: RegistryExportFile) => void>();
    await expect(run({}, onFile)).rejects.toThrow(NotFoundError);
    expect(onFile).not.toHaveBeenCalled();
  });

  it("queries published passports with template and period filters", async () => {
    servePassports([]);
    const period = Period.fromIso({ start: "2026-01-01T00:00:00.000Z" });
    await run({ templateIds: ["t1"], period }).catch(() => undefined);

    expect(passportRepository.findAllByOrganizationId).toHaveBeenCalledWith(
      organizationId,
      expect.objectContaining({
        filter: {
          status: [DigitalProductDocumentStatus.Published],
          period,
          templateIds: ["t1"],
        },
      }),
    );
  });

  it("exports the published URLs newest passport first", async () => {
    const newest = passport();
    const oldest = passport();
    servePassports([newest, oldest]);
    const newestLink = officialPublishedOpenDpp(newest.id);
    const oldestLink = officialPublishedOpenDpp(oldest.id);
    permalinksByPassport.set(newest.id, [newestLink]);
    permalinksByPassport.set(oldest.id, [oldestLink]);

    const result = await run();

    expect(result.exportedCount).toBe(2);
    expect(result.failedPassportIds).toEqual([]);
    expect(result.files.map((f) => f.toPlain())).toEqual([
      {
        schemaVersion: "1.0.0",
        productGroup: "BATTERIES",
        items: [
          { uniqueProductIdentifier: newestLink.publishedUrl },
          { uniqueProductIdentifier: oldestLink.publishedUrl },
        ],
      },
    ]);
  });

  it("uses the official permalink of a passport with several", async () => {
    const p = passport();
    servePassports([p]);
    const oldest = publishedOpenDpp(p.id, new Date("2026-01-01"));
    const official = Permalink.create({
      passportId: p.id,
      kind: PermalinkKind.GS1_LINK,
      uniqueProductIdentifierId: randomUUID(),
      gs1DataAttributes: gs1DataAttributesPlainFactory.build(),
      createdAt: new Date("2026-02-01"),
    })
      .withPublishedUrl("https://id.gs1.example/01/123")
      .withOfficial();
    permalinksByPassport.set(p.id, [oldest, official]);

    const result = await run();

    expect(result.files[0].toPlain().items).toEqual([
      { uniqueProductIdentifier: official.publishedUrl },
    ]);
  });

  it("does not fail but reports passports without a published official permalink", async () => {
    const ok = passport();
    const noPermalink = passport();
    const unpublished = passport();
    const noOfficial = passport();
    servePassports([ok, noPermalink, unpublished, noOfficial]);
    permalinksByPassport.set(noOfficial.id, [publishedOpenDpp(noOfficial.id)]);
    permalinksByPassport.set(ok.id, [officialPublishedOpenDpp(ok.id)]);
    permalinksByPassport.set(unpublished.id, [
      Permalink.create({ passportId: unpublished.id }).withOfficial(),
      publishedOpenDpp(unpublished.id),
    ]);

    const result = await run();

    expect(result.exportedCount).toBe(1);
    expect(result.files.flatMap((f) => [...f.items])).toHaveLength(1);
    expect(result.failedPassportIds).toEqual([noPermalink.id, unpublished.id, noOfficial.id]);
  });

  it("returns only failed passports when none can be exported", async () => {
    const p = passport();
    servePassports([p]);

    const result = await run();

    expect(result.files).toEqual([]);
    expect(result.exportedCount).toBe(0);
    expect(result.failedPassportIds).toEqual([p.id]);
  });

  it("reads all pages, emits full files while reading, and keeps the rest for the end", async () => {
    const passports = Array.from({ length: 101 }, () => passport());
    servePassports(passports, 40);
    for (const p of passports) {
      permalinksByPassport.set(p.id, [officialPublishedOpenDpp(p.id)]);
    }
    const emittedAtPage: number[] = [];

    const { files, ...result } = await run({}, () => {
      emittedAtPage.push(passportRepository.findAllByOrganizationId.mock.calls.length);
    });

    expect(result.exportedCount).toBe(101);
    expect(files.map((f) => f.items.length)).toEqual([100, 1]);
    // the first full file is emitted after the 3rd page (page size is 40), the remainder after the last one
    expect(emittedAtPage).toEqual([3, 3]);
    expect(files[0].items[0].uniqueProductIdentifier).toBe(
      permalinksByPassport.get(passports[0].id)![0].publishedUrl,
    );
  });
});
