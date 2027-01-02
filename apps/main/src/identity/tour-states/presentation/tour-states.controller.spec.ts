import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type INestApplication, StandardSchemaValidationPipe } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import type { Auth } from "better-auth";
import request from "supertest";
import { BetterAuthHelper } from "../../../../test/better-auth-helper";
import { schemaValidationError } from "../../../../test/utils.for.test";
import { generateMongoConfig } from "../../../database/config";
import { EmailService } from "../../../email/email.service";
import { AuthModule } from "../../auth/auth.module";
import { AUTH } from "../../auth/auth.provider";
import { AuthGuard } from "../../auth/infrastructure/guards/auth.guard";
import { OrganizationsModule } from "../../organizations/organizations.module";
import { UsersService } from "../../users/application/services/users.service";
import { UsersModule } from "../../users/users.module";

describe("TourStatesController", () => {
  let app: INestApplication;
  const betterAuthHelper = new BetterAuthHelper();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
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
    betterAuthHelper.init(moduleRef.get(UsersService), moduleRef.get<Auth>(AUTH));

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  async function signInNewUser(): Promise<string> {
    const { user } = await betterAuthHelper.createUser();
    return betterAuthHelper.signAsUser(user.id);
  }

  function getTours(cookie: string) {
    return request(app.getHttpServer()).get("/users/me/tours").set("Cookie", cookie);
  }

  function putTour(cookie: string, body: object, tour = "first-passport") {
    return request(app.getHttpServer())
      .put(`/users/me/tours/${tour}`)
      .set("Cookie", cookie)
      .send(body);
  }

  it("has no state for a tour the user has not started", async () => {
    const response = await getTours(await signInNewUser());

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("keeps a finished tour for the user, and for nobody else", async () => {
    const cookie = await signInNewUser();
    const done = { tour: "first-passport", status: "done", version: 1 };

    const response = await putTour(cookie, { status: "done", version: 1 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(done);
    expect((await getTours(cookie)).body).toEqual([done]);
    expect((await getTours(await signInNewUser())).body).toEqual([]);
  });

  it("replaces the state with that of a newer version and ignores an older one", async () => {
    const cookie = await signInNewUser();
    await putTour(cookie, { status: "done", version: 1 });

    await putTour(cookie, { status: "done", version: 3 });
    const fromOldTab = await putTour(cookie, { status: "done", version: 2 });

    const newest = { tour: "first-passport", status: "done", version: 3 };
    expect(fromOldTab.status).toBe(200);
    expect(fromOldTab.body).toEqual(newest);
    expect((await getTours(cookie)).body).toEqual([newest]);
  });

  it("keeps one state when several tabs save it at once", async () => {
    const cookie = await signInNewUser();

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => putTour(cookie, { status: "done", version: 1 })),
    );

    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    expect((await getTours(cookie)).body).toHaveLength(1);
  });

  it.each([
    ["an unknown tour", { status: "done", version: 1 }, "no-such-tour"],
    ["an unknown status", { status: "skipped", version: 1 }, "first-passport"],
    ["a version below 1", { status: "done", version: 0 }, "first-passport"],
  ])("refuses %s", async (_case, body, tour) => {
    const response = await putTour(await signInNewUser(), body, tour);

    expect(response.status).toBe(400);
    expect(response.body).toEqual(schemaValidationError());
  });

  it("refuses a visitor who is not signed in", async () => {
    expect((await request(app.getHttpServer()).get("/users/me/tours")).status).toBe(403);
    const put = await request(app.getHttpServer())
      .put("/users/me/tours/first-passport")
      .send({ status: "done", version: 1 });
    expect(put.status).toBe(403);
  });
});
