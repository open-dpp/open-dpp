import { type INestApplication, StandardSchemaValidationPipe } from "@nestjs/common";
import type { Auth } from "better-auth";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { APP_GUARD } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { getConnectionToken, getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import {
  ForbiddenExceptionFilter,
  NotFoundExceptionFilter,
  NotFoundInDatabaseExceptionFilter,
  ValueErrorFilter,
} from "@open-dpp/exception";
import request from "supertest";
import { BetterAuthHelper } from "../../../../test/better-auth-helper";
import { registerEmptyUsageSources } from "../../../../test/usage.for.test";
import { schemaValidationError } from "../../../../test/utils.for.test";
import { generateMongoConfig } from "../../../database/config";
import { EmailService } from "../../../email/email.service";
import { AuthModule } from "../../auth/auth.module";
import { AUTH } from "../../auth/auth.provider";
import { AuthGuard } from "../../auth/infrastructure/guards/auth.guard";
import { UsersService } from "../../users/application/services/users.service";
import { UsersModule } from "../../users/users.module";
import { InvitationsRepository } from "../infrastructure/adapters/invitations.repository";
import { MembersRepository } from "../infrastructure/adapters/members.repository";
import { OrganizationsRepository } from "../infrastructure/adapters/organizations.repository";
import { OrganizationsModule } from "../organizations.module";
import { type Connection, Model, Types } from "mongoose";
import { Member } from "../domain/member";
import { MemberRole } from "../domain/member-role.enum";
import { InvitationStatus } from "../domain/invitation-status.enum";
import {
  InvitationDoc,
  InvitationDoc as InvitationSchema,
} from "../infrastructure/schemas/invitation.schema";
import { ORGANIZATION_ID_HEADER } from "../../auth/presentation/decorators/organization-id.decorator";
import { OrganizationDtoSchema, PolicyKeyList } from "@open-dpp/dto";
import { UserRole } from "../../users/domain/user-role.enum";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";

describe("OrganizationsController", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  const betterAuthHelper = new BetterAuthHelper();
  let invitationModel: Model<InvitationSchema>;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({
            ...generateMongoConfig(configService),
          }),
          inject: [EnvService],
        }),
        AuthModule,
        OrganizationsModule,
        UsersModule,
      ],
      providers: [
        {
          provide: APP_GUARD,
          useClass: AuthGuard,
        },
      ],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();

    betterAuthHelper.init(moduleRef.get<UsersService>(UsersService), moduleRef.get<Auth>(AUTH));
    invitationModel = moduleRef.get<Model<InvitationSchema>>(getModelToken(InvitationDoc.name));
    // A new organization gets its default policies; this app has neither passports nor media.
    registerEmptyUsageSources(moduleRef, [
      PolicyKeyList.PASSPORT_CREATE_LIMIT,
      PolicyKeyList.MEDIA_STORAGE_LIMIT,
    ]);

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(
      new NotFoundInDatabaseExceptionFilter(),
      new NotFoundExceptionFilter(),
      new ValueErrorFilter(),
      new ForbiddenExceptionFilter(),
    );
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it("creates an organization without a slug and stores the id as its slug", async () => {
    const { userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .post("/organizations")
      .set("Cookie", userCookie)
      .send({ name: "Test Organization" });

    expect(response.status).toEqual(201);
    expect(OrganizationDtoSchema.parse(response.body)).toEqual(
      expect.objectContaining({ id: expect.any(String), name: "Test Organization" }),
    );
    expect(response.body).not.toHaveProperty("slug");
    expect(response.body).not.toHaveProperty("members");

    const organizationsRepository = moduleRef.get<OrganizationsRepository>(OrganizationsRepository);
    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const org = await organizationsRepository.findOneById(response.body.id);
    expect(org).not.toBeNull();
    expect(org!.name).toEqual("Test Organization");
    expect(org!.slug).toEqual(response.body.id);
    const members = await membersRepository.findByOrganizationId(response.body.id);
    expect(members.length).toBeGreaterThanOrEqual(1);
  });

  it("creates an organization with an api key, owned by the key's user", async () => {
    const { user, apiKey } = await betterAuthHelper.createOrganizationAndUserWithApiKey();

    const response = await request(app.getHttpServer())
      .post("/organizations")
      .set("x-api-key", apiKey)
      .send({ name: "Api key organization" });

    expect(response.status).toEqual(201);
    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const members = await membersRepository.findByOrganizationId(response.body.id);
    expect(members).toEqual([expect.objectContaining({ userId: user.id, role: MemberRole.OWNER })]);
  });

  it("ignores a slug provided by the caller", async () => {
    const { userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .post("/organizations")
      .set("Cookie", userCookie)
      .send({ name: "Test Organization", slug: `acme-${randomUUID()}` });

    expect(response.status).toEqual(201);
    const organizationsRepository = moduleRef.get<OrganizationsRepository>(OrganizationsRepository);
    const org = await organizationsRepository.findOneById(response.body.id);
    expect(org!.slug).toEqual(response.body.id);
  });

  it("creates two organizations with the same name", async () => {
    const { userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const name = `ACME GmbH ${randomUUID()}`;

    const first = await request(app.getHttpServer())
      .post("/organizations")
      .set("Cookie", userCookie)
      .send({ name });
    const second = await request(app.getHttpServer())
      .post("/organizations")
      .set("Cookie", userCookie)
      .send({ name });

    expect(first.status).toEqual(201);
    expect(second.status).toEqual(201);
    expect(second.body.id).not.toEqual(first.body.id);
    expect(second.body.name).toEqual(name);
  });

  it.each(["", "   "])("rejects the organization name %j", async (name) => {
    const { userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .post("/organizations")
      .set("Cookie", userCookie)
      .send({ name });

    expect(response.status).toEqual(400);
    expect(response.body).toEqual(schemaValidationError([expect.stringMatching(/^name: /)]));
  });

  it("creates an organization for a user with an unverified email while none is required", async () => {
    const { user } = await betterAuthHelper.createUser({ emailVerified: false });
    const cookie = await betterAuthHelper.signAsUser(user.id);

    const response = await request(app.getHttpServer())
      .post("/organizations")
      .set("Cookie", cookie)
      .send({ name: "Unverified organization" });

    expect(response.status).toEqual(201);
    expect(response.body.name).toEqual("Unverified organization");
  });

  describe("while organization creation requires a verified email", () => {
    const VERIFY_EMAIL_FIRST =
      "You must verify your email address before you can create an organization.";
    let instanceSettingsService: InstanceSettingsService;

    beforeAll(async () => {
      instanceSettingsService = moduleRef.get(InstanceSettingsService, { strict: false });
      await instanceSettingsService.updateSettings({
        organizationCreationRequiresVerifiedEmail: true,
      });
    });

    afterAll(async () => {
      await instanceSettingsService.updateSettings({
        organizationCreationRequiresVerifiedEmail: false,
      });
    });

    async function memberOrganizationsOf(cookie: string) {
      const response = await request(app.getHttpServer())
        .get("/organizations/member")
        .set("Cookie", cookie);
      return response.body;
    }

    it("rejects a user with an unverified email with 403 and says why", async () => {
      const { user } = await betterAuthHelper.createUser({ emailVerified: false });
      const cookie = await betterAuthHelper.signAsUser(user.id);

      const response = await request(app.getHttpServer())
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ name: "Unverified organization" });

      expect(response.status).toEqual(403);
      expect(response.body.message).toEqual(VERIFY_EMAIL_FIRST);
      expect(await memberOrganizationsOf(cookie)).toEqual([]);
    });

    it("creates the organization for a user with a verified email", async () => {
      const { user } = await betterAuthHelper.createUser();
      const cookie = await betterAuthHelper.signAsUser(user.id);

      const response = await request(app.getHttpServer())
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ name: "Verified organization" });

      expect(response.status).toEqual(201);
      expect(await memberOrganizationsOf(cookie)).toEqual([
        expect.objectContaining({ id: response.body.id, name: "Verified organization" }),
      ]);
    });

    it("creates the organization once the user has verified their email, on the same session", async () => {
      const { user } = await betterAuthHelper.createUser({ emailVerified: false });
      const cookie = await betterAuthHelper.signAsUser(user.id);
      const rejected = await request(app.getHttpServer())
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ name: "Later verified" });
      expect(rejected.status).toEqual(403);

      await moduleRef.get<UsersService>(UsersService).setUserEmailVerified(user.email, true);
      const response = await request(app.getHttpServer())
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ name: "Later verified" });

      expect(response.status).toEqual(201);
      expect(response.body.name).toEqual("Later verified");
    });

    it("rejects the api key of a user with an unverified email", async () => {
      const { user } = await betterAuthHelper.createUser({ emailVerified: false });
      const apiKey = await betterAuthHelper.createApiKey(user.id);

      const response = await request(app.getHttpServer())
        .post("/organizations")
        .set("x-api-key", apiKey)
        .send({ name: "Api key organization" });

      expect(response.status).toEqual(403);
      expect(response.body.message).toEqual(VERIFY_EMAIL_FIRST);
    });

    it("creates the organization for an admin with an unverified email", async () => {
      const { user: admin } = await betterAuthHelper.createUser({
        role: UserRole.ADMIN,
        emailVerified: false,
      });
      const cookie = await betterAuthHelper.signAsUser(admin.id);

      const response = await request(app.getHttpServer())
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ name: "Admin organization" });

      expect(response.status).toEqual(201);
    });
  });

  it("returns a single organization in the organization wire shape", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .get(`/organizations/${org.id}`)
      .set("Cookie", userCookie);

    expect(response.status).toEqual(200);
    expect(OrganizationDtoSchema.parse(response.body)).toEqual(
      expect.objectContaining({ id: org.id, name: org.name }),
    );
    expect(response.body).not.toHaveProperty("slug");
    expect(response.body).not.toHaveProperty("members");
  });

  it("lists all organizations for an admin in the organization wire shape", async () => {
    const { org } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: admin } = await betterAuthHelper.createUser({
      role: UserRole.ADMIN,
      email: `admin-${randomUUID()}@example.com`,
    });
    const { userCookie: adminCookie } = await betterAuthHelper.getUserWithCookie(admin.id);

    const response = await request(app.getHttpServer())
      .get("/organizations")
      .set("Cookie", adminCookie);

    expect(response.status).toEqual(200);
    const ids = response.body.map((item: unknown) => OrganizationDtoSchema.parse(item).id);
    expect(ids).toContain(org.id);
    for (const item of response.body) {
      expect(item).not.toHaveProperty("slug");
      expect(item).not.toHaveProperty("members");
    }
  });

  it("lists member organizations in the organization wire shape", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .get("/organizations/member")
      .set("Cookie", userCookie);

    expect(response.status).toEqual(200);
    const ids = response.body.map((item: unknown) => OrganizationDtoSchema.parse(item).id);
    expect(ids).toContain(org.id);
    for (const item of response.body) {
      expect(item).not.toHaveProperty("slug");
      expect(item).not.toHaveProperty("members");
    }
  });

  it("should update organization if authorized", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .patch(`/organizations/${org.id}`)
      .set("Cookie", userCookie)
      .send({ name: "Updated Organization", logo: "new-logo" });

    expect(response.status).toEqual(200);
    expect(OrganizationDtoSchema.parse(response.body)).toEqual(
      expect.objectContaining({ id: org.id, name: "Updated Organization" }),
    );
    expect(response.body).not.toHaveProperty("slug");

    const organizationsRepository = moduleRef.get<OrganizationsRepository>(OrganizationsRepository);
    const updatedOrg = await organizationsRepository.findOneById(org.id);
    expect(updatedOrg!.name).toEqual("Updated Organization");
  });

  it("should return invitation by id", async () => {
    const { user } = await betterAuthHelper.createUser({
      email: `invite-${randomUUID()}@example.com`,
    });
    const { userCookie } = await betterAuthHelper.getUserWithCookie(user.id);
    const {
      userCookie: cookieInviter,
      org: orgInviter,
      user: inviter,
    } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const invitationId = new Types.ObjectId().toHexString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await invitationModel.create({
      _id: invitationId,
      email: user.email,
      organizationId: orgInviter.id,
      inviterId: inviter.id,
      role: MemberRole.MEMBER,
      status: InvitationStatus.PENDING,
      createdAt: new Date(),
      expiresAt,
    });

    const response = await request(app.getHttpServer())
      .get(`/organizations/invitations/${invitationId}`)
      .set("Cookie", userCookie)
      .send();

    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      expiresAt: expiresAt.toISOString(),
      id: invitationId,
      inviter: {
        name: "First Last",
      },
      organization: {
        name: "My Organization",
      },
      organizationId: orgInviter.id,
      status: InvitationStatus.PENDING,
    });

    const failedResponse = await request(app.getHttpServer())
      .get(`/organizations/invitations/${invitationId}`)
      .set("Cookie", cookieInviter)
      .send();
    expect(failedResponse.status).toEqual(403);
  });

  it("should update member role if authorized", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: org.id,
        userId: otherUser.id,
        role: MemberRole.MEMBER,
      }),
    );

    const response = await request(app.getHttpServer())
      .patch(`/organizations/members/${member.id}/role`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send({ role: MemberRole.OWNER });

    expect(response.status).toEqual(200);

    const updatedMember = await membersRepository.findOneById(member.id);
    expect(updatedMember!.role).toEqual(MemberRole.OWNER);
  });

  it("should return 403 when updating member role without rights", async () => {
    const { org } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });
    const { userCookie: otherUserCookie } = await betterAuthHelper.getUserWithCookie(otherUser.id);

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: org.id,
        userId: otherUser.id,
        role: MemberRole.MEMBER,
      }),
    );

    const response = await request(app.getHttpServer())
      .patch(`/organizations/members/${member.id}/role`)
      .set("Cookie", otherUserCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send({ role: MemberRole.OWNER });

    expect(response.status).toEqual(403);
  });

  it("should return 403 when updating role of member of different organization", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: new Types.ObjectId().toHexString(),
        userId: otherUser.id,
        role: MemberRole.MEMBER,
      }),
    );

    const response = await request(app.getHttpServer())
      .patch(`/organizations/members/${member.id}/role`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send({ role: MemberRole.OWNER });

    expect(response.status).toEqual(403);

    const updatedMember = await membersRepository.findOneById(member.id);
    expect(updatedMember!.role).toEqual(MemberRole.MEMBER);
  });

  it("should remove member if authorized", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: org.id,
        userId: otherUser.id,
        role: MemberRole.MEMBER,
      }),
    );

    const response = await request(app.getHttpServer())
      .delete(`/organizations/members/${member.id}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send();

    expect(response.status).toEqual(204);
    expect(await membersRepository.findOneById(member.id)).toBeNull();
  });

  it("should return 403 when removing member of different organization and keep the member", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: new Types.ObjectId().toHexString(),
        userId: otherUser.id,
        role: MemberRole.MEMBER,
      }),
    );

    const response = await request(app.getHttpServer())
      .delete(`/organizations/members/${member.id}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send();

    expect(response.status).toEqual(403);
    expect(await membersRepository.findOneById(member.id)).not.toBeNull();
  });

  it("should return 400 when removing an owner and keep the member", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: org.id,
        userId: otherUser.id,
        role: MemberRole.OWNER,
      }),
    );

    const response = await request(app.getHttpServer())
      .delete(`/organizations/members/${member.id}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send();

    expect(response.status).toEqual(400);
    expect(await membersRepository.findOneById(member.id)).not.toBeNull();
  });

  it("should return 400 when removing own membership", async () => {
    const { org, user, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const ownMember = await membersRepository.findOneByUserIdAndOrganizationId(user.id, org.id);

    const response = await request(app.getHttpServer())
      .delete(`/organizations/members/${ownMember!.id}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send();

    expect(response.status).toEqual(400);
    expect(response.body.message).toEqual("You cannot remove your own membership.");
    expect(await membersRepository.findOneById(ownMember!.id)).not.toBeNull();
  });

  it("should return 403 when removing member without owner role", async () => {
    const { org } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });
    const { userCookie: otherUserCookie } = await betterAuthHelper.getUserWithCookie(otherUser.id);

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: org.id,
        userId: otherUser.id,
        role: MemberRole.MEMBER,
      }),
    );

    const response = await request(app.getHttpServer())
      .delete(`/organizations/members/${member.id}`)
      .set("Cookie", otherUserCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send();

    expect(response.status).toEqual(403);
    expect(await membersRepository.findOneById(member.id)).not.toBeNull();
  });

  it("should reset the removed user's active organization on their sessions", async () => {
    const {
      org,
      user: owner,
      userCookie,
    } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { user: otherUser } = await betterAuthHelper.createUser({
      email: `member-${randomUUID()}@example.com`,
    });

    const membersRepository = moduleRef.get<MembersRepository>(MembersRepository);
    const member = await membersRepository.save(
      Member.create({
        organizationId: org.id,
        userId: otherUser.id,
        role: MemberRole.MEMBER,
      }),
    );
    // Log the user in after their membership exists so the session-create hook
    // sets the organization as their active one.
    await betterAuthHelper.getUserWithCookie(otherUser.id);

    const connection = moduleRef.get<Connection>(getConnectionToken());
    const sessionCollection = connection.db!.collection("session");
    const sessionUserIdFilter = (userId: string) => ({
      userId: { $in: [userId, new Types.ObjectId(userId)] } as any,
    });
    const sessionsBefore = await sessionCollection
      .find(sessionUserIdFilter(otherUser.id))
      .toArray();
    expect(sessionsBefore.some((s) => s.activeOrganizationId === org.id)).toBe(true);

    // A session of the removed user pointing at a DIFFERENT organization must
    // survive the reset untouched.
    const unrelatedOrgId = new Types.ObjectId().toHexString();
    const unrelatedSessionToken = randomUUID();
    await sessionCollection.insertOne({
      _id: new Types.ObjectId().toHexString() as any,
      userId: otherUser.id as any,
      token: unrelatedSessionToken,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      createdAt: new Date(),
      updatedAt: new Date(),
      activeOrganizationId: unrelatedOrgId,
    });

    const response = await request(app.getHttpServer())
      .delete(`/organizations/members/${member.id}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send();
    expect(response.status).toEqual(204);

    const sessionsAfter = await sessionCollection.find(sessionUserIdFilter(otherUser.id)).toArray();
    expect(sessionsAfter.length).toBeGreaterThan(0);
    expect(sessionsAfter.every((s) => s.activeOrganizationId !== org.id)).toBe(true);

    const unrelatedSession = await sessionCollection.findOne({ token: unrelatedSessionToken });
    expect(unrelatedSession?.activeOrganizationId).toEqual(unrelatedOrgId);

    // The acting owner's sessions must be untouched.
    const ownerSessions = await sessionCollection.find(sessionUserIdFilter(owner.id)).toArray();
    expect(ownerSessions.some((s) => s.activeOrganizationId === org.id)).toBe(true);
  });

  it("should return 403 when updating organization without rights", async () => {
    const { org } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { userCookie: otherUserCookie } =
      await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .patch(`/organizations/${org.id}`)
      .set("Cookie", otherUserCookie)
      .send({ name: "Updated", logo: "logo" });

    expect(response.status).toEqual(403);
  });

  it("should invite member if authorized", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const inviteEmail = `invite-${randomUUID()}@example.com`;

    const response = await request(app.getHttpServer())
      .post(`/organizations/${org.id}/invite`)
      .set("Cookie", userCookie)
      .send({ email: inviteEmail, role: "member" });

    expect(response.status).toEqual(201);

    const invitationsRepository = moduleRef.get<InvitationsRepository>(InvitationsRepository);
    const invitation = await invitationsRepository.findOneUnexpiredByEmailAndOrganization(
      inviteEmail,
      org.id,
    );
    expect(invitation).not.toBeNull();
    expect(invitation!.email).toEqual(inviteEmail);
  });

  it("should return 403 when inviting without rights", async () => {
    const { org } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { userCookie: otherUserCookie } =
      await betterAuthHelper.createOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .post(`/organizations/${org.id}/invite`)
      .set("Cookie", otherUserCookie)
      .send({ email: "invite@example.com", role: "member" });

    expect(response.status).toEqual(403);
  });
});
