import type { Connection } from "mongoose";
import type { Mock } from "vitest";
import type { OrganizationSettingsActor } from "../../../identity/organizations/domain/organization-settings-access";
import { randomUUID } from "node:crypto";
import { getConnectionToken, getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { CustomDomainStatus } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { ConflictError, ForbiddenError, NotFoundError, ValueError } from "@open-dpp/exception";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMongoConfig } from "../../../database/config";
import { MemberRole } from "../../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../../identity/users/domain/user-role.enum";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { InstanceSettings } from "../../../instance-settings/domain/instance-settings";
import { CustomDomainsModule } from "../../custom-domains.module";
import { CustomDomainProbe } from "../../infrastructure/custom-domain-probe";
import {
  CUSTOM_DOMAIN_COLLECTION,
  CustomDomainDoc,
} from "../../infrastructure/custom-domain.schema";
import { CustomDomainService } from "./custom-domain.service";

const owner = { memberRole: MemberRole.OWNER, userRole: UserRole.USER };
const member = { memberRole: MemberRole.MEMBER, userRole: UserRole.USER };

describe("CustomDomainService", () => {
  let module: TestingModule;
  let service: CustomDomainService;
  let connection: Connection;
  let envService: EnvService;
  let targetHostname: string;
  const probe: { checkDns: Mock; checkHttps: Mock } = { checkDns: vi.fn(), checkHttps: vi.fn() };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => generateMongoConfig(configService),
          inject: [EnvService],
        }),
        CustomDomainsModule,
      ],
    })
      .overrideProvider(CustomDomainProbe)
      .useValue(probe)
      .compile();
    service = module.get(CustomDomainService);
    connection = module.get(getConnectionToken());
    envService = module.get(EnvService);
    targetHostname = service.getTargetHostname();
    // The unique indexes decide who gets a hostname
    await module.get(getModelToken(CustomDomainDoc.name)).init();
  });

  beforeEach(async () => {
    await connection.collection(CUSTOM_DOMAIN_COLLECTION).deleteMany({});
    probe.checkDns.mockReset().mockResolvedValue({ passed: true, records: [targetHostname] });
    probe.checkHttps.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await module.close();
  });

  function givenEnv(name: Parameters<EnvService["get"]>[0], value: unknown) {
    const get = envService.get.bind(envService);
    vi.spyOn(envService, "get").mockImplementation((key) =>
      key === name ? (value as never) : get(key),
    );
  }

  function givenFeatureDisabled() {
    givenEnv("OPEN_DPP_CUSTOM_DOMAINS_ENABLED", false);
  }

  function givenInstanceBaseUrl(value: string) {
    vi.spyOn(module.get(InstanceSettingsService), "getSettings").mockResolvedValue(
      InstanceSettings.create({ permalinkBaseUrl: { value } }),
    );
  }

  function reserve(
    organizationId: string,
    hostname: string,
    {
      replaces = null,
      actor = owner,
    }: { replaces?: string | null; actor?: OrganizationSettingsActor } = {},
  ) {
    return service.reserve(organizationId, { hostname, replaces }, actor);
  }

  describe("reserve", () => {
    it("reserves the hostname for the organization", async () => {
      const organizationId = randomUUID();
      const domain = await reserve(organizationId, "Passports.Acme.com");

      expect(domain.hostname).toBe("passports.acme.com");
      expect(domain.status).toBe(CustomDomainStatus.PENDING_DNS);
      await expect(service.findByOrganizationId(organizationId)).resolves.toEqual(domain);
      await expect(service.findByHostname("PASSPORTS.acme.com")).resolves.toEqual(domain);
    });

    it("refuses a member who is no owner", async () => {
      await expect(reserve("org-1", "passports.acme.com", { actor: member })).rejects.toThrow(
        ForbiddenError,
      );
    });

    it("refuses the hostnames the instance itself is reached on", async () => {
      givenInstanceBaseUrl("https://id.instance.example/p");

      await expect(service.getInstanceHostnames()).resolves.toEqual([
        targetHostname,
        "id.instance.example",
      ]);
      await expect(reserve("org-1", "id.instance.example")).rejects.toThrow(ValueError);
    });

    it("knows the instance's hostnames also when they are configured with a trailing dot", async () => {
      givenEnv("OPEN_DPP_URL", "https://dpp.instance.example.");
      givenInstanceBaseUrl("https://id.instance.example./p");

      for (const hostname of ["dpp.instance.example", "id.instance.example"]) {
        await expect(reserve("org-1", hostname)).rejects.toThrow(ValueError);
      }
    });

    it("refuses a hostname another organization has", async () => {
      await reserve("org-1", "passports.acme.com");
      await expect(reserve("org-2", "passports.acme.com")).rejects.toThrow(ConflictError);
    });

    it("gives a hostname to only one of two organizations that enter it at the same time", async () => {
      const results = await Promise.allSettled([
        reserve("org-1", "passports.acme.com"),
        reserve("org-2", "passports.acme.com"),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
      const refused = results.find((result) => result.status === "rejected");
      expect(refused?.reason).toBeInstanceOf(ConflictError);
    });

    it("keeps the domain and its state when the same hostname is entered again", async () => {
      await reserve("org-1", "passports.acme.com");
      const { domain } = await service.check("org-1");

      await expect(reserve("org-1", "passports.acme.com")).resolves.toEqual(domain);
    });

    it("releases the old domain when another hostname is entered", async () => {
      await reserve("org-1", "old.acme.com");
      await service.check("org-1");
      const next = await reserve("org-1", "new.acme.com", { replaces: "old.acme.com" });

      expect(next.isActive()).toBe(false);
      await expect(service.findByOrganizationId("org-1")).resolves.toEqual(next);
      expect((await service.findByHostname("old.acme.com"))?.isReleased()).toBe(true);
    });

    it.each([null, "older.acme.com"])(
      "does not replace a domain the caller does not know of, but %j",
      async (replaces) => {
        const current = await reserve("org-1", "old.acme.com");

        await expect(reserve("org-1", "new.acme.com", { replaces })).rejects.toThrow(ConflictError);
        await expect(service.findByOrganizationId("org-1")).resolves.toEqual(current);
      },
    );

    it("does not reserve another hostname when the domain to replace was removed", async () => {
      await expect(reserve("org-1", "new.acme.com", { replaces: "old.acme.com" })).rejects.toThrow(
        ConflictError,
      );
    });

    it("keeps the old domain when the new hostname is taken", async () => {
      const current = await reserve("org-1", "old.acme.com");
      await reserve("org-2", "taken.acme.com");

      await expect(
        reserve("org-1", "taken.acme.com", { replaces: "old.acme.com" }),
      ).rejects.toThrow(ConflictError);
      await expect(service.findByOrganizationId("org-1")).resolves.toEqual(current);
    });

    it("lets another organization enter a released hostname, starting from the beginning", async () => {
      await reserve("org-1", "passports.acme.com");
      await service.check("org-1");
      await service.release("org-1", "passports.acme.com", owner);

      const domain = await reserve("org-2", "passports.acme.com");
      expect(domain.organizationId).toBe("org-2");
      expect(domain.status).toBe(CustomDomainStatus.PENDING_DNS);
    });

    it("is refused while the instance offers no custom domains", async () => {
      givenFeatureDisabled();
      await expect(reserve("org-1", "passports.acme.com")).rejects.toThrow(ForbiddenError);
    });
  });

  describe("release", () => {
    it("remembers the hostname as released", async () => {
      await reserve("org-1", "passports.acme.com");
      await service.release("org-1", "passports.acme.com", owner);

      await expect(service.findByOrganizationId("org-1")).resolves.toBeNull();
      expect((await service.findByHostname("passports.acme.com"))?.isReleased()).toBe(true);
    });

    it("does not remove a domain that took the place of the one the caller knows of", async () => {
      await reserve("org-1", "passports.acme.com");
      const next = await reserve("org-1", "new.acme.com", { replaces: "passports.acme.com" });

      await expect(service.release("org-1", "passports.acme.com", owner)).rejects.toThrow(
        ConflictError,
      );
      await expect(service.findByOrganizationId("org-1")).resolves.toEqual(next);
    });

    it("refuses a member who is no owner, and a missing domain", async () => {
      await expect(service.release("org-1", "passports.acme.com", member)).rejects.toThrow(
        ForbiddenError,
      );
      await expect(service.release("org-1", "passports.acme.com", owner)).rejects.toThrow(
        NotFoundError,
      );
    });

    it("works while the instance offers no custom domains", async () => {
      await reserve("org-1", "passports.acme.com");
      givenFeatureDisabled();
      await service.release("org-1", "passports.acme.com", owner);
      await expect(service.findByOrganizationId("org-1")).resolves.toBeNull();
    });

    it("takes a hostname from whichever organization has it", async () => {
      await reserve("org-1", "passports.acme.com");
      await service.releaseByHostname("Passports.acme.com");

      await expect(service.findByOrganizationId("org-1")).resolves.toBeNull();
      await expect(service.releaseByHostname("passports.acme.com")).rejects.toThrow(NotFoundError);
      await expect(service.releaseByHostname("unknown.acme.com")).rejects.toThrow(NotFoundError);
    });
  });

  describe("check", () => {
    it("activates the domain once DNS and HTTPS work", async () => {
      const reserved = await reserve("org-1", "passports.acme.com");
      const { domain, checks } = await service.check("org-1");

      expect(probe.checkDns).toHaveBeenCalledWith("passports.acme.com", targetHostname);
      expect(probe.checkHttps).toHaveBeenCalledWith(
        "passports.acme.com",
        targetHostname,
        reserved.id,
      );
      expect(checks).toEqual({
        dnsPassed: true,
        dnsRecords: [targetHostname],
        httpsPassed: true,
      });
      expect(domain.status).toBe(CustomDomainStatus.ACTIVE);
      await expect(service.getActiveUrl("org-1")).resolves.toBe("https://passports.acme.com");
    });

    it("does not try HTTPS while the DNS entry is wrong", async () => {
      probe.checkDns.mockResolvedValue({ passed: false, records: ["shop.example.net"] });
      await reserve("org-1", "passports.acme.com");
      const { domain, checks } = await service.check("org-1");

      expect(probe.checkHttps).not.toHaveBeenCalled();
      expect(checks).toEqual({
        dnsPassed: false,
        dnsRecords: ["shop.example.net"],
        httpsPassed: false,
      });
      expect(domain.status).toBe(CustomDomainStatus.PENDING_DNS);
      await expect(service.mayHaveCertificate("passports.acme.com")).resolves.toBe(false);
    });

    it("allows the certificate before it tries HTTPS, which may be what requests it", async () => {
      let allowed: boolean | undefined;
      probe.checkHttps.mockImplementation(async () => {
        allowed = await service.mayHaveCertificate("passports.acme.com");
        return false;
      });
      await reserve("org-1", "passports.acme.com");
      const { domain } = await service.check("org-1");

      expect(allowed).toBe(true);
      expect(domain.status).toBe(CustomDomainStatus.PENDING_HTTPS);
      await expect(service.getActiveUrl("org-1")).resolves.toBeNull();
    });

    it("keeps an active domain active and reports the problem", async () => {
      await reserve("org-1", "passports.acme.com");
      await service.check("org-1");
      probe.checkDns.mockResolvedValue({ passed: false, records: [] });
      const { domain, checks } = await service.check("org-1");

      expect(domain.isActive()).toBe(true);
      expect(checks.dnsPassed).toBe(false);
      await expect(service.getActiveUrl("org-1")).resolves.toBe("https://passports.acme.com");
    });

    it("does not bring back a domain that is removed while the check runs", async () => {
      await reserve("org-1", "passports.acme.com");
      probe.checkHttps.mockImplementation(async () => {
        await service.release("org-1", "passports.acme.com", owner);
        return true;
      });

      await expect(service.check("org-1")).rejects.toThrow(ConflictError);
      expect((await service.findByHostname("passports.acme.com"))?.isReleased()).toBe(true);
    });

    it("needs a domain and the feature", async () => {
      await expect(service.check("org-1")).rejects.toThrow(NotFoundError);
      givenFeatureDisabled();
      await expect(service.check("org-1")).rejects.toThrow(ForbiddenError);
    });
  });

  describe("findByRequestHostname", () => {
    it("finds the domain in every state, so that none of them shows the application", async () => {
      const pending = await reserve("org-1", "passports.acme.com");
      await expect(service.findByRequestHostname("Passports.acme.com")).resolves.toEqual(pending);

      await service.release("org-1", "passports.acme.com", owner);
      const released = await service.findByRequestHostname("passports.acme.com");
      expect(released?.isReleased()).toBe(true);
    });

    it("finds none for the instance and for other names it is reached on", async () => {
      for (const hostname of [targetHostname, "open-dpp", "10.0.0.7", "", undefined]) {
        await expect(service.findByRequestHostname(hostname)).resolves.toBeNull();
      }
    });

    it("finds none for a hostname that became the instance's own afterwards", async () => {
      await reserve("org-1", "id.acme.com");
      givenInstanceBaseUrl("https://id.acme.com/p");
      await expect(service.findByRequestHostname("id.acme.com")).resolves.toBeNull();
    });
  });

  describe("getActiveUrl", () => {
    it("is none for a hostname that became the instance's own afterwards", async () => {
      await reserve("org-1", "id.acme.com");
      await service.check("org-1");
      await expect(service.getActiveUrl("org-1")).resolves.toBe("https://id.acme.com");

      givenInstanceBaseUrl("https://id.acme.com/p");
      await expect(service.getActiveUrl("org-1")).resolves.toBeNull();
    });
  });

  describe("certificates", () => {
    beforeEach(async () => {
      await reserve("org-1", "b.acme.com");
      await service.check("org-1");
      await reserve("org-2", "a.acme.com");
      probe.checkHttps.mockResolvedValue(false);
      await service.check("org-2");
      await reserve("org-3", "c.acme.com");
      await reserve("org-4", "d.acme.com");
      await service.check("org-4");
      await service.release("org-4", "d.acme.com", owner);
    });

    it("lists the domains whose DNS entry is correct", async () => {
      const domains = await service.listWithCertificate();
      expect(domains.map((domain) => domain.hostname)).toEqual(["a.acme.com", "b.acme.com"]);
    });

    it.each([
      ["a.acme.com", true],
      ["B.acme.com", true],
      ["c.acme.com", false],
      ["d.acme.com", false],
      ["unknown.acme.com", false],
      ["", false],
    ])("answers for %j: %s", async (hostname, allowed) => {
      await expect(service.mayHaveCertificate(hostname)).resolves.toBe(allowed);
    });

    it("allows none while the instance offers no custom domains", async () => {
      givenFeatureDisabled();
      await expect(service.listWithCertificate()).resolves.toEqual([]);
      await expect(service.mayHaveCertificate("b.acme.com")).resolves.toBe(false);
      await expect(service.getActiveUrl("org-1")).resolves.toBeNull();
    });
  });
});
