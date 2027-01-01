import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { INestApplication } from "@nestjs/common";
import { Logger, StandardSchemaValidationPipe } from "@nestjs/common";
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
import type { Auth } from "better-auth";
import { ObjectId } from "mongodb";
import type { Connection, Model } from "mongoose";
import request from "supertest";
import { BetterAuthHelper } from "../../../../test/better-auth-helper";
import { schemaValidationError } from "../../../../test/utils.for.test";
import { generateMongoConfig } from "../../../database/config";
import { TransactionService } from "../../../database/transaction.service";
import { EmailService } from "../../../email/email.service";
import { PENDING_IP_CHECK_COLLECTION } from "../../../traceability-events/infrastructure/pending-ip-check.document";
import { PENDING_IP_ERASURE_COLLECTION } from "../../../traceability-events/infrastructure/pending-ip-erasure.document";
import { TraceabilityEventDocument } from "../../../traceability-events/infrastructure/traceability-event.document";
import { TraceabilityEventsApplicationService } from "../../../traceability-events/application/services/traceability-events.application.service";
import { OpenDppEvent } from "../../../traceability-events/modules/open-dpp/domain/open-dpp-event";
import { OpenDppEventType } from "../../../traceability-events/modules/open-dpp/domain/open-dpp-event-type.enum";
import { ApiKeysRepository } from "../../api-keys/infrastructure/api-keys.repository";
import { AuthModule } from "../../auth/auth.module";
import { AUTH_BASE_PATH } from "../../auth/auth-base-path";
import { AUTH } from "../../auth/auth.provider";
import { TRUSTED_CLIENT_GRANT_COLLECTIONS } from "../../auth/infrastructure/adapters/trusted-client-grants.repository";
import { VERIFICATION_COLLECTION } from "../../auth/infrastructure/adapters/verifications.repository";
import { AuthGuard } from "../../auth/infrastructure/guards/auth.guard";
import { SESSION_COLLECTION } from "../../auth/infrastructure/schemas/session.schema";
import { EmailChangeRequestsRepository } from "../../email-change-requests/infrastructure/adapters/email-change-requests.repository";
import { EMAIL_CHANGE_REQUEST_COLLECTION } from "../../email-change-requests/infrastructure/schemas/email-change-request.schema";
import { idFilter } from "../../lib/better-auth-id";
import { InvitationStatus } from "../../organizations/domain/invitation-status.enum";
import { MemberRole } from "../../organizations/domain/member-role.enum";
import { DirectGuestAccess } from "../../guest-access/domain/direct-guest-access";
import { GuestAccessKind } from "../../guest-access/domain/guest-access-kind.enum";
import { GuestRole } from "../../guest-access/domain/guest-role.enum";
import { GuestAccessRepository } from "../../guest-access/infrastructure/adapters/guest-access.repository";
import { GUEST_ACCESS_COLLECTION } from "../../guest-access/infrastructure/schemas/guest-access.schema";
import { OrganizationsModule } from "../../organizations/organizations.module";
import { TOUR_STATE_COLLECTION } from "../../tour-states/infrastructure/schemas/tour-state.schema";
import { UsersService } from "../application/services/users.service";
import { UserRole } from "../domain/user-role.enum";
import { UsersRepository } from "../infrastructure/adapters/users.repository";
import { UsersModule } from "../users.module";

const PASSWORD = "password1234";

const LOG_LEVELS = ["log", "warn", "error", "debug", "verbose", "fatal"] as const;

