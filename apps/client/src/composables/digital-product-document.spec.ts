import type { ConfirmationOptions } from "primevue/confirmationoptions";
import {
  DigitalProductDocumentStatusDto,
  DigitalProductDocumentStatusModificationMethodDto,
} from "@open-dpp/dto";
import { passportsPlainFactory } from "@open-dpp/testing";
import { mount } from "@vue/test-utils";
import { AxiosError, type AxiosResponse } from "axios";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { HTTPCode } from "../stores/http-codes.ts";
import { useDigitalProductDocument } from "./digital-product-document.ts";
import {
  DigitalProductDocumentType,
  type DigitalProductDocumentTypeType,
} from "../lib/digital-product-document.ts";

const mocks = vi.hoisted(() => {
  return {
    createPassport: vi.fn(),
    deleteById: vi.fn(),
    fetchPassports: vi.fn(),
    getById: vi.fn(),
    routerPush: vi.fn(),
    confirm: vi.fn(),
    modifyStatus: vi.fn(),
    getActivities: vi.fn(),
  };
});

vi.mock("../lib/api-client", () => ({
  default: {
    setActiveOrganizationId: vi.fn(),
    dpp: {
      passports: {
        create: mocks.createPassport,
        getAll: mocks.fetchPassports,
        getById: mocks.getById,
        deleteById: mocks.deleteById,
        modifyStatus: mocks.modifyStatus,
        getActivities: mocks.getActivities,
      },
      templates: {},
    },
  },
}));

