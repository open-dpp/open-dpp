import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { INestApplication, StandardSchemaValidationPipe } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { EnvModule, EnvService } from "@open-dpp/env";
import { Auth } from "better-auth";
import request from "supertest";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import { getApp, schemaValidationError } from "../../../test/utils.for.test";
import { Environment } from "../../aas/domain/environment";
import { generateMongoConfig } from "../../database/config";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../digital-product-document/domain/digital-product-document-status";
import { EmailService } from "../../email/email.service";
import { AuthModule } from "../../identity/auth/auth.module";
import { AUTH } from "../../identity/auth/auth.provider";
import { AuthGuard } from "../../identity/auth/infrastructure/guards/auth.guard";
import { OrganizationsModule } from "../../identity/organizations/organizations.module";
import { UsersService } from "../../identity/users/application/services/users.service";
import { UsersModule } from "../../identity/users/users.module";
import { Passport } from "../../passports/domain/passport";
import { PassportRepository } from "../../passports/infrastructure/passport.repository";
import { PassportDoc, PassportSchema } from "../../passports/infrastructure/passport.schema";
import { PassportsModule } from "../../passports/passports.module";
import { Permalink } from "../../permalink/domain/permalink";
import { PermalinkRepository } from "../../permalink/infrastructure/permalink.repository";
import { PermalinkModule } from "../../permalink/permalink.module";
import { PresentationConfiguration } from "../../presentation-configurations/domain/presentation-configuration";
import { PresentationConfigurationRepository } from "../../presentation-configurations/infrastructure/presentation-configuration.repository";
import { UniqueProductIdentifierRepository } from "../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import {
  UniqueProductIdentifierDoc,
  UniqueProductIdentifierSchema,
} from "../../unique-product-identifier/infrastructure/unique-product-identifier.schema";
import { AnalyticsModule } from "../analytics.module";
import { MeasurementType, PassportMetric } from "../domain/passport-metric";
import { TimePeriod } from "../domain/time-period";
import { PassportMetricService } from "../infrastructure/passport-metric.service";
import { PassportMetricController } from "./passport-metric.controller";

