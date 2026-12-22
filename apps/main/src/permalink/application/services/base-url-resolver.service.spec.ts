import { beforeEach, describe, expect, it, vi } from "vitest";
import { EnvService } from "@open-dpp/env";
import { Branding } from "../../../branding/domain/branding";
import { BrandingRepository } from "../../../branding/infrastructure/branding.repository";
import { CustomDomainService } from "../../../custom-domains/application/services/custom-domain.service";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { computePermalinkBaseUrlFallback } from "../../../lib/permalink-fallback";
import { BaseUrlResolver } from "./base-url-resolver.service";

const INSTANCE_ROOT = "https://instance.example.com";
const BRANDING_BASE = "https://brand.example.com";
const ORG_ID = "org-1";

const CUSTOM_DOMAIN_URL = "https://passports.acme.com";

const brandingWithBase = (permalinkBaseUrl: string | null): Branding =>
  Branding.create({ organizationId: ORG_ID, permalinkBaseUrl });

describe("BaseUrlResolver", () => {
  const findOneByOrganizationIdOrNull = vi.fn();
  const findOneByOrganizationId = vi.fn();
  const getSettings = vi.fn();
  const getActiveUrl = vi.fn();
  const get = vi.fn();

  const setInstanceSetting = (value: string | null) =>
    getSettings.mockResolvedValue({ permalinkBaseUrl: { value } } as never);

  const makeResolver = () =>
    new BaseUrlResolver(
      { findOneByOrganizationIdOrNull, findOneByOrganizationId } as unknown as BrandingRepository,
      { get } as unknown as EnvService,
      { getSettings } as unknown as InstanceSettingsService,
      { getActiveUrl } as unknown as CustomDomainService,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    get.mockReturnValue(INSTANCE_ROOT);
    setInstanceSetting(null);
    findOneByOrganizationIdOrNull.mockResolvedValue(null as never);
    getActiveUrl.mockResolvedValue(null);
  });

  describe("loading the link bases", () => {
    beforeEach(() => {
      findOneByOrganizationId.mockResolvedValue(brandingWithBase(BRANDING_BASE));
      findOneByOrganizationIdOrNull.mockResolvedValue(brandingWithBase(BRANDING_BASE));
    });

    it("returns the custom domain and the branding's base", async () => {
      getActiveUrl.mockResolvedValue(CUSTOM_DOMAIN_URL);
      const expected = { customDomainUrl: CUSTOM_DOMAIN_URL, brandingUrl: BRANDING_BASE };

      await expect(makeResolver().loadLinkBases(ORG_ID)).resolves.toEqual(expected);
      await expect(makeResolver().loadLinkBasesOrNull(ORG_ID)).resolves.toEqual(expected);
      expect(getActiveUrl).toHaveBeenCalledWith(ORG_ID);
    });

    it("does not pass off a failed load as an organization without a custom domain", async () => {
      getActiveUrl.mockRejectedValue(new Error("db unavailable"));

      await expect(makeResolver().loadLinkBases(ORG_ID)).rejects.toThrow("db unavailable");
      await expect(makeResolver().loadLinkBasesOrNull(ORG_ID)).resolves.toBeNull();
    });

    it("returns null when the branding could not be loaded", async () => {
      findOneByOrganizationIdOrNull.mockResolvedValue(null);
      await expect(makeResolver().loadLinkBasesOrNull(ORG_ID)).resolves.toBeNull();
    });
  });

  describe("getInstanceBaseUrl", () => {
    it("returns the permalinkBaseUrl instance setting verbatim when set", async () => {
      setInstanceSetting("https://configured.example.com/p");
      await expect(makeResolver().getInstanceBaseUrl()).resolves.toBe(
        "https://configured.example.com/p",
      );
      expect(get).not.toHaveBeenCalled();
    });

    it("falls back to the canonicalised OPEN_DPP_URL (+/p) when the setting is null", async () => {
      await expect(makeResolver().getInstanceBaseUrl()).resolves.toBe(
        computePermalinkBaseUrlFallback(INSTANCE_ROOT),
      );
      expect(get).toHaveBeenCalledWith("OPEN_DPP_URL");
    });
  });

  describe("resolveFallbackBase", () => {
    it("uses the org branding permalinkBaseUrl (source=branding) when present", async () => {
      findOneByOrganizationIdOrNull.mockResolvedValue(brandingWithBase(BRANDING_BASE) as never);
      await expect(makeResolver().resolveFallbackBase(ORG_ID)).resolves.toEqual({
        url: BRANDING_BASE,
        source: "branding",
      });
      expect(findOneByOrganizationIdOrNull).toHaveBeenCalledWith(ORG_ID);
    });

    it("uses the active custom domain (source=custom-domain) before the branding", async () => {
      findOneByOrganizationIdOrNull.mockResolvedValue(brandingWithBase(BRANDING_BASE));
      getActiveUrl.mockResolvedValue(CUSTOM_DOMAIN_URL);
      await expect(makeResolver().resolveFallbackBase(ORG_ID)).resolves.toEqual({
        url: CUSTOM_DOMAIN_URL,
        source: "custom-domain",
      });
    });

    it("falls back to the instance base (source=instance) when branding is null", async () => {
      await expect(makeResolver().resolveFallbackBase(ORG_ID)).resolves.toEqual({
        url: computePermalinkBaseUrlFallback(INSTANCE_ROOT),
        source: "instance",
      });
    });

    it("skips the branding load and returns the instance base when no organizationId is given", async () => {
      await expect(makeResolver().resolveFallbackBase()).resolves.toEqual({
        url: computePermalinkBaseUrlFallback(INSTANCE_ROOT),
        source: "instance",
      });
      expect(findOneByOrganizationIdOrNull).not.toHaveBeenCalled();
    });
  });

  describe("getResolverBase", () => {
    it("returns the branding override url", async () => {
      findOneByOrganizationIdOrNull.mockResolvedValue(brandingWithBase(BRANDING_BASE) as never);
      await expect(makeResolver().getResolverBase(ORG_ID)).resolves.toBe(BRANDING_BASE);
    });

    it("returns the instance base url when the org has no branding override", async () => {
      await expect(makeResolver().getResolverBase(ORG_ID)).resolves.toBe(
        computePermalinkBaseUrlFallback(INSTANCE_ROOT),
      );
    });
  });
});
