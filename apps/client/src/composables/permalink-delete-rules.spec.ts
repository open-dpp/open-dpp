import type { PermalinkPublicDto, UniqueProductIdentifierListItemDto } from "@open-dpp/dto";
import { UniqueProductIdentifierType } from "@open-dpp/dto";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { usePermalinkDeleteRules } from "./permalink-delete-rules.ts";

vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
  }),
}));

function permalink(id: string, isOfficial = false): PermalinkPublicDto {
  return { id, isOfficial, publicUrl: `https://example.com/${id}` } as PermalinkPublicDto;
}

function upi(
  type: UniqueProductIdentifierListItemDto["type"],
  link: PermalinkPublicDto | null,
): UniqueProductIdentifierListItemDto {
  return { type, permalink: link && { id: link.id } } as UniqueProductIdentifierListItemDto;
}

const gs1Upi = (link: PermalinkPublicDto | null) => upi(UniqueProductIdentifierType.GS1, link);

const setup = (...all: PermalinkPublicDto[]) => usePermalinkDeleteRules(ref(all));

const successorMessage = (id: string) =>
  `confirm permalink.list.deleteOfficialSuccessor {"url":"https://example.com/${id}"}`;

describe("usePermalinkDeleteRules", () => {
  it("knows the last permalink of a passport", () => {
    const only = permalink("only", true);

    expect(setup(only).isLastPermalink(only)).toBe(true);
  });

  it("allows deleting when another permalink remains", () => {
    const newer = permalink("newer");
    const older = permalink("older", true);

    const { isLastPermalink } = setup(newer, older);

    expect(isLastPermalink(newer)).toBe(false);
    expect(isLastPermalink(older)).toBe(false);
  });

  it.each([
    ["newest", 0, "second"],
    ["oldest", 2, "newest"],
  ])(
    "names the newest remaining permalink as successor of the official %s one",
    (_, officialIndex, successor) => {
      const all = ["newest", "second", "oldest"].map((id, i) => permalink(id, i === officialIndex));

      const { deleteMessage } = setup(...all);

      expect(deleteMessage(all[officialIndex]!, "confirm")).toBe(successorMessage(successor));
    },
  );

  it("keeps the plain confirmation for any other permalink", () => {
    const other = permalink("other");

    const { deleteMessage } = setup(other, permalink("official", true));

    expect(deleteMessage(other, "confirm")).toBe("confirm");
  });

  describe("GS1 identifiers", () => {
    it("blocks an identifier whose permalink is the last one", () => {
      const only = permalink("only", true);

      const { isLastPermalinkOfUpi } = setup(only);

      expect(isLastPermalinkOfUpi(gs1Upi(only))).toBe(true);
      expect(isLastPermalinkOfUpi(gs1Upi(null))).toBe(false);
    });

    it("ignores the permalink of an identifier that keeps it when deleted", () => {
      const only = permalink("only", true);
      const internalUpi = upi(UniqueProductIdentifierType.OPEN_DPP_UUID, only);

      const { isLastPermalinkOfUpi, upiDeleteMessage } = setup(only);

      expect(isLastPermalinkOfUpi(internalUpi)).toBe(false);
      expect(upiDeleteMessage(internalUpi, "confirm")).toBe("confirm");
    });

    it("names the next official permalink", () => {
      const official = permalink("official", true);

      const { upiDeleteMessage } = setup(official, permalink("other"));

      expect(upiDeleteMessage(gs1Upi(official), "confirm")).toBe(successorMessage("other"));
      expect(upiDeleteMessage(gs1Upi(null), "confirm")).toBe("confirm");
    });
  });
});
