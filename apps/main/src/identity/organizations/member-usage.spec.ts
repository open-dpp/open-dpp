import type { INestApplication } from "@nestjs/common";
import type { TestingModule } from "@nestjs/testing";
import type { Auth } from "better-auth";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import {
  ForbiddenExceptionFilter,
  NotFoundExceptionFilter,
  NotFoundInDatabaseExceptionFilter,
  ValueErrorFilter,
} from "@open-dpp/exception";
import request from "supertest";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import {
  expectUsageToEqualRecount,
  registerEmptyUsageSources,
  storedUsage,
} from "../../../test/usage.for.test";
import { generateMongoConfig } from "../../database/config";
import { EmailService } from "../../email/email.service";
import { PolicyService } from "../../policy/infrastructure/policy.service";
import { UsageSourceRegistry } from "../../policy/infrastructure/usage-source.registry";
import { AUTH_BASE_PATH } from "../auth/auth-base-path";
import { AuthModule } from "../auth/auth.module";
import { AUTH } from "../auth/auth.provider";
import { AuthGuard } from "../auth/infrastructure/guards/auth.guard";
import { ORGANIZATION_ID_HEADER } from "../auth/presentation/decorators/organization-id.decorator";
import { UsersService } from "../users/application/services/users.service";
import { UsersModule } from "../users/users.module";
import { InvitationsRepository } from "./infrastructure/adapters/invitations.repository";
import { MembersRepository } from "./infrastructure/adapters/members.repository";
import { OrganizationsModule } from "./organizations.module";

const { ORGANIZATION_MEMBER_LIMIT, PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT } = PolicyKeyList;
const PASSWORD = "password1234";

