import { describe, expect, it, vi, type Mock } from "vitest";
import { ForbiddenError, NotFoundInDatabaseException } from "@open-dpp/exception";
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { Branding } from "../domain/branding";
import { BrandingController } from "./branding.controller";

function makeRes() {
  const res: Record<string, unknown> = { headersSent: false };
  res.setHeader = vi.fn();
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  res.destroy = vi.fn();
  return res as never;
}

function make(opts: { media?: unknown; isOwnLogo?: boolean } = {}) {
  const brandingRepository = {
    isOrganizationLogo: vi.fn<any>(async () => opts.isOwnLogo ?? false),
  };
  const mediaService = {
    findOneOrFail: vi.fn<any>(
      async () =>
        opts.media ?? { id: "m-1", ownedByOrganizationId: "org-1", mimeType: "image/png" },
    ),
    getFilestreamOfMedia: vi.fn<any>(async () => ({ pipe: vi.fn(), on: vi.fn() })),
  };
  const controller = new BrandingController(brandingRepository as never, mediaService as never);
  return { controller, brandingRepository, mediaService };
}

describe("BrandingController.setOrganizationBranding", () => {
  function makeWithSave() {
    const save = vi.fn(async (branding: Branding) => branding);
    return { save, controller: new BrandingController({ save } as never, {} as never) };
  }

  it.each([
    ["an owner", MemberRole.OWNER, UserRole.USER],
    ["an instance admin", MemberRole.MEMBER, UserRole.ADMIN],
  ])("saves the branding for %s", async (_, memberRole, userRole) => {
    const { save, controller } = makeWithSave();
    const branding = { primaryColor: "#123456" };

    await expect(
      controller.setOrganizationBranding("org-1", branding, memberRole, userRole),
    ).resolves.toMatchObject(branding);
    expect(save).toHaveBeenCalledOnce();
  });

  it("refuses a member who is no owner", async () => {
    const { save, controller } = makeWithSave();

    await expect(
      controller.setOrganizationBranding(
        "org-1",
        { permalinkBaseUrl: "https://phishing.example" },
        MemberRole.MEMBER,
        UserRole.USER,
      ),
    ).rejects.toThrow(ForbiddenError);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("BrandingController.getOrganizationLogo (public, ownership-gated)", () => {
  it("streams the media when it is its owning org's branding logo", async () => {
    const { controller, brandingRepository, mediaService } = make({
      media: { id: "m-1", ownedByOrganizationId: "org-1", mimeType: "image/png" },
      isOwnLogo: true,
    });
    const res = makeRes();

    await controller.getOrganizationLogo("m-1", res);

    // gate checks ownership: mediaId + the media's OWN org
    expect(brandingRepository.isOrganizationLogo).toHaveBeenCalledWith("m-1", "org-1");
    expect(mediaService.getFilestreamOfMedia).toHaveBeenCalled();
    expect((res as unknown as { status: Mock }).status).not.toHaveBeenCalledWith(404);
  });

  it("404s when the media is not its owning org's logo (blocks cross-org / arbitrary by-id access)", async () => {
    const { controller, mediaService } = make({
      media: { id: "m-1", ownedByOrganizationId: "org-1", mimeType: "image/png" },
      isOwnLogo: false,
    });
    const res = makeRes();

    await controller.getOrganizationLogo("m-1", res);

    expect((res as unknown as { status: Mock }).status).toHaveBeenCalledWith(404);
    expect(mediaService.getFilestreamOfMedia).not.toHaveBeenCalled();
  });

  it("404s when the designated logo media is not an image (no passport-file exposure)", async () => {
    const { controller, mediaService } = make({
      media: { id: "m-1", ownedByOrganizationId: "org-1", mimeType: "application/pdf" },
      isOwnLogo: true,
    });
    const res = makeRes();

    await controller.getOrganizationLogo("m-1", res);

    expect((res as unknown as { status: Mock }).status).toHaveBeenCalledWith(404);
    expect(mediaService.getFilestreamOfMedia).not.toHaveBeenCalled();
  });

  it("404s when the media does not exist", async () => {
    const { controller, mediaService } = make();
    mediaService.findOneOrFail.mockRejectedValue(new NotFoundInDatabaseException("Media"));
    const res = makeRes();

    await controller.getOrganizationLogo("missing", res);

    expect((res as unknown as { status: Mock }).status).toHaveBeenCalledWith(404);
  });

  it("rethrows database failures from the media lookup instead of masking them as 404", async () => {
    const { controller, mediaService } = make();
    mediaService.findOneOrFail.mockRejectedValue(new Error("MongoNetworkError: connection lost"));
    const res = makeRes();

    await expect(controller.getOrganizationLogo("m-1", res)).rejects.toThrow("connection lost");

    expect((res as unknown as { status: Mock }).status).not.toHaveBeenCalled();
  });

  it("rethrows database failures from the logo ownership check instead of masking them as 404", async () => {
    const { controller, brandingRepository } = make();
    brandingRepository.isOrganizationLogo.mockRejectedValue(new Error("MongoServerError: timeout"));
    const res = makeRes();

    await expect(controller.getOrganizationLogo("m-1", res)).rejects.toThrow("timeout");

    expect((res as unknown as { status: Mock }).status).not.toHaveBeenCalled();
  });

  it("rethrows object-store failures when fetching the logo stream instead of masking them as 404", async () => {
    const { controller, mediaService } = make({ isOwnLogo: true });
    mediaService.getFilestreamOfMedia.mockRejectedValue(new Error("Bucket does not exist"));
    const res = makeRes();

    await expect(controller.getOrganizationLogo("m-1", res)).rejects.toThrow(
      "Bucket does not exist",
    );

    expect((res as unknown as { status: Mock }).status).not.toHaveBeenCalled();
  });
});