vi.mock("vue-router", () => ({
  useRoute: () => ({ path: "/passports" }),
  useRouter: () => ({
    push: mocks.routerPush,
  }),
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("primevue/useconfirm", () => ({
  useConfirm: () => ({
    require: mocks.confirm,
  }),
}));

describe("passports", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
  });

  const mountedWrappers: Array<ReturnType<typeof mount>> = [];

  function mountHarness(type: DigitalProductDocumentTypeType) {
    const Harness = defineComponent({
      name: "use-passports-harness",
      setup() {
        const api = useDigitalProductDocument(type);
        return { api };
      },
      template: "<div></div>",
    });

    const wrapper = mount(Harness);
    mountedWrappers.push(wrapper);
    return {
      wrapper,
      ...(wrapper.vm.api as ReturnType<typeof useDigitalProductDocument>),
    };
  }

  it("should modify digital product document status", async () => {
    const { publish, archive, restore } = mountHarness(DigitalProductDocumentType.Passport);
    const p1 = passportsPlainFactory.build();

    mocks.modifyStatus.mockResolvedValueOnce({
      data: {
        ...p1,
        lastStatusChange: {
          currentStatus: DigitalProductDocumentStatusDto.Published,
          previousStatus: DigitalProductDocumentStatusDto.Draft,
        },
      },
      status: HTTPCode.OK,
    });
    await publish(p1.id);
    expect(mocks.modifyStatus).toHaveBeenCalledWith(p1.id, {
      method: DigitalProductDocumentStatusModificationMethodDto.Publish,
    });

    mocks.modifyStatus.mockResolvedValueOnce({
      data: {
        ...p1,
        lastStatusChange: {
          currentStatus: DigitalProductDocumentStatusDto.Archived,
          previousStatus: DigitalProductDocumentStatusDto.Draft,
        },
      },
      status: HTTPCode.OK,
    });
    await archive(p1.id);
    expect(mocks.modifyStatus).toHaveBeenCalledWith(p1.id, {
      method: DigitalProductDocumentStatusModificationMethodDto.Archive,
    });

    const p2 = passportsPlainFactory.build({
      lastStatusChange: {
        currentStatus: DigitalProductDocumentStatusDto.Archived,
        previousStatus: DigitalProductDocumentStatusDto.Draft,
      },
    });

    mocks.modifyStatus.mockResolvedValueOnce({
      data: {
        ...p2,
        lastStatusChange: {
          currentStatus: DigitalProductDocumentStatusDto.Draft,
          previousStatus: DigitalProductDocumentStatusDto.Archived,
        },
      },
      status: HTTPCode.OK,
    });
    await restore(p2.id);
    expect(mocks.modifyStatus).toHaveBeenCalledWith(p2.id, {
      method: DigitalProductDocumentStatusModificationMethodDto.Restore,
    });
  });

  describe("fetchById", () => {
    it("returns data on 200 response", async () => {
      const { fetchById } = mountHarness(DigitalProductDocumentType.Passport);
      const passport = passportsPlainFactory.build();
      mocks.getById.mockResolvedValueOnce({ status: HTTPCode.OK, data: passport });

      const result = await fetchById(passport.id);

      expect(mocks.getById).toHaveBeenCalledWith(passport.id);
      expect(result).toEqual(passport);
    });

    it("returns null on 404 AxiosError without toasting", async () => {
      const { fetchById } = mountHarness(DigitalProductDocumentType.Passport);
      const error = new AxiosError("Not found");
      error.response = { status: 404 } as AxiosResponse;
      mocks.getById.mockRejectedValueOnce(error);

      const result = await fetchById("missing-id");

      expect(result).toBeNull();
    });

    it("rethrows on non-404 AxiosError", async () => {
      const { fetchById } = mountHarness(DigitalProductDocumentType.Passport);
      const error = new AxiosError("Boom");
      error.response = { status: 500 } as AxiosResponse;
      mocks.getById.mockRejectedValueOnce(error);

      await expect(fetchById("any-id")).rejects.toBe(error);
    });

    it("throws on unexpected non-ok status", async () => {
      const { fetchById } = mountHarness(DigitalProductDocumentType.Passport);
      mocks.getById.mockResolvedValueOnce({ status: HTTPCode.NO_CONTENT, data: null });

      await expect(fetchById("any-id")).rejects.toThrow("Unexpected status 204");
    });
  });

  it("should publish only after the confirmation is accepted", async () => {
    const { publishWithConfirmation } = mountHarness(DigitalProductDocumentType.Passport);
    mocks.modifyStatus.mockResolvedValue({ data: {}, status: HTTPCode.OK });
    const onPublished = vi.fn();
    let options: ConfirmationOptions | undefined;
    mocks.confirm.mockImplementation((data: ConfirmationOptions) => {
      options = data;
    });

    publishWithConfirmation("p1", onPublished);

    expect(options?.message).toBe("passports.publishConfirm");
    expect(mocks.modifyStatus).not.toHaveBeenCalled();

    await options!.accept!();
    expect(mocks.modifyStatus).toHaveBeenCalledWith("p1", {
      method: DigitalProductDocumentStatusModificationMethodDto.Publish,
    });
    expect(onPublished).toHaveBeenCalled();
  });

  it("should delete passport", async () => {
    const { deleteDPD } = mountHarness(DigitalProductDocumentType.Passport);

    // From template
    mocks.deleteById.mockResolvedValueOnce({
      status: HTTPCode.NO_CONTENT,
    });
    const id = "123";
    const onDelete = vi.fn();
    mocks.confirm.mockImplementation(async (data: ConfirmationOptions) => {
      data.accept!();
    });
    await deleteDPD(id, onDelete);
    expect(mocks.deleteById).toHaveBeenCalledWith(id);
    expect(onDelete).toHaveBeenCalled();
  });

  it("should report a failed deletion", async () => {
    const { deleteDPD } = mountHarness(DigitalProductDocumentType.Passport);
    mocks.deleteById.mockRejectedValueOnce(new Error("offline"));
    let accepted: unknown;
    mocks.confirm.mockImplementation((data: ConfirmationOptions) => {
      accepted = data.accept!();
    });
    const onDeleted = vi.fn();
    const onFailed = vi.fn();

    await deleteDPD("123", onDeleted, onFailed);
    await accepted;

    expect(onFailed).toHaveBeenCalledOnce();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
