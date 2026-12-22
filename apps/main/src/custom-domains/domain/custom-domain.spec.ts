import { CustomDomainStatus } from "@open-dpp/dto";
import { ConflictError, NotFoundError, ValueError } from "@open-dpp/exception";
import { describe, expect, it } from "vitest";
import { CustomDomain } from "./custom-domain";

const created = new Date("2026-12-01T10:00:00.000Z");
const later = new Date("2026-12-01T11:00:00.000Z");
const evenLater = new Date("2026-12-01T12:00:00.000Z");

function createDomain(hostname = "passports.acme.com", instanceHostnames = ["dpp.example.org"]) {
  return CustomDomain.create({
    organizationId: "org-1",
    hostname,
    instanceHostnames,
    now: created,
  });
}

describe("CustomDomain", () => {
  it("is created with the canonical hostname and waits for its DNS entry", () => {
    const domain = createDomain("Passports.ACME.com.");

    expect(domain.toPlain()).toEqual({
      id: expect.any(String),
      organizationId: "org-1",
      hostname: "passports.acme.com",
      dnsVerifiedAt: null,
      activatedAt: null,
      releasedAt: null,
      createdAt: created,
      updatedAt: created,
    });
    expect(domain.url).toBe("https://passports.acme.com");
    expect(domain.status).toBe(CustomDomainStatus.PENDING_DNS);
    expect(domain.isActive()).toBe(false);
    expect(domain.mayHaveCertificate()).toBe(false);
  });

  it.each(["acme.com", "https://passports.acme.com", "192.168.0.1", ""])(
    "refuses %j, which is no subdomain",
    (hostname) => {
      expect(() => createDomain(hostname)).toThrow(ValueError);
    },
  );

  it.each(["dpp.example.org", "DPP.example.org", "foo.dpp.example.org", "id.example.net"])(
    "refuses %s, which belongs to the instance",
    (hostname) => {
      expect(() => createDomain(hostname, ["dpp.example.org", "id.example.net"])).toThrow(
        "belongs to this instance",
      );
    },
  );

  it.each(["passports.example.org", "my-dpp.example.org"])(
    "accepts %s, a neighbour of the instance's host",
    (hostname) => {
      expect(createDomain(hostname).hostname).toBe(hostname);
    },
  );

  it("survives a round trip through its plain form", () => {
    const domain = createDomain().withDnsCheck(true, later).withHttpsVerified(evenLater);
    expect(CustomDomain.fromPlain(domain.toPlain())).toEqual(domain);
  });

  it("may have a certificate as soon as its DNS entry is correct", () => {
    const domain = createDomain().withDnsCheck(true, later);

    expect(domain.status).toBe(CustomDomainStatus.PENDING_HTTPS);
    expect(domain.dnsVerifiedAt).toEqual(later);
    expect(domain.updatedAt).toEqual(later);
    expect(domain.mayHaveCertificate()).toBe(true);
    expect(domain.isActive()).toBe(false);
  });

  it("keeps the time of the first successful DNS check", () => {
    const domain = createDomain().withDnsCheck(true, later).withDnsCheck(true, evenLater);
    expect(domain.dnsVerifiedAt).toEqual(later);
  });

  it("goes back to waiting when the DNS entry is wrong again before activation", () => {
    const domain = createDomain().withDnsCheck(true, later).withDnsCheck(false, evenLater);

    expect(domain.status).toBe(CustomDomainStatus.PENDING_DNS);
    expect(domain.mayHaveCertificate()).toBe(false);
  });

  it("becomes active once HTTPS works", () => {
    const domain = createDomain().withDnsCheck(true, later).withHttpsVerified(evenLater);

    expect(domain.status).toBe(CustomDomainStatus.ACTIVE);
    expect(domain.activatedAt).toEqual(evenLater);
    expect(domain.isActive()).toBe(true);
  });

  it("does not become active without a verified DNS entry", () => {
    expect(() => createDomain().withHttpsVerified()).toThrow(ConflictError);
  });

  it("stays active when its DNS entry breaks", () => {
    const active = createDomain().withDnsCheck(true, later).withHttpsVerified(later);
    const checked = active.withDnsCheck(false, evenLater);

    expect(checked.isActive()).toBe(true);
    expect(checked.mayHaveCertificate()).toBe(true);
  });

  it("serves the passports of its own organization, and only while it is active", () => {
    const pending = createDomain().withDnsCheck(true, later);
    const active = pending.withHttpsVerified(later);

    expect(() => active.assertServes("org-1")).not.toThrow();
    expect(() => active.assertServes("org-2")).toThrow(NotFoundError);
    expect(() => pending.assertServes("org-1")).toThrow(NotFoundError);
    expect(() => active.release().assertServes("org-1")).toThrow(NotFoundError);
  });

  it("gives up everything when it is released", () => {
    const released = createDomain()
      .withDnsCheck(true, later)
      .withHttpsVerified(later)
      .release(evenLater);

    expect(released.isReleased()).toBe(true);
    expect(released.releasedAt).toEqual(evenLater);
    expect(released.isActive()).toBe(false);
    expect(released.mayHaveCertificate()).toBe(false);
  });

  it("never comes back once it is released", () => {
    const released = createDomain().withDnsCheck(true, later).release(later);

    expect(() => released.withDnsCheck(true)).toThrow(ConflictError);
    expect(() => released.withHttpsVerified()).toThrow(ConflictError);
    expect(() => released.release()).toThrow(ConflictError);
  });
});
