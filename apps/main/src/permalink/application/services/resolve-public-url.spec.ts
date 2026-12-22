import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Permalink } from "../../domain/permalink";
import { resolveFallbackBaseUrl } from "./base-url-resolver.service";
import { resolvePublicUrl } from "./permalink.application.service";

const ENV_FALLBACK = "https://instance.example.com";

function makePermalink(opts: { slug?: string | null; baseUrl?: string | null } = {}) {
  return Permalink.create({
    passportId: randomUUID(),
    presentationConfigurationId: randomUUID(),
    slug: opts.slug ?? null,
    baseUrl: opts.baseUrl ?? null,
  });
}

describe("resolvePublicUrl", () => {
  it("uses permalink.baseUrl when set (highest precedence)", () => {
    const permalink = makePermalink({
      slug: "acme-widget",
      baseUrl: "https://override.example.com",
    });
    const linkBases = { customDomainUrl: null, brandingUrl: "https://branding.example.com" };

    const result = resolvePublicUrl(permalink, linkBases, ENV_FALLBACK);

    expect(result).toEqual("https://override.example.com/acme-widget");
  });

  it("uses permalink.baseUrl even when the organization has a custom domain", () => {
    const permalink = makePermalink({
      slug: "acme-widget",
      baseUrl: "https://override.example.com",
    });
    const linkBases = { customDomainUrl: "https://passports.acme.com", brandingUrl: null };

    expect(resolvePublicUrl(permalink, linkBases, ENV_FALLBACK)).toEqual(
      "https://override.example.com/acme-widget",
    );
  });

  it("uses the custom domain before branding.permalinkBaseUrl, with the slug right after it", () => {
    const permalink = makePermalink({ slug: "acme-widget" });
    const linkBases = {
      customDomainUrl: "https://passports.acme.com",
      brandingUrl: "https://branding.example.com",
    };

    expect(resolvePublicUrl(permalink, linkBases, ENV_FALLBACK)).toEqual(
      "https://passports.acme.com/acme-widget",
    );
  });

  it("falls back to branding.permalinkBaseUrl when permalink.baseUrl is null", () => {
    const permalink = makePermalink({ slug: "acme-widget" });
    const linkBases = { customDomainUrl: null, brandingUrl: "https://branding.example.com" };

    const result = resolvePublicUrl(permalink, linkBases, ENV_FALLBACK);

    expect(result).toEqual("https://branding.example.com/acme-widget");
  });

  it("falls back to OPEN_DPP_URL when neither permalink nor branding has a base URL", () => {
    const permalink = makePermalink({ slug: "acme-widget" });
    const linkBases = { customDomainUrl: null, brandingUrl: null };

    const result = resolvePublicUrl(permalink, linkBases, ENV_FALLBACK);

    expect(result).toEqual(`${ENV_FALLBACK}/acme-widget`);
  });

  it("canonicalises OPEN_DPP_URL (drops trailing slash)", () => {
    const permalink = makePermalink({ slug: "acme-widget" });
    const linkBases = { customDomainUrl: null, brandingUrl: null };

    const result = resolvePublicUrl(permalink, linkBases, "https://instance.example.com/");

    expect(result).toEqual("https://instance.example.com/acme-widget");
  });

  it("preserves a path on OPEN_DPP_URL (no /p/ injection)", () => {
    const permalink = makePermalink({ slug: "acme-widget" });
    const linkBases = { customDomainUrl: null, brandingUrl: null };

    const result = resolvePublicUrl(permalink, linkBases, "https://instance.example.com/p");

    expect(result).toEqual("https://instance.example.com/p/acme-widget");
  });

  it("preserves a path on OPEN_DPP_URL even with a trailing slash", () => {
    const permalink = makePermalink({ slug: "acme-widget" });
    const linkBases = { customDomainUrl: null, brandingUrl: null };

    const result = resolvePublicUrl(permalink, linkBases, "https://instance.example.com/p/");

    expect(result).toEqual("https://instance.example.com/p/acme-widget");
  });

  it("preserves a path on branding.permalinkBaseUrl", () => {
    const permalink = makePermalink({ slug: "acme-widget" });
    const linkBases = { customDomainUrl: null, brandingUrl: "https://branding.example.com/dpp" };

    const result = resolvePublicUrl(permalink, linkBases, ENV_FALLBACK);

    expect(result).toEqual("https://branding.example.com/dpp/acme-widget");
  });

  it("uses the UUID when no slug is set", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const permalink = Permalink.create({
      id,
      passportId: randomUUID(),
      presentationConfigurationId: randomUUID(),
    });
    const linkBases = { customDomainUrl: null, brandingUrl: null };

    const result = resolvePublicUrl(permalink, linkBases, ENV_FALLBACK);

    expect(result).toEqual(`${ENV_FALLBACK}/${id}`);
  });

  it("handles link bases that could not be loaded", () => {
    const permalink = makePermalink({ slug: "acme-widget" });

    const result = resolvePublicUrl(permalink, null, ENV_FALLBACK);

    expect(result).toEqual(`${ENV_FALLBACK}/acme-widget`);
  });
});

describe("resolveFallbackBaseUrl", () => {
  it("returns the custom domain first, attributing source to 'custom-domain'", () => {
    const linkBases = {
      customDomainUrl: "https://passports.acme.com",
      brandingUrl: "https://branding.example.com",
    };

    expect(resolveFallbackBaseUrl(linkBases, ENV_FALLBACK)).toEqual({
      url: "https://passports.acme.com",
      source: "custom-domain",
    });
  });

  it("returns branding.permalinkBaseUrl when set, attributing source to 'branding'", () => {
    const linkBases = { customDomainUrl: null, brandingUrl: "https://branding.example.com" };

    const result = resolveFallbackBaseUrl(linkBases, ENV_FALLBACK);

    expect(result).toEqual({ url: "https://branding.example.com", source: "branding" });
  });

  it("falls back to the env URL when branding has no permalinkBaseUrl", () => {
    const linkBases = { customDomainUrl: null, brandingUrl: null };

    const result = resolveFallbackBaseUrl(linkBases, ENV_FALLBACK);

    expect(result).toEqual({ url: ENV_FALLBACK, source: "instance" });
  });

  it("falls back to the env URL when the link bases could not be loaded", () => {
    const result = resolveFallbackBaseUrl(null, ENV_FALLBACK);

    expect(result).toEqual({ url: ENV_FALLBACK, source: "instance" });
  });

  it("canonicalises the env URL (drops trailing slash)", () => {
    const result = resolveFallbackBaseUrl(null, "https://instance.example.com/");

    expect(result).toEqual({ url: "https://instance.example.com", source: "instance" });
  });

  it("preserves a path on the env URL", () => {
    const result = resolveFallbackBaseUrl(null, "https://instance.example.com/p");

    expect(result).toEqual({ url: "https://instance.example.com/p", source: "instance" });
  });

  it("ignores the per-permalink override (returns the post-override link in the chain)", () => {
    const linkBases = { customDomainUrl: null, brandingUrl: "https://branding.example.com" };

    const result = resolveFallbackBaseUrl(linkBases, ENV_FALLBACK);

    expect(result.url).toEqual("https://branding.example.com");
  });
});