describe("DELETE /users/me", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let auth: Auth;
  let connection: Connection;
  let guestAccessRepository: GuestAccessRepository;
  let emailChangeRequestsRepository: EmailChangeRequestsRepository;
  let traceabilityEventsService: TraceabilityEventsApplicationService;
  let traceabilityEventModel: Model<TraceabilityEventDocument>;
  const betterAuthHelper = new BetterAuthHelper();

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
        UsersModule,
        OrganizationsModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
    })
      .overrideProvider(EmailService)
      .useValue({ send: vi.fn() })
      .compile();

    auth = moduleRef.get<Auth>(AUTH);
    connection = moduleRef.get<Connection>(getConnectionToken());
    // the modules that own the data, to seed and read it the way the app does
    guestAccessRepository = moduleRef.get(GuestAccessRepository, { strict: false });
    emailChangeRequestsRepository = moduleRef.get(EmailChangeRequestsRepository, { strict: false });
    traceabilityEventsService = moduleRef.get(TraceabilityEventsApplicationService, {
      strict: false,
    });
    traceabilityEventModel = moduleRef.get(getModelToken(TraceabilityEventDocument.name), {
      strict: false,
    });
    betterAuthHelper.init(moduleRef.get(UsersService), auth);

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    app.useGlobalFilters(
      new NotFoundInDatabaseExceptionFilter(),
      new NotFoundExceptionFilter(),
      new ValueErrorFilter(),
      new ForbiddenExceptionFilter(),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  // ids of better-auth and of the app's own collections are strings or ObjectIds
  function collection(name: string) {
    return connection.db!.collection<{ _id: string | ObjectId; [field: string]: unknown }>(name);
  }

  async function saveGuestAccess(fields: {
    email: string;
    grantedBy: string;
    acceptedByUserId?: string;
  }): Promise<string> {
    const saved = await guestAccessRepository.save(
      DirectGuestAccess.fromPlain({
        id: randomUUID(),
        kind: GuestAccessKind.DIRECT,
        organizationId: randomUUID(),
        guestRole: GuestRole.REPAIRER,
        createdAt: new Date(),
        ...fields,
        ...(fields.acceptedByUserId ? { acceptedAt: new Date() } : {}),
      }),
    );
    return saved.id;
  }

  async function remainingGuestAccessIds(ids: string[]): Promise<string[]> {
    const remaining = await Promise.all(ids.map((id) => guestAccessRepository.findOneById(id)));
    return remaining.flatMap((access) => (access ? [access.id] : []));
  }

  async function recordTraceabilityEvent(userId: string, ip: string): Promise<string> {
    const event = await traceabilityEventsService.create(
      OpenDppEvent.createWithWrapper({
        userId,
        ip,
        itemId: randomUUID(),
        organizationId: randomUUID(),
        childData: { type: OpenDppEventType.ITEM_CREATED },
      }),
    );
    return event.id;
  }

  function invite(organizationId: string, inviterCookie: string, email: string) {
    return request(app.getHttpServer())
      .post(`/organizations/${organizationId}/invite`)
      .set("Cookie", inviterCookie)
      .send({ email });
  }

  function requestEmailChange(cookie: string) {
    return request(app.getHttpServer())
      .post("/users/me/email-change")
      .set("Cookie", cookie)
      .send({ newEmail: `new.${randomUUID()}@test.test`, currentPassword: PASSWORD });
  }

  function finishTour(cookie: string) {
    return request(app.getHttpServer())
      .put("/users/me/tours/first-passport")
      .set("Cookie", cookie)
      .send({ status: "done", version: 1 });
  }

  async function insertTrustedClientGrants(userId: string | ObjectId): Promise<void> {
    for (const name of TRUSTED_CLIENT_GRANT_COLLECTIONS) {
      await collection(name).insertOne({
        _id: new ObjectId(),
        userId,
        token: new ObjectId().toHexString(),
        clientId: "trusted-client",
      });
    }
  }

  /** How many rows every collection holds about the user. */
  async function rowsAbout(userId: string, email: string) {
    const byUserId = { userId: idFilter(userId) };
    const grants = await Promise.all(
      TRUSTED_CLIENT_GRANT_COLLECTIONS.map((name) => collection(name).countDocuments(byUserId)),
    );
    return {
      user: await collection("user").countDocuments({ _id: idFilter(userId) }),
      session: await collection(SESSION_COLLECTION).countDocuments(byUserId),
      account: await collection("account").countDocuments(byUserId),
      trustedClientGrant: grants.reduce((sum, count) => sum + count, 0),
      emailChangeRequest: await collection(EMAIL_CHANGE_REQUEST_COLLECTION).countDocuments({
        userId,
      }),
      tourState: await collection(TOUR_STATE_COLLECTION).countDocuments({ userId }),
      verification: await collection(VERIFICATION_COLLECTION).countDocuments({ value: userId }),
      member: await collection("member").countDocuments(byUserId),
      invitation: await collection("invitation").countDocuments({
        $or: [{ inviterId: idFilter(userId) }, { email }],
      }),
      guestAccess: await collection(GUEST_ACCESS_COLLECTION).countDocuments({
        $or: [{ email }, { acceptedByUserId: userId }],
      }),
      apiKey: await collection("apikey").countDocuments({ referenceId: idFilter(userId) }),
      traceabilityEventWithIp: await traceabilityEventModel.countDocuments({
        userId,
        ip: { $ne: null },
      }),
      // what is left to do for the user after the commit of their deletion
      pendingIpErasure: await collection(PENDING_IP_ERASURE_COLLECTION).countDocuments({
        _id: userId,
      }),
      // the events of the user whose request has not found out yet whether the user exists
      pendingIpCheck: await collection(PENDING_IP_CHECK_COLLECTION).countDocuments({ userId }),
    };
  }

  function deleteMe(cookie: string, password: string = PASSWORD) {
    return request(app.getHttpServer())
      .delete("/users/me")
      .set("Cookie", cookie)
      .send({ password });
  }

  it("deletes the account and the session it was signed in with", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);

    const response = await deleteMe(cookie);

    expect(response.status).toBe(204);
    const me = await request(app.getHttpServer()).get("/users/me").set("Cookie", cookie);
    expect(me.status).toBe(403);
  });

  it("clears the session cookie in its response", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);

    const response = await deleteMe(cookie);

    expect(response.status).toBe(204);
    expect(response.headers["set-cookie"]).toEqual(
      expect.arrayContaining([expect.stringMatching(/^better-auth\.session_token=;.*Max-Age=0/)]),
    );
  });

  it("revokes the api keys of the user", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const apiKey = await betterAuthHelper.createApiKey(user.id);

    expect((await deleteMe(cookie)).status).toBe(204);

    const withKey = await request(app.getHttpServer())
      .get("/organizations/member")
      .set("x-api-key", apiKey);
    expect(withKey.status).toBe(403);
  });

  it("refuses an api key that was created while the deletion ran", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    // The deletion's transaction has deleted the keys and is not committed yet: the session still
    // holds for everyone else, and the transaction does not see the key that is created now.
    const apiKeysRepository = moduleRef.get(ApiKeysRepository, { strict: false });
    const deleteAllByUserId = apiKeysRepository.deleteAllByUserId.bind(apiKeysRepository);
    let created: request.Response | undefined;
    vi.spyOn(apiKeysRepository, "deleteAllByUserId").mockImplementationOnce(
      async (userId, options) => {
        await deleteAllByUserId(userId, options);
        created = await request(app.getHttpServer())
          .post("/users/me/api-keys")
          .set("Cookie", cookie)
          .send({ name: "created during the deletion", expiresInDays: 30 });
      },
    );

    expect((await deleteMe(cookie)).status).toBe(204);

    expect(created?.status).toBe(201);
    const withKey = await request(app.getHttpServer())
      .get("/users/me")
      .set("x-api-key", created?.body.key);
    expect(withKey.status).toBe(403);
  });

  it("removes the memberships and keeps the organizations, even those the user owned alone", async () => {
    const { user: owner } = await betterAuthHelper.createUser();
    const ownerCookie = await betterAuthHelper.signAsUser(owner.id);
    const shared = await betterAuthHelper.createOrganization(owner.id);
    const ownedAlone = await betterAuthHelper.createOrganization(owner.id);
    const { user: colleague } = await betterAuthHelper.createUser();
    await (auth.api as any).addMember({
      body: { userId: colleague.id, organizationId: shared.id, role: MemberRole.MEMBER },
    });
    const colleagueCookie = await betterAuthHelper.signAsUser(colleague.id);

    expect((await deleteMe(ownerCookie)).status).toBe(204);

    const members = await request(app.getHttpServer())
      .get(`/organizations/${shared.id}/members`)
      .set("Cookie", colleagueCookie);
    expect(members.status).toBe(200);
    expect(members.body.map((member: { userId: string }) => member.userId)).toEqual([colleague.id]);
    expect(await collection("member").countDocuments({ userId: idFilter(owner.id) })).toBe(0);
    expect(await collection("organization").countDocuments({ _id: idFilter(ownedAlone.id) })).toBe(
      1,
    );
  });

  it("deletes the invitations the user sent and those addressed to them, whatever their status", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const ownOrganization = await betterAuthHelper.createOrganization(user.id);
    const { user: otherOwner } = await betterAuthHelper.createUser();
    const otherOrganization = await betterAuthHelper.createOrganization(otherOwner.id);
    const otherOwnerCookie = await betterAuthHelper.signAsUser(otherOwner.id);
    const inviteeEmail = `invitee.${randomUUID()}@test.test`;
    expect((await invite(ownOrganization.id, cookie, inviteeEmail)).status).toBe(201);
    expect((await invite(otherOrganization.id, otherOwnerCookie, userEmail)).status).toBe(201);
    await collection("invitation").updateMany(
      { email: userEmail },
      { $set: { status: InvitationStatus.DECLINED } },
    );

    expect((await deleteMe(cookie)).status).toBe(204);

    const invitationsOf = async (email: string) => {
      const { user: signedUp } = await betterAuthHelper.createUser({ email });
      const signedUpCookie = await betterAuthHelper.signAsUser(signedUp.id);
      const response = await request(app.getHttpServer())
        .get("/users/me/invitations")
        .set("Cookie", signedUpCookie);
      expect(response.status).toBe(200);
      return { signedUp, invitations: response.body };
    };
    expect((await invitationsOf(inviteeEmail)).invitations).toEqual([]);
    const { signedUp, invitations } = await invitationsOf(userEmail);
    expect(invitations).toEqual([]);
    expect(signedUp.id).not.toBe(user.id);
  });

  it("deletes the guest access addressed to the user and keeps the access they gave to others", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const ownerId = randomUUID();
    const pending = await saveGuestAccess({ email: userEmail, grantedBy: ownerId });
    const accepted = await saveGuestAccess({
      email: userEmail,
      grantedBy: ownerId,
      acceptedByUserId: user.id,
    });
    const acceptedUnderAnEarlierEmail = await saveGuestAccess({
      email: `earlier.${randomUUID()}@test.test`,
      grantedBy: ownerId,
      acceptedByUserId: user.id,
    });
    const givenToSomeoneElse = await saveGuestAccess({
      email: `guest.${randomUUID()}@test.test`,
      grantedBy: user.id,
      acceptedByUserId: randomUUID(),
    });

    expect((await deleteMe(cookie)).status).toBe(204);

    expect(
      await remainingGuestAccessIds([
        pending,
        accepted,
        acceptedUnderAnEarlierEmail,
        givenToSomeoneElse,
      ]),
    ).toEqual([givenToSomeoneElse]);
  });

  it("deletes the credentials, the pending email change, password-reset links and Trusted Client tokens", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const { user: otherUser } = await betterAuthHelper.createUser();
    expect((await requestEmailChange(cookie)).status).toBe(202);
    await auth.api.requestPasswordReset({ body: { email: userEmail, redirectTo: "/" } });
    await insertTrustedClientGrants(new ObjectId(user.id));
    await insertTrustedClientGrants(new ObjectId(otherUser.id));
    const rowsOf = (name: string, filter: object) => collection(name).countDocuments(filter);
    expect(await rowsOf("account", { userId: idFilter(user.id) })).toBe(1);
    expect(await emailChangeRequestsRepository.findByUserId(user.id)).not.toBeNull();
    expect(await rowsOf(VERIFICATION_COLLECTION, { value: user.id })).toBe(1);

    expect((await deleteMe(cookie)).status).toBe(204);

    expect(await rowsOf("account", { userId: idFilter(user.id) })).toBe(0);
    expect(await rowsOf("account", { userId: idFilter(otherUser.id) })).toBe(1);
    expect(await emailChangeRequestsRepository.findByUserId(user.id)).toBeNull();
    expect(await rowsOf(VERIFICATION_COLLECTION, { value: user.id })).toBe(0);
    for (const name of TRUSTED_CLIENT_GRANT_COLLECTIONS) {
      expect(await rowsOf(name, { userId: idFilter(user.id) })).toBe(0);
      expect(await rowsOf(name, { userId: idFilter(otherUser.id) })).toBe(1);
    }
  });

  it("deletes the tour states of the user and keeps those of others", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const { user: otherUser } = await betterAuthHelper.createUser();
    const otherCookie = await betterAuthHelper.signAsUser(otherUser.id);
    expect((await finishTour(cookie)).status).toBe(200);
    expect((await finishTour(otherCookie)).status).toBe(200);

    expect((await deleteMe(cookie)).status).toBe(204);

    const tourStatesOf = (userId: string) =>
      collection(TOUR_STATE_COLLECTION).countDocuments({ userId });
    expect(await tourStatesOf(user.id)).toBe(0);
    expect(await tourStatesOf(otherUser.id)).toBe(1);
  });

  it("clears the ip of the user's traceability events and keeps the user id in the history", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const ownEvent = await recordTraceabilityEvent(user.id, "203.0.113.7");
    const { user: otherUser } = await betterAuthHelper.createUser();
    const otherEvent = await recordTraceabilityEvent(otherUser.id, "203.0.113.8");
    const activity = randomUUID();
    await collection("activities").insertOne({ _id: activity, userId: user.id });
    const event = (id: string) => traceabilityEventModel.findById(id).lean();
    const recorded = await event(ownEvent);
    expect(recorded).toEqual(expect.objectContaining({ userId: user.id, ip: "203.0.113.7" }));

    expect((await deleteMe(cookie)).status).toBe(204);

    expect(await event(ownEvent)).toEqual({ ...recorded, ip: null });
    expect(await event(otherEvent)).toEqual(expect.objectContaining({ ip: "203.0.113.8" }));
    expect(await collection("activities").findOne({ _id: activity })).toEqual(
      expect.objectContaining({ userId: user.id }),
    );
  });

  it("clears the ip of an event that is recorded while the deletion runs", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    // The deletion's transaction has cleared the ips and is not committed yet: the User is still
    // there for everyone else, and the transaction does not see the event that is recorded now.
    const eraseIpOfUser = traceabilityEventsService.eraseIpOfUser.bind(traceabilityEventsService);
    let recordedMeanwhile: string | undefined;
    vi.spyOn(traceabilityEventsService, "eraseIpOfUser").mockImplementationOnce(
      async (userId, options) => {
        await eraseIpOfUser(userId, options);
        recordedMeanwhile = await recordTraceabilityEvent(userId, "203.0.113.7");
      },
    );

    expect((await deleteMe(cookie)).status).toBe(204);

    expect(await traceabilityEventModel.findById(recordedMeanwhile).lean()).toEqual(
      expect.objectContaining({ userId: user.id, ip: null }),
    );
    expect((await rowsAbout(user.id, userEmail)).traceabilityEventWithIp).toBe(0);
  });

  it("deletes the account although the ips cannot be cleared again after the commit, and clears them later", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    // as above: an event that the deletion's transaction does not see
    const eraseIpOfUser = traceabilityEventsService.eraseIpOfUser.bind(traceabilityEventsService);
    vi.spyOn(traceabilityEventsService, "eraseIpOfUser").mockImplementationOnce(
      async (userId, options) => {
        await eraseIpOfUser(userId, options);
        await recordTraceabilityEvent(userId, "203.0.113.7");
      },
    );
    // the pass after the commit fails; a process that dies before it leaves the same behind
    vi.spyOn(traceabilityEventsService, "finishIpErasures").mockRejectedValueOnce(
      new Error("The write failed"),
    );

    const response = await deleteMe(cookie);

    expect(response.status).toBe(204);
    expect(response.headers["set-cookie"]).toBeDefined();
    expect(await rowsAbout(user.id, userEmail)).toEqual(
      expect.objectContaining({ user: 0, traceabilityEventWithIp: 1, pendingIpErasure: 1 }),
    );

    // what the startup and the timer do, without the request of the deleted User
    await traceabilityEventsService.finishIpErasures();

    expect(await rowsAbout(user.id, userEmail)).toEqual(
      expect.objectContaining({ traceabilityEventWithIp: 0, pendingIpErasure: 0 }),
    );
  });

  it("stores no ip with an event that a request already in flight records after the deletion", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    expect((await deleteMe(cookie)).status).toBe(204);

    // the request passed the AuthGuard while the User existed and reaches the service only now
    const recordedAfterwards = await recordTraceabilityEvent(user.id, "203.0.113.7");

    expect(await traceabilityEventModel.findById(recordedAfterwards).lean()).toEqual(
      expect.objectContaining({ userId: user.id, ip: null }),
    );
    expect((await rowsAbout(user.id, userEmail)).traceabilityEventWithIp).toBe(0);
  });

  it("clears the ip of such an event later when its request could not look the user up", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    expect((await deleteMe(cookie)).status).toBe(204);
    // the deletion is complete, its last pass included: nothing of it is pending any more
    expect((await rowsAbout(user.id, userEmail)).pendingIpErasure).toBe(0);
    // the request in flight stores its event now and then fails to find out that its User is gone
    const usersRepository = moduleRef.get(UsersRepository, { strict: false });
    vi.spyOn(usersRepository, "existsById").mockRejectedValueOnce(new Error("The read failed"));
    await expect(recordTraceabilityEvent(user.id, "203.0.113.7")).rejects.toThrow(
      "The read failed",
    );
    expect(await rowsAbout(user.id, userEmail)).toEqual(
      expect.objectContaining({ traceabilityEventWithIp: 1, pendingIpCheck: 1 }),
    );

    // what the startup and the timer do, without any request
    await traceabilityEventsService.finishIpChecks();

    expect(await rowsAbout(user.id, userEmail)).toEqual(
      expect.objectContaining({ traceabilityEventWithIp: 0, pendingIpCheck: 0 }),
    );
  });

  it("deletes the rows that store the user id as a string as well as those that store an ObjectId", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const now = new Date();
    const later = new Date(now.getTime() + 3600_000);
    // better-auth's adapter writes one form or the other, depending on the collection
    for (const userId of [user.id, new ObjectId(user.id)]) {
      await collection(SESSION_COLLECTION).insertOne({
        _id: randomUUID(),
        userId,
        token: randomUUID(),
        expiresAt: later,
        createdAt: now,
        updatedAt: now,
      });
      await collection("account").insertOne({
        _id: new ObjectId(),
        userId,
        accountId: randomUUID(),
        providerId: "another-provider",
        createdAt: now,
        updatedAt: now,
      });
      await insertTrustedClientGrants(userId);
      await collection("member").insertOne({
        _id: new ObjectId(),
        userId,
        organizationId: new ObjectId(),
        role: MemberRole.MEMBER,
        createdAt: now,
      });
      await collection("invitation").insertOne({
        _id: new ObjectId(),
        inviterId: userId,
        email: `invitee.${randomUUID()}@test.test`,
        organizationId: randomUUID(),
        role: MemberRole.MEMBER,
        status: InvitationStatus.PENDING,
        createdAt: now,
        expiresAt: later,
      });
      await collection("apikey").insertOne({ _id: new ObjectId(), referenceId: userId });
    }
    expect(await rowsAbout(user.id, userEmail)).toEqual({
      user: 1,
      // the sign-up, the sign-in and the two above
      session: 4,
      // the password and the two above
      account: 3,
      trustedClientGrant: 6,
      emailChangeRequest: 0,
      tourState: 0,
      verification: 0,
      member: 2,
      invitation: 2,
      guestAccess: 0,
      apiKey: 2,
      traceabilityEventWithIp: 0,
      pendingIpErasure: 0,
      pendingIpCheck: 0,
    });

    expect((await deleteMe(cookie)).status).toBe(204);

    expect(await rowsAbout(user.id, userEmail)).toEqual({
      user: 0,
      session: 0,
      account: 0,
      trustedClientGrant: 0,
      emailChangeRequest: 0,
      tourState: 0,
      verification: 0,
      member: 0,
      invitation: 0,
      guestAccess: 0,
      apiKey: 0,
      traceabilityEventWithIp: 0,
      pendingIpErasure: 0,
      pendingIpCheck: 0,
    });
  });

  it("deletes nothing when the deletion fails, even after its last step", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    await betterAuthHelper.createApiKey(user.id);
    const ownOrganization = await betterAuthHelper.createOrganization(user.id);
    const { user: otherOwner } = await betterAuthHelper.createUser();
    const otherOrganization = await betterAuthHelper.createOrganization(otherOwner.id);
    const otherOwnerCookie = await betterAuthHelper.signAsUser(otherOwner.id);
    const sent = await invite(ownOrganization.id, cookie, `invitee.${randomUUID()}@test.test`);
    expect(sent.status).toBe(201);
    expect((await invite(otherOrganization.id, otherOwnerCookie, userEmail)).status).toBe(201);
    await saveGuestAccess({ email: userEmail, grantedBy: otherOwner.id });
    await saveGuestAccess({
      email: `earlier.${randomUUID()}@test.test`,
      grantedBy: otherOwner.id,
      acceptedByUserId: user.id,
    });
    expect((await requestEmailChange(cookie)).status).toBe(202);
    expect((await finishTour(cookie)).status).toBe(200);
    await auth.api.requestPasswordReset({ body: { email: userEmail, redirectTo: "/" } });
    await insertTrustedClientGrants(new ObjectId(user.id));
    await recordTraceabilityEvent(user.id, "203.0.113.7");
    const everything = {
      user: 1,
      // the sign-up and the sign-in
      session: 2,
      account: 1,
      trustedClientGrant: 3,
      emailChangeRequest: 1,
      tourState: 1,
      verification: 1,
      member: 1,
      invitation: 2,
      guestAccess: 2,
      apiKey: 1,
      traceabilityEventWithIp: 1,
      // stored in the transaction as well: a deletion that fails leaves none
      pendingIpErasure: 0,
      pendingIpCheck: 0,
    };
    expect(await rowsAbout(user.id, userEmail)).toEqual(everything);
    // Every step ran in the transaction that fails here. A step that left the transaction's
    // session out would have written for good.
    const transactionService = moduleRef.get(TransactionService, { strict: false });
    const withTransaction = transactionService.withTransaction.bind(transactionService);
    vi.spyOn(transactionService, "withTransaction").mockImplementationOnce((work) =>
      withTransaction(async (options) => {
        await work(options);
        throw new Error("The deletion failed after its last step");
      }),
    );

    expect((await deleteMe(cookie)).status).toBe(500);

    expect(await rowsAbout(user.id, userEmail)).toEqual(everything);
    const me = await request(app.getHttpServer()).get("/users/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
  });

  it("records the deletion in one server log line with the user id and without the email, and sends no mail and writes no activity", async () => {
    const { user, userEmail } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const emailService = moduleRef.get(EmailService, { strict: false });
    // the sign-up may have sent a mail: only what the deletion sends counts
    vi.mocked(emailService.send).mockClear();
    const activitiesBefore = await collection("activities").countDocuments();
    const loggers = LOG_LEVELS.map((level) => vi.spyOn(Logger.prototype, level));

    const response = await deleteMe(cookie);
    const logged = loggers.flatMap((logger) => logger.mock.calls.map((line) => inspect(line)));
    loggers.forEach((logger) => logger.mockRestore());

    expect(response.status).toBe(204);
    expect(logged.filter((line) => line.includes(user.id))).toEqual([
      inspect([`Deleted user ${user.id}`]),
    ]);
    expect(logged.join("\n")).not.toContain(userEmail);
    expect(emailService.send).not.toHaveBeenCalled();
    expect(await collection("activities").countDocuments()).toBe(activitiesBefore);
  });

  it("lets the last instance admin delete their account", async () => {
    await collection("user").updateMany(
      { role: UserRole.ADMIN },
      { $set: { role: UserRole.USER } },
    );
    const { user } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
    const cookie = await betterAuthHelper.signAsUser(user.id);

    expect((await deleteMe(cookie)).status).toBe(204);

    expect(await collection("user").countDocuments({ role: UserRole.ADMIN })).toBe(0);
  });

  it("keeps better-auth's own delete-user endpoint switched off", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);
    const origin = moduleRef.get(EnvService).get("OPEN_DPP_URL");

    const response = await auth.handler(
      new Request(`${origin}${AUTH_BASE_PATH}/delete-user`, {
        method: "POST",
        headers: { cookie, origin, "content-type": "application/json" },
        body: JSON.stringify({ password: PASSWORD }),
      }),
    );

    expect(response.status).toBe(404);
    const me = await request(app.getHttpServer()).get("/users/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
  });

  it("refuses a wrong password with the error of the email change and keeps the account", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);

    const response = await deleteMe(cookie, "wrong-password");

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Current password is incorrect");
    const me = await request(app.getHttpServer()).get("/users/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(user.id);
  });

  it("refuses an api key, which cannot delete the account it belongs to", async () => {
    const { user } = await betterAuthHelper.createUser();
    const apiKey = await betterAuthHelper.createApiKey(user.id);

    const response = await request(app.getHttpServer())
      .delete("/users/me")
      .set("x-api-key", apiKey)
      .send({ password: PASSWORD });

    expect(response.status).toBe(403);
    const me = await request(app.getHttpServer()).get("/users/me").set("x-api-key", apiKey);
    expect(me.status).toBe(200);
  });

  it("allows three tries per hour and refuses the fourth with 429", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);

    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await deleteMe(cookie, "wrong-password")).status).toBe(400);
    }
    const fourth = await deleteMe(cookie);

    expect(fourth.status).toBe(429);
    const me = await request(app.getHttpServer()).get("/users/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
  });

  it("refuses a request without a password", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);

    const response = await deleteMe(cookie, "");

    expect(response.status).toBe(400);
    expect(response.body).toEqual(schemaValidationError());
  });
});
