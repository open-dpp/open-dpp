import type {
  PermalinkPublicDto,
  PresentationConfigurationDto,
  UniqueProductIdentifierListItemDto,
} from "@open-dpp/dto";
import { PermalinkKind, UniqueProductIdentifierType } from "@open-dpp/dto";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { usePermalinkCreateDialog } from "./permalink-create-dialog.ts";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  logErrorWithNotification: vi.fn(),
}));

vi.mock("../lib/api-client", () => ({
  default: { dpp: { permalinks: { create: mocks.create } } },
}));
vi.mock("../stores/error.handling", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

const openDppUpi = {
  uuid: "open-dpp-upi",
  type: UniqueProductIdentifierType.OPEN_DPP_UUID,
} as UniqueProductIdentifierListItemDto;
const gs1Upi = {
  uuid: "gs1-upi",
  type: UniqueProductIdentifierType.GS1,
  gtin: "09501101020917",
  batch: null,
  serial: "SER-1",
} as UniqueProductIdentifierListItemDto;

const configs = [{ id: "older-config" }, { id: "newest-config" }] as PresentationConfigurationDto[];

const created = { id: "created" } as PermalinkPublicDto;

function setup({ isDraft = true, isFirstPermalink = false, preselected = "" } = {}) {
  const first = ref(isFirstPermalink);
  const preselectedUpiId = ref(preselected || undefined);
  const onCreated = vi.fn();
  const dialog = usePermalinkCreateDialog({
    passportId: "passport",
    upis: [openDppUpi, gs1Upi],
    configs,
    preselectedUpiId,
    isDraft,
    isFirstPermalink: first,
    onCreated,
  });
  return { ...dialog, first, preselectedUpiId, onCreated };
}

function conflict() {
  return new AxiosError("conflict", undefined, undefined, undefined, {
    status: 409,
  } as never);
}

describe("usePermalinkCreateDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.create.mockResolvedValue({ data: created });
  });

  describe("form", () => {
    it("creates an open-dpp permalink for the newest configuration", async () => {
      const { slug, baseUrl, submit, onCreated } = setup();
      slug.value = "  my-slug ";
      baseUrl.value = "   ";

      await submit();

      expect(mocks.create).toHaveBeenCalledWith({
        kind: PermalinkKind.OPEN_DPP,
        passportId: "passport",
        uniqueProductIdentifierId: null,
        presentationConfigurationId: "newest-config",
        slug: "my-slug",
        baseUrl: null,
        makeOfficial: true,
      });
      expect(onCreated).toHaveBeenCalledWith(created);
    });

    it("creates a GS1 Digital Link permalink for a GS1 identifier", async () => {
      const { selectedUpiId, gs1DataAttributes, submit } = setup();
      selectedUpiId.value = gs1Upi.uuid;
      gs1DataAttributes.value = { "17": "261231" };

      await submit();

      expect(mocks.create).toHaveBeenCalledWith({
        kind: PermalinkKind.GS1_LINK,
        passportId: "passport",
        uniqueProductIdentifierId: gs1Upi.uuid,
        presentationConfigurationId: null,
        baseUrl: null,
        gs1DataAttributes: { "17": "261231" },
        makeOfficial: true,
      });
    });

    it("does not submit invalid GS1 data attributes", async () => {
      const { selectedUpiId, gs1AttributesValid, canSubmit, submit } = setup();
      selectedUpiId.value = gs1Upi.uuid;
      gs1AttributesValid.value = false;

      await submit();

      expect(canSubmit.value).toBe(false);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("starts over after a permalink was created", async () => {
      const { selectedUpiId, slug, makeOfficial, submit } = setup();
      selectedUpiId.value = openDppUpi.uuid;
      slug.value = "my-slug";
      makeOfficial.value = false;

      await submit();

      expect(selectedUpiId.value).toBeUndefined();
      expect(slug.value).toBe("");
      expect(makeOfficial.value).toBe(true);
    });

    it.each([
      [openDppUpi.uuid, "permalink.create.slugConflict"],
      [gs1Upi.uuid, "permalink.create.upiConflict"],
    ])("explains a conflict for %s and keeps the input", async (upiId, message) => {
      mocks.create.mockRejectedValue(conflict());
      const { selectedUpiId, conflictError, busy, submit, onCreated } = setup();
      selectedUpiId.value = upiId;

      await submit();

      expect(conflictError.value).toBe(message);
      expect(selectedUpiId.value).toBe(upiId);
      expect(busy.value).toBe(false);
      expect(onCreated).not.toHaveBeenCalled();
    });

    it("reports any other failure", async () => {
      const error = new Error("offline");
      mocks.create.mockRejectedValue(error);
      const { conflictError, submit } = setup();

      await submit();

      expect(conflictError.value).toBeNull();
      expect(mocks.logErrorWithNotification).toHaveBeenCalledWith(
        "permalink.create.createFailed",
        error,
      );
    });

    it("selects a preselected identifier, also when it arrives later", async () => {
      const { selectedUpiId, preselectedUpiId } = setup({ preselected: openDppUpi.uuid });
      expect(selectedUpiId.value).toBe(openDppUpi.uuid);

      preselectedUpiId.value = gs1Upi.uuid;
      await nextTick();

      expect(selectedUpiId.value).toBe(gs1Upi.uuid);
    });

    it("labels a GS1 identifier with its parts and any other with its id", () => {
      const { upiLabel } = setup();

      expect(upiLabel(gs1Upi)).toBe("09501101020917 / SER-1");
      expect(upiLabel(openDppUpi)).toBe(openDppUpi.uuid);
    });
  });

  describe("official permalink", () => {
    it("asks on a draft and is ticked by default", () => {
      const { isOfficialChoiceOffered, isOfficialChoiceLocked, makeOfficial } = setup();

      expect(isOfficialChoiceOffered.value).toBe(true);
      expect(isOfficialChoiceLocked.value).toBe(false);
      expect(makeOfficial.value).toBe(true);
    });

    it("keeps the current official permalink when unticked", async () => {
      const { makeOfficial, submit } = setup();
      makeOfficial.value = false;

      await submit();

      expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ makeOfficial: false }));
    });

    it("cannot be unticked for the first permalink", () => {
      const { isOfficialChoiceLocked, makeOfficial, first } = setup();
      makeOfficial.value = false;

      first.value = true;

      expect(isOfficialChoiceLocked.value).toBe(true);
      expect(makeOfficial.value).toBe(true);
    });

    it("neither asks nor sends anything once the passport is no draft", async () => {
      const { isOfficialChoiceOffered, submit } = setup({ isDraft: false });

      await submit();

      expect(isOfficialChoiceOffered.value).toBe(false);
      expect(mocks.create.mock.calls[0]![0]).not.toHaveProperty("makeOfficial");
    });
  });
});