describe("the usage of the member limit", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let auth: Auth;
  let origin: string;
  let membersRepository: MembersRepository;
  let invitationsRepository: InvitationsRepository;
  const betterAuthHelper = new BetterAuthHelper();

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({ ...generateMongoConfig(configService) }),
          inject: [EnvService],
        }),
        AuthModule,
        OrganizationsModule,
        UsersModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
    })
      .overrideProvider(EmailService)
      .useValue({ send: vi.fn() })
      .compile();

    registerEmptyUsageSources(moduleRef, [PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT]);

    auth = moduleRef.get<Auth>(AUTH);
    origin = moduleRef.get(EnvService).get("OPEN_DPP_URL");
    membersRepository = moduleRef.get(MembersRepository);
    invitationsRepository = moduleRef.get(InvitationsRepository);
    betterAuthHelper.init(moduleRef.get(UsersService), auth);

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(
      new NotFoundInDatabaseExceptionFilter(),
      new NotFoundExceptionFilter(),
      new ValueErrorFilter(),
      new ForbiddenExceptionFilter(),
    );
    await app.init();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  const expectUsage = (organizationId: string, expected: number) =>
    expectUsageToEqualRecount(moduleRef, organizationId, ORGANIZATION_MEMBER_LIMIT, expected);

  /** Calls a better-auth route the way a browser does, so that its hooks run. */
  const postToBetterAuth = (path: string, cookie: string, body: unknown) =>
    auth.handler(
      new Request(`${origin}${AUTH_BASE_PATH}${path}`, {
        method: "POST",
        headers: { cookie, origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  /** A user the owner has invited to the Organization, before they accept. */
  async function invitedUser(organizationId: string, ownerCookie: string) {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    await request(app.getHttpServer())
      .post(`/organizations/${organizationId}/invite`)
      .set("Cookie", ownerCookie)
      .send({ email: userEmail })
      .expect(201);
    const invitation = await invitationsRepository.findOneUnexpiredByEmailAndOrganization(
      userEmail,
      organizationId,
    );
    return { user, cookie, invitationId: invitation!.id };
  }

  const acceptInvitation = (invited: { cookie: string; invitationId: string }) =>
    postToBetterAuth("/organization/accept-invitation", invited.cookie, {
      invitationId: invited.invitationId,
    });

  /** An Organization with its owner and one Member who accepted an invitation. */
  async function organizationWithMember() {
    const {
      org,
      user: owner,
      userCookie: ownerCookie,
    } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    // the recount after the owner was added has stored it
    expect(await storedUsage(moduleRef, org.id, ORGANIZATION_MEMBER_LIMIT)).toBe(1);
    const invited = await invitedUser(org.id, ownerCookie);
    expect((await acceptInvitation(invited)).status).toBe(200);
    const membership = await membersRepository.findOneByUserIdAndOrganizationId(
      invited.user.id,
      org.id,
    );
    return {
      org,
      owner,
      ownerCookie,
      member: invited.user,
      memberCookie: invited.cookie,
      membership: membership!,
    };
  }

  it("counts the owner of a new organization", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);

    const response = await request(app.getHttpServer())
      .post("/organizations")
      .set("Cookie", cookie)
      .send({ name: "Counted organization" });

    expect(response.status).toBe(201);
    await expectUsage(response.body.id, 1);
  });

  it("counts a member who accepts an invitation", async () => {
    const { org } = await organizationWithMember();

    await expectUsage(org.id, 2);
  });

  it("frees the place of a member the owner removes", async () => {
    const { org, ownerCookie, membership } = await organizationWithMember();

    await request(app.getHttpServer())
      .delete(`/organizations/members/${membership.id}`)
      .set("Cookie", ownerCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .expect(204);

    await expectUsage(org.id, 1);
  });

  it("frees the place of a member who is removed through better-auth", async () => {
    const { org, ownerCookie, membership } = await organizationWithMember();

    const removed = await postToBetterAuth("/organization/remove-member", ownerCookie, {
      memberIdOrEmail: membership.id,
      organizationId: org.id,
    });

    expect(removed.status).toBe(200);
    await expectUsage(org.id, 1);
  });

  it("frees the place of a member who deletes their account, in every organization they were in", async () => {
    const { org, member, memberCookie } = await organizationWithMember();
    const ownOrganization = await betterAuthHelper.createOrganization(member.id);
    await expectUsage(ownOrganization.id, 1);

    await request(app.getHttpServer())
      .delete("/users/me")
      .set("Cookie", memberCookie)
      .send({ password: PASSWORD })
      .expect(204);

    await expectUsage(org.id, 1);
    await expectUsage(ownOrganization.id, 0);
  });

  it("keeps the usage when the removal of a member is refused", async () => {
    const { org, memberCookie, membership } = await organizationWithMember();

    await request(app.getHttpServer())
      .delete(`/organizations/members/${membership.id}`)
      .set("Cookie", memberCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .expect(403);

    await expectUsage(org.id, 2);
  });

  describe("when the recount after a member change fails", () => {
    it("still accepts the invitation and logs the failure", async () => {
      const { org, userCookie: ownerCookie } =
        await betterAuthHelper.createOrganizationAndUserWithCookie();
      expect(await storedUsage(moduleRef, org.id, ORGANIZATION_MEMBER_LIMIT)).toBe(1);
      const invited = await invitedUser(org.id, ownerCookie);
      vi.spyOn(PolicyService.prototype, "recount").mockRejectedValueOnce(
        new Error("the database is unreachable"),
      );
      const logError = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

      const accepted = await acceptInvitation(invited);

      expect(accepted.status).toBe(200);
      expect(
        await membersRepository.findOneByUserIdAndOrganizationId(invited.user.id, org.id),
      ).not.toBe(null);
      expect(logError).toHaveBeenCalledWith(
        expect.stringContaining(`organization ${org.id}`),
        expect.anything(),
      );
      // the usage misses the new member until the next member change recounts it
      expect(await storedUsage(moduleRef, org.id, ORGANIZATION_MEMBER_LIMIT)).toBe(1);
    });

    it("is corrected by the next member change", async () => {
      const { org, ownerCookie, membership } = await organizationWithMember();
      const third = await invitedUser(org.id, ownerCookie);
      const fourth = await invitedUser(org.id, ownerCookie);
      vi.spyOn(PolicyService.prototype, "recount")
        .mockRejectedValueOnce(new Error("the database is unreachable"))
        .mockRejectedValueOnce(new Error("the database is unreachable"));
      vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
      await acceptInvitation(third);
      await acceptInvitation(fourth);
      // Two Members are missing, so the usage is still wrong after one of the four is removed
      expect(await storedUsage(moduleRef, org.id, ORGANIZATION_MEMBER_LIMIT)).toBe(2);

      await request(app.getHttpServer())
        .delete(`/organizations/members/${membership.id}`)
        .set("Cookie", ownerCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .expect(204);

      await expectUsage(org.id, 3);
    });
  });

  describe("when two member changes recount at the same time", () => {
    it("stores the members that are left when a removal overlaps an accepted invitation", async () => {
      const { org, ownerCookie, membership } = await organizationWithMember();
      const third = await invitedUser(org.id, ownerCookie);
      // The recount after the accepted invitation counts three Members and waits before it
      // stores them.
      const counted = Promise.withResolvers<void>();
      const mayStore = Promise.withResolvers<void>();
      const countMembers = UsageSourceRegistry.prototype.count;
      vi.spyOn(UsageSourceRegistry.prototype, "count").mockImplementationOnce(async function (
        this: UsageSourceRegistry,
        ...args
      ) {
        const members = await countMembers.apply(this, args);
        counted.resolve();
        await mayStore.promise;
        return members;
      });
      const accepted = acceptInvitation(third);
      await counted.promise;

      // Meanwhile the owner removes the second Member. The recount of the removal finds two
      // Members, which is what is stored, so it has no new usage to write.
      await request(app.getHttpServer())
        .delete(`/organizations/members/${membership.id}`)
        .set("Cookie", ownerCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .expect(204);
      mayStore.resolve();
      expect((await accepted).status).toBe(200);

      await expectUsage(org.id, 2);
    });
  });
});
