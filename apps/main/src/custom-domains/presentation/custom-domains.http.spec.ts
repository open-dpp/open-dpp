import type { NestExpressApplication } from "@nestjs/platform-express";
import type { Auth } from "better-auth";
import type { Request, Response } from "express";
import type { Connection, Model } from "mongoose";
import type { Mock } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RequestMethod, StandardSchemaValidationPipe, VersioningType } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { getConnectionToken, getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import {
  AllApiVersions,
  CustomDomainStatus,
  GS1_RESOLVER_PATH_PREFIX,
  LatestApiVersionWithPrefixDto,
} from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import {
  ConflictErrorFilter,
  ForbiddenExceptionFilter,
  NotFoundExceptionFilter,
  NotFoundInDatabaseExceptionFilter,
  ValueErrorFilter,
} from "@open-dpp/exception";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import { schemaValidationError } from "../../../test/utils.for.test";
import { Environment } from "../../aas/domain/environment";
import { AnalyticsModule } from "../../analytics/analytics.module";
import { Branding } from "../../branding/domain/branding";
import { BrandingRepository } from "../../branding/infrastructure/branding.repository";
import { generateMongoConfig } from "../../database/config";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../digital-product-document/domain/digital-product-document-status";
import { EmailService } from "../../email/email.service";
import { AuthModule } from "../../identity/auth/auth.module";
import { AUTH } from "../../identity/auth/auth.provider";
import { AuthGuard } from "../../identity/auth/infrastructure/guards/auth.guard";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { OrganizationsModule } from "../../identity/organizations/organizations.module";
import { UsersService } from "../../identity/users/application/services/users.service";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { UsersModule } from "../../identity/users/users.module";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { Passport } from "../../passports/domain/passport";
import { PassportRepository } from "../../passports/infrastructure/passport.repository";
import { PassportsModule } from "../../passports/passports.module";
import { PermalinkApplicationService } from "../../permalink/application/services/permalink.application.service";
import { Permalink } from "../../permalink/domain/permalink";
import { PermalinkRepository } from "../../permalink/infrastructure/permalink.repository";
import { PermalinkModule } from "../../permalink/permalink.module";
import { UniqueProductIdentifier } from "../../unique-product-identifier/domain/unique.product.identifier";
import { UniqueProductIdentifierRepository } from "../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import { UniqueProductIdentifierModule } from "../../unique-product-identifier/unique.product.identifier.module";
import { CustomDomainService } from "../application/services/custom-domain.service";
import { CustomDomainHostingModule } from "../custom-domain-hosting.module";
import { CustomDomainProbe } from "../infrastructure/custom-domain-probe";
import { CUSTOM_DOMAIN_COLLECTION, CustomDomainDoc } from "../infrastructure/custom-domain.schema";
import { CustomDomainGate } from "./custom-domain.gate";

const API = `/api/${LatestApiVersionWithPrefixDto}`;
const START_PAGE = "the start page of the client";
const LIST_TOKEN = "a-token-only-the-proxy-knows";
const owner = { memberRole: MemberRole.OWNER, userRole: UserRole.USER };

describe("custom domains over HTTP", () => {
  let app: NestExpressApplication;
  let module: TestingModule;
  let connection: Connection;
  let service: CustomDomainService;
  let envService: EnvService;
  let clientRoot: string;
  const betterAuthHelper = new BetterAuthHelper();
  const probe: { checkDns: Mock; checkHttps: Mock } = { checkDns: vi.fn(), checkHttps: vi.fn() };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => generateMongoConfig(configService),
          inject: [EnvService],
        }),
        AuthModule,
        OrganizationsModule,
        UsersModule,
        InstanceSettingsModule,
        PassportsModule,
        PermalinkModule,
        UniqueProductIdentifierModule,
        AnalyticsModule,
        CustomDomainHostingModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
    })
      .overrideProvider(EmailService)
      .useValue({ send: vi.fn() })
      .overrideProvider(CustomDomainProbe)
      .useValue(probe)
      .compile();

    betterAuthHelper.init(module.get(UsersService), module.get<Auth>(AUTH));
    connection = module.get(getConnectionToken());
    envService = module.get(EnvService);
    service = module.get(CustomDomainService, { strict: false });

    // Put together like main.ts: the gate, then the client, then the API
    app = module.createNestApplication<NestExpressApplication>();
    app.use(app.get(CustomDomainGate).middleware({ servesDevAssets: false }));
    // The real file server, because it has a way of its own to answer directories
    clientRoot = mkdtempSync(join(tmpdir(), "open-dpp-client-"));
    writeFileSync(join(clientRoot, "index.html"), START_PAGE);
    app.use(express.static(clientRoot));
    app.use((req: Request, res: Response, next: () => void) => {
      if (/^\/(?:api|gs1)\//i.test(req.path)) {
        next();
      } else {
        res.type("text/plain").send(`client ${req.url}`);
      }
    });
    app.setGlobalPrefix("api", {
      exclude: [{ path: `${GS1_RESOLVER_PATH_PREFIX}/01/:gtin`, method: RequestMethod.GET }],
    });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: AllApiVersions });
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    app.useGlobalFilters(
      new NotFoundInDatabaseExceptionFilter(),
      new NotFoundExceptionFilter(),
      new ValueErrorFilter(),
      new ForbiddenExceptionFilter(),
      new ConflictErrorFilter(),
    );
    await app.init();
    await module
      .get<Model<CustomDomainDoc>>(getModelToken(CustomDomainDoc.name), { strict: false })
      .init();
  });

  beforeEach(async () => {
    await connection.collection(CUSTOM_DOMAIN_COLLECTION).deleteMany({});
    probe.checkDns
      .mockReset()
      .mockResolvedValue({ passed: true, records: [service.getTargetHostname()] });
    probe.checkHttps.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
    rmSync(clientRoot, { recursive: true });
  });

  function givenEnv(values: Record<string, unknown>) {
    // On the prototype, because every module that imports EnvModule can have an instance of its own
    const get = EnvService.prototype.get;
    vi.spyOn(EnvService.prototype, "get").mockImplementation(function (this: EnvService, key) {
      return key in values ? (values[key] as never) : get.call(this, key);
    });
  }

  async function createPassport(organizationId: string, options: { published?: boolean } = {}) {
    const passport = Passport.create({
      organizationId,
      environment: Environment.create({}),
      lastStatusChange:
        options.published === false
          ? DigitalProductDocumentStatusChange.create({})
          : DigitalProductDocumentStatusChange.create({
              previousStatus: DigitalProductDocumentStatus.Draft,
              currentStatus: DigitalProductDocumentStatus.Published,
            }),
    });
    await module.get(PassportRepository, { strict: false }).save(passport);
    const slug = `slug-${randomUUID().slice(0, 8)}`;
    const permalink = await module
      .get(PermalinkRepository, { strict: false })
      .save(Permalink.create({ passportId: passport.id, organizationId, slug }));
    return { passport, permalink, slug };
  }

  async function addGs1Identity(passport: Passport, gtin: string) {
    const upi = UniqueProductIdentifier.createGs1({ referenceId: passport.id, gtin });
    await module.get(UniqueProductIdentifierRepository, { strict: false }).save(upi);
    return await module.get(PermalinkApplicationService, { strict: false }).createGs1LinkPermalink({
      passportId: passport.id,
      uniqueProductIdentifierId: upi.uuid,
      organizationId: passport.organizationId,
    });
  }

  function hostnameFor() {
    return `passports-${randomUUID().slice(0, 8)}.acme.com`;
  }

  async function createActiveDomain(organizationId: string) {
    await service.reserve(organizationId, { hostname: hostnameFor(), replaces: null }, owner);
    return (await service.check(organizationId)).domain;
  }

  const http = () => request(app.getHttpServer());

  describe("what a custom domain serves", () => {
    let organizationId: string;
    let host: string;
    let own: Awaited<ReturnType<typeof createPassport>>;
    let foreign: Awaited<ReturnType<typeof createPassport>>;
    let userCookie: string;

    beforeEach(async () => {
      const { org, userCookie: cookie } =
        await betterAuthHelper.createOrganizationAndUserWithCookie();
      organizationId = org.id;
      userCookie = cookie;
      host = (await createActiveDomain(organizationId)).hostname;
      own = await createPassport(organizationId);
      foreign = await createPassport(randomUUID());
    });

    const get = (path: string) => http().get(path).set("Host", host);

    it("serves the client for a passport, its chat and with a port in the Host header", async () => {
      for (const path of [`/${own.slug}`, `/${own.permalink.id}`, `/${own.slug}/chat`]) {
        const response = await get(path);
        expect(response.status).toBe(200);
        expect(response.text).toBe(START_PAGE);
      }
      expect((await get(`/${own.slug}`).set("Host", `${host}:443`)).text).toBe(START_PAGE);
    });

    it.each(["api", "assets", "gs1"])(
      "serves the client for a passport that got the slug %s before it was reserved",
      async (slug) => {
        for (const path of [`/${slug}`, `/${slug}/chat`]) {
          const response = await get(path);
          expect(response.status).toBe(200);
          expect(response.text).toBe(START_PAGE);
        }
        expect((await get(`/p/${slug}`)).headers.location).toBe(`/${slug}`);
        expect((await http().post(`/${slug}`).set("Host", host)).status).toBe(404);
      },
    );

    it("serves the client's files as they are", async () => {
      expect((await get("/assets/index-abc.js")).text).toBe("client /assets/index-abc.js");
    });

    it("tells the client that it is on a custom domain", async () => {
      const response = await get("/config.json");

      expect(response.body).toEqual({
        API_URL: `${new URL(envService.get("OPEN_DPP_URL")).origin}/api`,
        CUSTOM_DOMAIN: host,
      });
      expect(response.headers["cache-control"]).toBe("no-store");
    });

    it.each(["/", "/organizations", "/signin", "/admin/settings", "/API/v2/organizations", "/a.b"])(
      "answers %s with the client, which is not asked for that page",
      async (path) => {
        const response = await get(path);
        // "organizations" and "signin" could be slugs, so only the client can tell that they are none
        expect(response.status).toBe(/^\/[a-z]+$/.test(path) ? 200 : 404);
        if (!path.startsWith("/API")) {
          expect(response.text).toBe(START_PAGE);
        }
      },
    );

    it("leads the path of the instance to the short one", async () => {
      const view = await get(`/p/${own.slug}?lang=de`);
      expect(view.status).toBe(302);
      expect(view.headers.location).toBe(`/${own.slug}?lang=de`);
      expect((await get(`/p/${own.slug}/chat`)).headers.location).toBe(`/${own.slug}/chat`);
    });

    it("never redirects to another site", async () => {
      for (const path of ["/p//evil.example", "/p/evil.example", "/p/%2Fevil.example/chat"]) {
        const response = await get(path);
        expect(response.status).toBe(404);
        expect(response.headers.location).toBeUndefined();
      }
    });

    it("answers the API of the organization's own passports only", async () => {
      for (const id of [own.slug, own.permalink.id]) {
        const response = await get(`${API}/p/${id}`);
        expect(response.status).toBe(200);
        expect(response.body.passport.id).toBe(own.passport.id);
        expect((await get(`${API}/p/${id}/shells`)).status).toBe(200);
      }
      for (const id of [foreign.slug, foreign.permalink.id, "unknown-slug", randomUUID()]) {
        expect((await get(`${API}/p/${id}`)).status).toBe(404);
        expect((await get(`${API}/p/${id}/shells`)).status).toBe(404);
        expect((await get(`${API}/media/permalink/${id}/by-id/m-1/info`)).status).toBe(404);
      }
    });

    it("treats a signed-in member like any other visitor", async () => {
      const draft = await createPassport(organizationId, { published: false });

      const onDomain = await get(`${API}/p/${draft.slug}`).set("Cookie", userCookie);
      expect(onDomain.status).toBe(404);
      const onInstance = await http().get(`${API}/p/${draft.slug}`).set("Cookie", userCookie);
      expect(onInstance.status).toBe(200);
    });

    it.each([
      ["get", "/p"],
      ["get", "/passports"],
      ["get", "/permalinks"],
      ["get", "/branding"],
      ["put", "/branding"],
      ["get", "/custom-domain"],
      ["get", "/custom-domains/check"],
      ["get", "/instance-settings"],
      ["get", "/auth/get-session"],
      ["post", "/auth/sign-in/email"],
      ["get", "/passport-metrics"],
    ] as const)("hides the rest of the API: %s %s", async (method, path) => {
      const response = await http()
        [method](`${API}${path}`)
        .set("Host", host)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, organizationId);
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ statusCode: 404, message: "Not Found" });
    });

    it("does not let the permalink API be written to", async () => {
      for (const method of ["patch", "delete", "post"] as const) {
        const response = await http()
          [method](`${API}/p/${own.slug}`)
          .set("Host", host)
          .set("Cookie", userCookie)
          .set(ORGANIZATION_ID_HEADER, organizationId)
          .send({ slug: "changed" });
        expect(response.status).toBe(404);
      }
    });

    it("answers what every presentation view needs from the instance", async () => {
      expect((await get(`${API}/instance-settings/public`)).status).toBe(200);
      expect((await get(`${API}/branding/instance`)).status).toBe(200);
    });

    it("answers for the logo of its own organization only", async () => {
      const brandingRepository = module.get(BrandingRepository, { strict: false });
      await brandingRepository.save(Branding.create({ organizationId, logo: "own-logo" }));

      const isOrganizationLogo = vi.spyOn(brandingRepository, "isOrganizationLogo");
      const ownLogo = await get(`${API}/branding/logo/own-logo`);
      const foreignLogo = await get(`${API}/branding/logo/foreign-logo`);

      expect(isOrganizationLogo).toHaveBeenCalledWith("own-logo", organizationId);
      // Past the gate the controller answers, which finds no such media in this test
      expect(ownLogo.body).toEqual({ error: "Logo not found" });
      expect(foreignLogo.body).toEqual({ statusCode: 404, message: "Not Found" });
    });

    it("counts page views of its own organization's passports only", async () => {
      const view = (permalink: string) =>
        http()
          .post(`${API}/passport-metrics/page-views`)
          .set("Host", host)
          .send({ permalink, page: `https://${host}/${permalink}` });

      expect((await view(own.permalink.id)).status).toBe(201);
      expect((await view(foreign.permalink.id)).status).toBe(404);
      const invalid = await http()
        .post(`${API}/passport-metrics/page-views`)
        .set("Host", host)
        .send({ permalink: own.permalink.id });
      expect(invalid.status).toBe(400);
      expect(invalid.body).toEqual(schemaValidationError());
    });

    it("resolves GS1 Digital Links of its own organization and stays on the domain", async () => {
      const ownLink = await addGs1Identity(own.passport, "04006381333931");
      await addGs1Identity(foreign.passport, "09506000134352");

      const ownResponse = await get("/gs1/v1/01/04006381333931");
      expect(ownResponse.status).toBe(302);
      expect(ownResponse.headers.location).toBe(`https://${host}/${ownLink.id}`);
      expect((await get("/gs1/v1/01/09506000134352")).status).toBe(404);

      const onInstance = await http().get("/gs1/v1/01/04006381333931");
      expect(new URL(onInstance.headers.location).hostname).not.toBe(host);
    });

    it("uses the domain for the links of the organization", async () => {
      const response = await get(`${API}/p/${own.slug}`);
      expect(response.body.publicUrl).toBe(`https://${host}/${own.slug}`);
    });

    it("keeps an address that was published before", async () => {
      const published = own.permalink.withPublishedUrl("https://old.example/p/printed");
      await module.get(PermalinkRepository, { strict: false }).save(published);

      const response = await get(`${API}/p/${own.slug}`);
      expect(response.status).toBe(200);
      expect(response.body.publicUrl).toBe("https://old.example/p/printed");
    });
  });

  describe("a custom domain that is not active", () => {
    const paths = [
      "/",
      "/config.json",
      "/some-slug",
      `${API}/instance-settings/public`,
      "/assets/a",
    ];

    async function expectNothingServed(host: string) {
      for (const path of paths) {
        const response = await http().get(path).set("Host", host);
        expect(response.status).toBe(404);
        expect(response.text).not.toContain("client");
      }
    }

    it("only answers the probe while it is set up", async () => {
      const domain = await service.reserve(
        randomUUID(),
        { hostname: hostnameFor(), replaces: null },
        owner,
      );

      await expectNothingServed(domain.hostname);
      const probed = await http()
        .get("/.well-known/open-dpp-custom-domain")
        .set("Host", domain.hostname);
      expect(probed.status).toBe(200);
      expect(probed.text).toBe(domain.id);
    });

    it("serves nothing after it was removed, also not the application", async () => {
      const organizationId = randomUUID();
      const { hostname } = await createActiveDomain(organizationId);
      await service.release(organizationId, hostname, owner);

      await expectNothingServed(hostname);
      const probed = await http().get("/.well-known/open-dpp-custom-domain").set("Host", hostname);
      expect(probed.status).toBe(404);
    });

    it("serves nothing while the instance offers no custom domains", async () => {
      const { hostname } = await createActiveDomain(randomUUID());
      givenEnv({ OPEN_DPP_CUSTOM_DOMAINS_ENABLED: false });
      await expectNothingServed(hostname);
    });
  });

  it("leaves requests to the instance and to unknown names alone", async () => {
    for (const host of [service.getTargetHostname(), "open-dpp", "unknown.acme.com"]) {
      expect((await http().get("/organizations").set("Host", host)).text).toBe(
        "client /organizations",
      );
      expect((await http().get("/config.json").set("Host", host)).text).toBe("client /config.json");
    }
  });

  describe("settings of an organization", () => {
    async function createOrganization() {
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
      const send = (method: "get" | "put" | "post" | "delete", path = "") =>
        http()
          [method](`${API}/custom-domain${path}`)
          .set("Cookie", userCookie)
          .set(ORGANIZATION_ID_HEADER, org.id);
      return { organizationId: org.id, send };
    }

    it("sets up a domain step by step and removes it", async () => {
      const { organizationId, send } = await createOrganization();
      const targetHostname = service.getTargetHostname();
      const empty = { enabled: true, targetHostname, customDomain: null, checks: null };
      expect((await send("get")).body).toEqual(empty);

      const hostname = hostnameFor();
      const reserved = await send("put").send({ hostname: hostname.toUpperCase() });
      expect(reserved.status).toBe(200);
      const pending = {
        hostname,
        status: CustomDomainStatus.PENDING_DNS,
        publishedLinkCount: 0,
      };
      expect(reserved.body).toEqual({ ...empty, customDomain: pending });

      const checked = await send("post", "/check");
      expect(checked.status).toBe(200);
      const active = { ...pending, status: CustomDomainStatus.ACTIVE };
      expect(checked.body).toEqual({
        ...empty,
        customDomain: active,
        checks: { dnsPassed: true, dnsRecords: [targetHostname], httpsPassed: true },
      });

      // One link under the domain, one that was published elsewhere and one that is not published
      const permalinkRepository = module.get(PermalinkRepository, { strict: false });
      for (const publishedUrl of [`https://${hostname}/a`, `https://${hostname}.evil.example/a`]) {
        const { permalink } = await createPassport(organizationId);
        await permalinkRepository.save(permalink.withPublishedUrl(publishedUrl));
      }
      await createPassport(organizationId);
      expect((await send("get")).body.customDomain).toEqual({ ...active, publishedLinkCount: 1 });

      expect((await send("delete").query({ hostname })).status).toBe(204);
      expect((await send("get")).body).toEqual(empty);
    });

    it("changes and removes only the domain the request names", async () => {
      const { send } = await createOrganization();
      const [first, second, third] = [hostnameFor(), hostnameFor(), hostnameFor()];
      expect((await send("put").send({ hostname: first })).status).toBe(200);

      expect((await send("put").send({ hostname: second })).status).toBe(409);
      expect((await send("put").send({ hostname: second, replaces: first })).status).toBe(200);

      expect((await send("put").send({ hostname: third, replaces: first })).status).toBe(409);
      expect((await send("delete").query({ hostname: first })).status).toBe(409);
      const unnamed = await send("delete");
      expect(unnamed.status).toBe(400);
      expect(unnamed.body).toEqual(schemaValidationError([expect.stringMatching(/^hostname: /)]));
      expect((await send("get")).body.customDomain.hostname).toBe(second);
    });

    it("answers invalid, taken and missing hostnames", async () => {
      const { send } = await createOrganization();
      const invalid = await send("put").send({ hostname: "https://acme.com/p" });
      expect(invalid.status).toBe(400);
      expect(invalid.body).toEqual(schemaValidationError([expect.stringMatching(/^hostname: /)]));

      const hostname = hostnameFor();
      await service.reserve(randomUUID(), { hostname, replaces: null }, owner);
      expect((await send("put").send({ hostname })).status).toBe(409);
      expect((await send("post", "/check")).status).toBe(404);
      expect((await send("delete").query({ hostname })).status).toBe(404);
    });

    it("needs a member of the organization", async () => {
      const { organizationId } = await createOrganization();
      const stranger = await betterAuthHelper.createOrganizationAndUserWithCookie();

      const response = await http()
        .put(`${API}/custom-domain`)
        .set("Cookie", stranger.userCookie)
        .set(ORGANIZATION_ID_HEADER, organizationId)
        .send({ hostname: hostnameFor() });
      expect(response.status).toBe(403);
      expect((await http().get(`${API}/custom-domain`)).status).toBe(403);
    });
  });

  describe("for whoever runs the instance", () => {
    it("tells whether a hostname may get a certificate", async () => {
      const { hostname } = await createActiveDomain(randomUUID());
      const pending = await service.reserve(
        randomUUID(),
        { hostname: hostnameFor(), replaces: null },
        owner,
      );
      const check = (query: string) => http().get(`${API}/custom-domains/check${query}`);

      expect((await check(`?domain=${hostname}`)).status).toBe(200);
      for (const query of [
        `?domain=${pending.hostname}`,
        "?domain=unknown.acme.com",
        "?domain=",
        "",
        `?domain=${hostname}&domain=${hostname}`,
        "?domain[$ne]=x",
      ]) {
        expect((await check(query)).status).toBe(404);
      }
    });

    it("lists the domains for a caller with the token", async () => {
      givenEnv({ OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN: LIST_TOKEN });
      const { id, hostname } = await createActiveDomain(randomUUID());
      await service.reserve(randomUUID(), { hostname: hostnameFor(), replaces: null }, owner);

      const list = () => http().get(`${API}/custom-domains`);
      const response = await list().set("Authorization", `Bearer ${LIST_TOKEN}`);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ inputs: [{ id, hostname }] });

      expect((await list()).status).toBe(401);
      expect((await list().set("Authorization", "Bearer wrong")).status).toBe(401);
      expect((await list().set("Authorization", LIST_TOKEN)).status).toBe(401);
    });

    it.each([undefined, ""])("has no list while the token is %j", async (token) => {
      givenEnv({ OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN: token });
      const response = await http()
        .get(`${API}/custom-domains`)
        .set("Authorization", `Bearer ${token ?? ""}`);
      expect(response.status).toBe(404);
    });

    it("lets only an instance admin release a domain", async () => {
      const { hostname, organizationId } = await createActiveDomain(randomUUID());
      const signIn = async (role: typeof UserRole.USER | typeof UserRole.ADMIN) => {
        const { user } = await betterAuthHelper.createUser({ role });
        return await betterAuthHelper.signAsUser(user.id);
      };
      const release = (cookie: string) =>
        http().delete(`${API}/custom-domains/${hostname}`).set("Cookie", cookie);

      expect((await release(await signIn(UserRole.USER))).status).toBe(403);
      const admin = await signIn(UserRole.ADMIN);
      expect((await release(admin)).status).toBe(204);
      await expect(service.findByOrganizationId(organizationId)).resolves.toBeNull();
      expect((await release(admin)).status).toBe(404);
    });
  });
});