describe("passportMetricController", () => {
  let app: INestApplication;
  let passportRepository: PassportRepository;
  let passportMetricService: PassportMetricService;
  let module: TestingModule;
  let uniqueProductIdentifierRepository: UniqueProductIdentifierRepository;

  const betterAuthHelper = new BetterAuthHelper();

  beforeAll(async () => {
    module = await Test.createTestingModule({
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
        MongooseModule.forFeature([
          {
            name: UniqueProductIdentifierDoc.name,
            schema: UniqueProductIdentifierSchema,
          },
          {
            name: PassportDoc.name,
            schema: PassportSchema,
          },
        ]),
        PassportsModule,
        AnalyticsModule,
        AuthModule,
        OrganizationsModule,
        UsersModule,
        PermalinkModule,
      ],
      providers: [
        UniqueProductIdentifierRepository,
        {
          provide: APP_GUARD,
          useClass: AuthGuard,
        },
      ],
      controllers: [PassportMetricController],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();

    passportMetricService = module.get<PassportMetricService>(PassportMetricService);
    passportRepository = module.get<PassportRepository>(PassportRepository);
    uniqueProductIdentifierRepository = module.get<UniqueProductIdentifierRepository>(
      UniqueProductIdentifierRepository,
    );
    betterAuthHelper.init(module.get<UsersService>(UsersService), module.get<Auth>(AUTH));

    app = module.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();

    const user1data = await betterAuthHelper.createUser();
    await betterAuthHelper.createOrganization(user1data?.user.id as string);
    const user2data = await betterAuthHelper.createUser();
    await betterAuthHelper.createOrganization(user2data?.user.id as string);

    await passportMetricService.findOne(
      {
        passportId: randomUUID(),
        type: MeasurementType.PAGE_VIEWS,
        templateId: randomUUID(),
        organizationId: randomUUID(),
      },
      new Date(),
    );
  });

  it("/POST should create page view metric", async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const passport = Passport.create({
      templateId: randomUUID(),
      organizationId: org.id,
      environment: Environment.create({}),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Published,
      }),
    });
    const uniqueProductIdentifier = passport.createUniqueProductIdentifier();
    await uniqueProductIdentifierRepository.save(uniqueProductIdentifier);
    await passportRepository.save(passport);

    const presentationConfig = PresentationConfiguration.createForPassport({
      organizationId: org.id,
      referenceId: passport.id,
    });
    const presentationConfigurationRepository = module.get(PresentationConfigurationRepository);
    await presentationConfigurationRepository.save(presentationConfig);

    const permalink = Permalink.create({
      passportId: passport.id,
      presentationConfigurationId: presentationConfig.id,
    });
    const permalinkRepository = module.get(PermalinkRepository);
    await permalinkRepository.save(permalink);

    const page = "http://example.com/page";
    const response: { status: number; body: { id: string } } = await request(getApp(app))
      .post(`/passport-metrics/page-views`)
      .set("Cookie", userCookie)
      .send({
        page,
        permalink: permalink.id,
      });
    expect(response.status).toEqual(201);
    const passportMetric = await passportMetricService.findByIdOrFail(response.body.id);
    expect(passportMetric.source).toEqual({
      organizationId: passport.getOrganizationId(),
      templateId: passport.templateId,
      passportId: passport.id,
      type: MeasurementType.PAGE_VIEWS,
    });
    expect(passportMetric.values).toEqual([
      { key: page, row: null, value: 1 },
      { key: "http://example.com", row: null, value: 1 },
    ]);
  });

  it("/POST rejects a page view without a page with 400", async () => {
    const { userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const response = await request(getApp(app))
      .post(`/passport-metrics/page-views`)
      .set("Cookie", userCookie)
      .send({ permalink: randomUUID() });
    expect(response.status).toEqual(400);
    expect(response.body).toEqual(schemaValidationError([expect.stringMatching(/^page: /)]));
  });

  it(`/GET passport metrics`, async () => {
    const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const templateId = randomUUID();
    const date1 = new Date("2025-01-01T13:00:00Z");
    const date2 = new Date("2025-01-01T14:00:00Z");
    const source = {
      templateId,
      organizationId: org.id,
      passportId: randomUUID(),
    };
    const page = "http://example.com/page1";
    const pageView1 = PassportMetric.createPageView({
      source,
      page,
      date: date1,
    });
    const pageView2 = PassportMetric.createPageView({
      source,
      page,
      date: date2,
    });

    await passportMetricService.create(pageView1);
    await passportMetricService.create(pageView2);

    const response = await request(getApp(app))
      .get(
        `/passport-metrics?templateId=${templateId}&passportId=${source.passportId}&startDate=2025-01-01T00:00:00Z&endDate=2025-03-01T00:00:00Z&type=${MeasurementType.PAGE_VIEWS}&valueKey=http://example.com/page1&period=${TimePeriod.MONTH}`,
      )
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send();

    expect(response.status).toEqual(200);
    expect(response.body).toEqual([
      {
        datetime: "2025-01-01T00:00:00.000Z",
        sum: 2,
      },
      {
        datetime: "2025-02-01T00:00:00.000Z",
        sum: 0,
      },
      {
        datetime: "2025-03-01T00:00:00.000Z",
        sum: 0,
      },
    ]);
  });
  //
  it(`/GET passport returns metric results with sum value equal to zero if template is not part of organization`, async () => {
    const { org } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { org: org2, userCookie: user2Cookie } =
      await betterAuthHelper.createOrganizationAndUserWithCookie();
    const templateId = randomUUID();
    const date = new Date("2025-01-01T13:00:00Z");
    const source = {
      templateId,
      organizationId: org.id,
      passportId: randomUUID(),
    };

    const page = "http://example.com/page1";
    const pageView = PassportMetric.createPageView({
      source,
      page,
      date,
    });

    await passportMetricService.create(pageView);
    const response = await request(getApp(app))
      .get(
        `/passport-metrics?templateId=${templateId}&passportId=${source.passportId}&startDate=2025-01-01T00:00:00Z&endDate=2025-02-01T00:00:00Z&type=${MeasurementType.PAGE_VIEWS}&valueKey=http://example.com/page1&period=${TimePeriod.MONTH}`,
      )
      .set("Cookie", user2Cookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org2.id)
      .send();
    expect(response.status).toEqual(200);
    expect(response.body).toEqual([
      {
        datetime: "2025-01-01T00:00:00.000Z",
        sum: 0,
      },
      {
        datetime: "2025-02-01T00:00:00.000Z",
        sum: 0,
      },
    ]);
  });

  it(`/GET passport metrics fails if user is not member of organization`, async () => {
    const { userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const { org: org2 } = await betterAuthHelper.createOrganizationAndUserWithCookie();
    const response = await request(getApp(app))
      .get(
        `/passport-metrics?templateId=${randomUUID()}&modelId=${randomUUID()}&startDate=2025-01-01T12:00:00Z&endDate=2025-01-01T13:00:00Z&type=${MeasurementType.PAGE_VIEWS}&valueKey=http://example.com/page1&period=${TimePeriod.MONTH}`,
      )
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org2.id)
      .send();
    expect(response.status).toEqual(403);
  });

  afterAll(async () => {
    await module.close();
    await app.close();
  });
});
