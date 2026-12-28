import { INestApplication, StandardSchemaValidationPipe, VersioningType } from "@nestjs/common";
import type { Auth } from "better-auth";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, vi } from "vitest";
import { ModuleMetadata } from "@nestjs/common/interfaces/modules/module-metadata.interface";
import { APP_GUARD } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { MongooseModule } from "@nestjs/mongoose";
import type { ModelDefinition } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import {
  AasSubmodelElements,
  AllApiVersions,
  AssetAdministrationShellPaginationResponseDtoSchema,
  AssetKind,
  DataTypeDef,
  KeyTypes,
  MemberRoleDto,
  PermissionKind,
  Permissions,
  ReferenceTypes,
  SubmodelElementSchema,
  SubmodelJsonSchema,
  SubmodelPaginationResponseDtoSchema,
  SubmodelResponseDto,
  UserRoleDto,
} from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import {
  ConflictErrorFilter,
  ForbiddenExceptionFilter,
  NotFoundExceptionFilter,
  NotFoundInDatabaseExceptionFilter,
  ValueErrorFilter,
} from "@open-dpp/exception";
import {
  aasPlainFactory,
  allPermissionsPlainAllow,
  propertyInputPlainFactory,
  securityPlainFactory,
  SecurityPlainTransientParams,
  submodelBillOfMaterialPlainFactory,
  submodelCarbonFootprintPlainFactory,
  submodelDesignOfProductPlainFactory,
} from "@open-dpp/testing";
import request from "supertest";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import { generateMongoConfig } from "../../database/config";
import { EmailService } from "../../email/email.service";

import { AuthModule } from "../../identity/auth/auth.module";
import { AUTH } from "../../identity/auth/auth.provider";
import { AuthGuard } from "../../identity/auth/infrastructure/guards/auth.guard";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { OrganizationsModule } from "../../identity/organizations/organizations.module";

import { UsersService } from "../../identity/users/application/services/users.service";

import { UsersModule } from "../../identity/users/users.module";
import { MediaModule } from "../../media/media.module";
import { UniqueProductIdentifierRepository } from "../../unique-product-identifier/infrastructure/unique-product-identifier.repository";

import {
  UniqueProductIdentifierDoc,
  UniqueProductIdentifierSchema,
} from "../../unique-product-identifier/infrastructure/unique-product-identifier.schema";
import { AasModule } from "../aas.module";
import { AssetAdministrationShell } from "../domain/asset-adminstration-shell";
import { AssetInformation } from "../domain/asset-information";
import { IdShortPath } from "../domain/common/id-short-path";
import { Key } from "../domain/common/key";
import { LanguageText } from "../domain/common/language-text";
import { Reference } from "../domain/common/reference";
import { IDigitalProductDocument } from "../../digital-product-document/domain/digital-product-document";
import { IPersistable } from "../domain/persistable";
import { AasAbility } from "../domain/security/aas-ability";
import { Permission } from "../domain/security/permission";
import { Security } from "../domain/security/security";
import { SubjectAttributes } from "../domain/security/subject-attributes";
import { Property } from "../domain/submodel-base/property";
import { Submodel, submodelToReference } from "../domain/submodel-base/submodel";
import { SubmodelElementCollection } from "../domain/submodel-base/submodel-element-collection";
import { SubmodelElementList } from "../domain/submodel-base/submodel-element-list";
import { MultiLanguageProperty } from "../domain/submodel-base/multi-language-property";
import { TableExtension } from "../domain/submodel-base/table/table-extension";
import { AasRepository } from "../infrastructure/aas.repository";
import { ConceptDescriptionRepository } from "../infrastructure/concept-description.repository";
import {
  AssetAdministrationShellDoc,
  AssetAdministrationShellSchema,
} from "../infrastructure/schemas/asset-administration-shell.schema";
import { SubmodelDoc, SubmodelSchema } from "../infrastructure/schemas/submodel.schema";
import { SubmodelRepository } from "../infrastructure/submodel.repository";
import { ActivityHistoryModule } from "../../activity-history/activity-history.module";
import { ActivityRepository } from "../../activity-history/infrastructure/activity.repository";
import { SubmodelElementModifiedActivity } from "../../activity-history/domain/activities/submodel-element-modified.activity";
import { ActivityTypes } from "../../activity-history/domain/activities/activity-types";
import { ChangeTracker } from "../../activity-history/domain/change-tracker";
import { DisplayNameChanged } from "../../activity-history/domain/change-events/language-text-collection-changed";
import { HttpStatusCode } from "axios";

export function createAasTestContext<T>(
  basePathV1: string,
  basePathV2: string,
  metadataTestingModule: ModuleMetadata,
  mongooseModels: ModelDefinition[],
  EntityRepositoryClass: new (...args: any[]) => T,
  subject: SubjectAttributes,
) {
  let app: INestApplication;
  let dppIdentifiableRepository: T;
  let submodelRepository: SubmodelRepository;
  let aasRepository: AasRepository;
  let moduleRef: TestingModule;
  let uniqueProductIdentifierRepository: UniqueProductIdentifierRepository;
  let activityRepository: ActivityRepository;

  const betterAuthHelper = new BetterAuthHelper();
  let aas: AssetAdministrationShell;
  let submodels: Submodel[];
  let user1data: any;
  let orga1: any;
  let ability: AasAbility;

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
        MongooseModule.forFeature([
          { name: AssetAdministrationShellDoc.name, schema: AssetAdministrationShellSchema },
          { name: SubmodelDoc.name, schema: SubmodelSchema },
          {
            name: UniqueProductIdentifierDoc.name,
            schema: UniqueProductIdentifierSchema,
          },
          ...mongooseModels,
        ]),
        ActivityHistoryModule,
        AasModule,
        AuthModule,
        OrganizationsModule,
        UsersModule,
        MediaModule,
        ...(metadataTestingModule.imports || []),
      ],
      providers: [
        AasRepository,
        SubmodelRepository,
        ConceptDescriptionRepository,
        UniqueProductIdentifierRepository,
        {
          provide: APP_GUARD,
          useClass: AuthGuard,
        },
        ...(metadataTestingModule.providers || []),
      ],
      controllers: [...(metadataTestingModule.controllers || [])],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();

    const userService = moduleRef.get<UsersService>(UsersService);
    betterAuthHelper.init(userService, moduleRef.get<Auth>(AUTH));

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(
      new NotFoundInDatabaseExceptionFilter(),
      new NotFoundExceptionFilter(),
      new ValueErrorFilter(),
      new ForbiddenExceptionFilter(),
      new ConflictErrorFilter(),
    );
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: AllApiVersions,
    });
    await app.init();

    dppIdentifiableRepository = moduleRef.get<T>(EntityRepositoryClass);
    aasRepository = moduleRef.get<AasRepository>(AasRepository);
    submodelRepository = moduleRef.get<SubmodelRepository>(SubmodelRepository);
    uniqueProductIdentifierRepository = moduleRef.get<UniqueProductIdentifierRepository>(
      UniqueProductIdentifierRepository,
    );
    activityRepository = moduleRef.get<ActivityRepository>(ActivityRepository);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel1 = Submodel.fromPlain(
      submodelDesignOfProductPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodel2 = Submodel.fromPlain(
      submodelCarbonFootprintPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    user1data = await betterAuthHelper.createUser({ role: subject.userRole });
    if (subject.memberRole === MemberRole.OWNER) {
      orga1 = await betterAuthHelper.createOrganization(user1data?.user.id as string);
    }

    const security = Security.create({});
    [
      IdShortPath.create({ path: submodel1.idShort }),
      IdShortPath.create({ path: submodel2.idShort }),
      IdShortPath.create({ path: submodelBillOfMaterialPlainFactory.build().idShort! }),
      IdShortPath.create({ path: "toDelete" }),
    ].forEach((idShortPath) => {
      security.addPolicy(subject, idShortPath, [
        Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
        Permission.create({ permission: Permissions.Edit, kindOfPermission: PermissionKind.Allow }),
        Permission.create({
          permission: Permissions.Delete,
          kindOfPermission: PermissionKind.Allow,
        }),
        Permission.create({
          permission: Permissions.Create,
          kindOfPermission: PermissionKind.Allow,
        }),
      ]);
    });

    ability = security.defineAbilityForSubject(subject, user1data.user.id);

    // { userRole: user, memberRole: owner }
    aas = AssetAdministrationShell.fromPlain(
      aasPlainFactory.build({ security: security.toPlain() }, { transient: { iriDomain } }),
    );

    submodels = [submodel1, submodel2];
    await aasRepository.save(aas);
    for (const s of submodels) {
      await submodelRepository.save(s);
    }
  });

  type CreateEntity = (orgaId?: string) => Promise<IPersistable & IDigitalProductDocument>;
  type SaveEntity = (entity: any) => Promise<IPersistable & IDigitalProductDocument>;

  async function getOrganizationAndUserWithCookie() {
    return orga1
      ? await betterAuthHelper.getOrganizationAndUserWithCookie(orga1.id, user1data.user.id)
      : { ...(await betterAuthHelper.getUserWithCookie(user1data.user.id)), org: undefined };
  }

  async function addPolicy(
    subject: SubjectAttributes,
    object: IdShortPath,
    permissions: Permission[],
  ) {
    if (!aas.security.hasPolicy(subject, object, permissions)) {
      aas.security.addPolicy(subject, object, permissions);
    }
    await aasRepository.save(aas);
  }

  async function createSubmodelWithReferenceElement(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const submodel = Submodel.create({
      idShort: "testSubmodel",
      submodelElements: [
        Property.create({
          idShort: "link",
          valueType: DataTypeDef.AnyUri,
          value: "https://example.com",
        }),
      ],
    });
    return await createSubmodel(submodel, createEntity, saveEntity);
  }

  async function createSubmodel(
    submodel: Submodel,
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();

    const passport = await createEntity(org!.id);
    await addPolicy(
      subject,
      IdShortPath.create({ path: submodel.idShort }),
      allPermissionsPlainAllow.map(Permission.fromPlain),
    );
    passport.getEnvironment().addSubmodel(submodel);
    await submodelRepository.save(submodel);
    await saveEntity(passport);
    return { org, userCookie, passport, submodel };
  }

  async function assertGetSubmodelByIdV1(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, passport, submodel } = await createSubmodelWithReferenceElement(
      createEntity,
      saveEntity,
    );

    const responseV1 = await request(app.getHttpServer())
      .get(`${basePathV1}/${passport.id}/submodels/${submodel.id}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id);

    expect(responseV1.status).toEqual(200);
    expect(responseV1.body.submodelElements[0].modelType).toEqual(KeyTypes.ReferenceElement);
    expect(responseV1.body.submodelElements[0].value.keys[0].value).toEqual("https://example.com");
  }

  async function assertGetSubmodelElementsV1(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, passport, submodel } = await createSubmodelWithReferenceElement(
      createEntity,
      saveEntity,
    );

    const responseV1 = await request(app.getHttpServer())
      .get(`${basePathV1}/${passport.id}/submodels/${submodel.id}/submodel-elements`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id);

    expect(responseV1.status).toEqual(200);
    const submodelElements = responseV1.body.result;
    expect(submodelElements[0].modelType).toEqual(KeyTypes.ReferenceElement);
    expect(submodelElements[0].value.keys[0].value).toEqual("https://example.com");
  }

  async function assertGetSubmodelsV1(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, passport, submodel } = await createSubmodelWithReferenceElement(
      createEntity,
      saveEntity,
    );

    const responseV1 = await request(app.getHttpServer())
      .get(`${basePathV1}/${passport.id}/submodels`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id);

    expect(responseV1.status).toEqual(200);
    const submodelWithLink = responseV1.body.result.find(
      (s: SubmodelResponseDto) => s.id === submodel.id,
    )!;
    expect(submodelWithLink.submodelElements[0].modelType).toEqual(KeyTypes.ReferenceElement);
    expect(submodelWithLink.submodelElements[0].value.keys[0].value).toEqual("https://example.com");
  }

  async function assertGetSubmodelValueV1(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, passport, submodel } = await createSubmodelWithReferenceElement(
      createEntity,
      saveEntity,
    );

    const responseV1 = await request(app.getHttpServer())
      .get(`${basePathV1}/${passport.id}/submodels/${submodel.id}/$value`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id);

    expect(responseV1.status).toEqual(200);
    expect(responseV1.body.link.keys[0].value).toEqual("https://example.com");
  }

  function createReferenceElementRequestDto() {
    return {
      modelType: KeyTypes.ReferenceElement,
      idShort: "link",
      value: {
        type: ReferenceTypes.ExternalReference,
        keys: [
          {
            type: KeyTypes.GlobalReference,
            value: "https://example.com",
          },
        ],
      },
    };
  }

  async function assertPostSubmodelV1(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const passport = await createEntity(org!.id);
    const refElement = createReferenceElementRequestDto();
    const body = {
      idShort: "testSubmodel",
      submodelElements: [refElement],
    };

    const responseV1 = await request(app.getHttpServer())
      .post(`${basePathV1}/${passport.id}/submodels`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(body);

    expect(responseV1.status).toEqual(HttpStatusCode.Created);
    expect(responseV1.body.submodelElements).toContainEqual(expect.objectContaining(refElement));
  }
  async function assertPostSubmodelElementV1(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, passport, submodel } = await createSubmodel(
      Submodel.create({ idShort: "testSubmodel" }),
      createEntity,
      saveEntity,
    );
    const refElement = createReferenceElementRequestDto();

    const responseV1 = await request(app.getHttpServer())
      .post(`${basePathV1}/${passport.id}/submodels/${submodel.id}/submodel-elements`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(refElement);

    expect(responseV1.status).toEqual(HttpStatusCode.Created);
    expect(responseV1.body).toMatchObject(refElement);
  }

  async function assertPostSubmodelElementAtIdShortPathV1(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const { org, userCookie, passport, submodel } = await createSubmodel(
      Submodel.create({
        idShort: "testSubmodel",
        submodelElements: [SubmodelElementCollection.create({ idShort: "subSection" })],
      }),
      createEntity,
      saveEntity,
    );
    const refElement = createReferenceElementRequestDto();

    const responseV1 = await request(app.getHttpServer())
      .post(`${basePathV1}/${passport.id}/submodels/${submodel.id}/submodel-elements/subSection`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(refElement);

    expect(responseV1.status).toEqual(HttpStatusCode.Created);
    expect(responseV1.body).toMatchObject(refElement);
  }

  async function assertGetSubmodelElementByIdV1(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const { org, userCookie, passport, submodel } = await createSubmodelWithReferenceElement(
      createEntity,
      saveEntity,
    );

    const responseV1 = await request(app.getHttpServer())
      .get(`${basePathV1}/${passport.id}/submodels/${submodel.id}/submodel-elements/link`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id);

    expect(responseV1.status).toEqual(200);
    expect(responseV1.body.modelType).toEqual(KeyTypes.ReferenceElement);
    expect(responseV1.body.value.keys[0].value).toEqual("https://example.com");
  }

  async function assertGetSubmodelElementValueV1(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const { org, userCookie, passport, submodel } = await createSubmodelWithReferenceElement(
      createEntity,
      saveEntity,
    );

    const responseV1 = await request(app.getHttpServer())
      .get(`${basePathV1}/${passport.id}/submodels/${submodel.id}/submodel-elements/link/$value`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id);

    expect(responseV1.status).toEqual(200);
    expect(responseV1.body.keys[0].value).toEqual("https://example.com");
  }

  async function assertGetShells(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const passport = await createEntity(org?.id);

    const req = request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}/shells?limit=1`)
      .set("Cookie", userCookie);

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }
    const response = await req.send();
    expect(response.status).toEqual(200);
    expect(response.body.paging_metadata.cursor).toEqual(aas.id);
    expect(response.body.result).toEqual(
      AssetAdministrationShellPaginationResponseDtoSchema.shape.result.parse([
        aas.toPlain({ ability }),
      ]),
    );
  }

  async function assertModifyShell(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const newAas = AssetAdministrationShell.create({
      assetInformation: AssetInformation.create({ assetKind: AssetKind.Instance }),
    });
    const submodel = Submodel.create({ idShort: "section1" });
    await submodelRepository.save(submodel);
    newAas.addSubmodelReference(submodelToReference(submodel));

    await aasRepository.save(newAas);
    entity.getEnvironment().addAssetAdministrationShell(newAas);
    entity.getEnvironment().addSubmodel(submodel);
    await saveEntity(entity);

    const transientParams: SecurityPlainTransientParams = {
      policies: [
        {
          subject: {
            userRole: UserRoleDto.USER,
            memberRole: MemberRoleDto.MEMBER,
          },
          object: { idShortPath: "section1" },
          permissions: [
            {
              permission: Permissions.Read,
              kindOfPermission: PermissionKind.Allow,
            },
            {
              permission: Permissions.Create,
              kindOfPermission: PermissionKind.Allow,
            },
            {
              permission: Permissions.Edit,
              kindOfPermission: PermissionKind.Allow,
            },
          ],
        },
      ],
    };

    const newDisplayName = [{ language: "en", text: "MyAAS" }];

    const body = {
      displayName: newDisplayName,
      security: securityPlainFactory.build(undefined, { transient: transientParams }),
    };
    const response = await request(app.getHttpServer())
      .patch(`${basePathV2}/${entity.id}/shells/${btoa(newAas.id)}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(body);
    expect(response.status).toEqual(200);
    expect(response.body.displayName).toEqual(newDisplayName);
    const found = await aasRepository.findOneOrFail(newAas.id);
    expect(found.displayName).toEqual(newDisplayName.map(LanguageText.fromPlain));
    expect(found.security).toEqual(Security.fromPlain(body.security));
  }

  async function assertDeletePolicy(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const passport = await createEntity(org?.id);
    const user = SubjectAttributes.create({ userRole: UserRoleDto.USER });
    aas.security.addPolicy(user, IdShortPath.create({ path: "section1" }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
    ]);
    await aasRepository.save(aas);
    const body = {
      subject: user.toPlain(),
      object: "section1",
    };
    const response = await request(app.getHttpServer())
      .delete(`${basePathV2}/${passport.id}/security/policies`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(body);

    expect(response.status).toEqual(204);
    const foundAas = await aasRepository.findOneOrFail(aas.id);
    expect(foundAas.security.findPoliciesBySubject(user)).toEqual([]);
  }

  async function assertGetSubmodels(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const passport = await createEntity(org?.id);

    const req = request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}/submodels?limit=2`)
      .set("Cookie", userCookie);

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }
    const response = await req.send();
    expect(response.status).toEqual(200);
    expect(response.body.paging_metadata.cursor).toEqual(submodels[1].id);
    expect(response.body.result).toEqual(
      SubmodelPaginationResponseDtoSchema.shape.result.parse(submodels.map((s) => s.toPlain())),
    );
  }

  async function assertGetSubmodelById(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const passport = await createEntity(org?.id);

    const req = request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}/submodels/${btoa(submodels[1].id)}`)
      .set("Cookie", userCookie);

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }

    const response = await req.send();
    expect(response.status).toEqual(200);
    expect(response.body).toEqual(SubmodelJsonSchema.parse(submodels[1].toPlain()));
  }

  async function assertPostSubmodel(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const passport = await createEntity(org?.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;
    const submodelJson = submodelBillOfMaterialPlainFactory.build(undefined, {
      transient: { iriDomain },
    });

    const req = request(app.getHttpServer())
      .post(`${basePathV2}/${passport.id}/submodels`)
      .set("Cookie", userCookie);

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }

    const response = await req.send(submodelJson);

    expect(response.status).toEqual(201);
    const foundSubmodel = await submodelRepository.findOneOrFail(response.body.id);
    expect(response.body).toEqual(SubmodelJsonSchema.parse(foundSubmodel.toPlain()));
  }

  async function assertGetSubmodelElements(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org?.id);
    const req = request(app.getHttpServer())
      .get(`${basePathV2}/${entity.id}/submodels/${btoa(submodels[1].id)}/submodel-elements`)
      .set("Cookie", userCookie);

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }
    const response = await req.send();

    expect(response.status).toEqual(200);
    expect(response.body.paging_metadata.cursor).toEqual(
      submodels[1].getSubmodelElements()[submodels[1].getSubmodelElements().length - 1].idShort,
    );
    expect(response.body.result).toEqual(
      SubmodelElementSchema.array().parse(
        submodels[1].getSubmodelElements().map((s) => s.toPlain()),
      ),
    );
  }

  async function assertPostSubmodelElement(createEntity: CreateEntity) {
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const entity = await createEntity(org.id);
    const submodelElementJson = propertyInputPlainFactory.build();

    const response = await request(app.getHttpServer())
      .post(`${basePathV2}/${entity.id}/submodels/${btoa(submodels[1].id)}/submodel-elements`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send(submodelElementJson);

    expect(response.status).toEqual(201);
    const foundSubmodelElement = await submodelRepository.findOneOrFail(submodels[1].id);
    expect(response.body).toEqual(
      SubmodelElementSchema.parse(
        foundSubmodelElement
          .findSubmodelElementOrFail(IdShortPath.create({ path: submodelElementJson.idShort }))
          .toPlain(),
      ),
    );
  }

  async function assertGetSubmodelElementById(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org?.id);
    const req = request(app.getHttpServer())
      .get(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodels[0].id)}/submodel-elements/Design_V01.Author.AuthorName`,
      )
      .set("Cookie", userCookie);

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }

    const response = await req.send();

    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      modelType: "Property",
      category: null,
      description: [],
      displayName: [],
      embeddedDataSpecifications: [],
      extensions: [],
      supplementalSemanticIds: [],
      qualifiers: [],
      semanticId: {
        keys: [
          {
            type: "GlobalReference",
            value: "AuthorName",
          },
        ],
        referredSemanticId: null,
        type: "ExternalReference",
      },
      value: "Fabrikvordenker:in ER28-0652",
      valueId: null,
      valueType: "String",
      idShort: "AuthorName",
    });
  }

  async function assertPostSubmodelElementAtIdShortPath(createEntity: CreateEntity) {
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const entity = await createEntity(org.id);
    const submodelElementJson = propertyInputPlainFactory.build();

    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodels[0].id)}/submodel-elements/Design_V01.Author`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send(submodelElementJson);
    expect(response.status).toEqual(201);
    const foundSubmodelElement = await submodelRepository.findOneOrFail(submodels[0].id);
    expect(response.body).toEqual(
      SubmodelElementSchema.parse(
        foundSubmodelElement
          .findSubmodelElementOrFail(
            IdShortPath.create({ path: `Design_V01.Author.${submodelElementJson.idShort}` }),
          )
          .toPlain(),
      ),
    );
  }

  async function assertMoveSubmodelElement(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;
    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const prop1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "prop1" }));
    const sub1 = SubmodelElementCollection.create({ idShort: "sub1", value: [prop1] });
    const sectionA = SubmodelElementCollection.create({ idShort: "sectionA", value: [sub1] });
    const sectionB = SubmodelElementCollection.create({ idShort: "sectionB" });
    submodel.addSubmodelElement(sectionA, { ability });
    submodel.addSubmodelElement(sectionB, { ability });
    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/sectionA.sub1/move`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send({ targetParentIdShortPath: "sectionB" });
    expect(response.status).toEqual(201);
    expect(response.body.idShort).toEqual("sub1");

    const foundSubmodel = await submodelRepository.findOneOrFail(submodel.id);
    const foundSectionA = foundSubmodel.findSubmodelElementOrFail(
      IdShortPath.create({ path: "sectionA" }),
    );
    const foundSectionB = foundSubmodel.findSubmodelElementOrFail(
      IdShortPath.create({ path: "sectionB" }),
    );
    expect(foundSectionA.getSubmodelElements()).toEqual([]);
    expect(foundSectionB.getSubmodelElements().map((e) => e.idShort)).toEqual(["sub1"]);
    expect(
      foundSubmodel.findSubmodelElementOrFail(IdShortPath.create({ path: "sectionB.sub1.prop1" })),
    ).toBeDefined();

    // An explicit null targets the Submodel root itself — distinct from
    // omitting targetParentIdShortPath entirely, which keeps the current parent.
    const rootResponse = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/sectionB.sub1/move`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send({ targetParentIdShortPath: null });
    expect(rootResponse.status).toEqual(201);
    expect(rootResponse.body.idShort).toEqual("sub1");

    const submodelAfterRootMove = await submodelRepository.findOneOrFail(submodel.id);
    expect(
      submodelAfterRootMove.findSubmodelElementOrFail(IdShortPath.create({ path: "sub1" })),
    ).toBeDefined();
    expect(
      submodelAfterRootMove
        .findSubmodelElementOrFail(IdShortPath.create({ path: "sectionB" }))
        .getSubmodelElements(),
    ).toEqual([]);

    // A datafield can never become a direct child of a table (its rows are
    // SubmodelElementCollections) — this must be rejected as a 400, not a 500.
    const table = SubmodelElementList.create({
      idShort: "table1",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    submodelAfterRootMove.addSubmodelElement(table, { ability });
    await submodelRepository.save(submodelAfterRootMove);

    const rejectedResponse = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/sub1.prop1/move`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send({ targetParentIdShortPath: "table1" });
    expect(rejectedResponse.status).toEqual(400);

    const submodelAfterRejectedMove = await submodelRepository.findOneOrFail(submodel.id);
    expect(
      submodelAfterRejectedMove.findSubmodelElementOrFail(IdShortPath.create({ path: "table1" })),
    ).toBeDefined();
    expect(
      submodelAfterRejectedMove
        .findSubmodelElementOrFail(IdShortPath.create({ path: "table1" }))
        .getSubmodelElements(),
    ).toEqual([]);
    expect(
      submodelAfterRejectedMove.findSubmodelElementOrFail(
        IdShortPath.create({ path: "sub1.prop1" }),
      ),
    ).toBeDefined();
  }

  async function assertGetSubmodelValue(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org?.id);
    const req = request(app.getHttpServer())
      .get(`${basePathV2}/${entity.id}/submodels/${btoa(submodels[1].id)}/$value`)
      .set("Cookie", userCookie)
      .send();

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }

    const response = await req.send();

    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      ProductCarbonFootprint_A1A3: {
        PCFCO2eq: "2.6300",
        PCFCalculationMethod: "GHG Protocol",
        PCFFactSheet: "http://pdf.shells.smartfactory.de/PCF_FactSheet/Truck_printed.pdf",
        PCFGoodsAddressHandover: {
          CityTown: "Kaiserslautern",
          Country: "Germany",
          HouseNumber: "122",
          Latitude: "49.428006",
          Longitude: "7.751222",
          Street: "Trippstadter Strasse",
          ZipCode: "67663",
        },
        PCFLifeCyclePhase: "A1-A3",
        PCFQuantityOfMeasureForCalculation: "1",
        PCFReferenceValueForCalculation: "piece",
        PublicationDate: "2025-03-31",
      },
      ProductCarbonFootprint_A4: {
        PCFCO2eq: "2.0000",
        PCFCalculationMethod: "GHG Protocol",
        PCFGoodsAddressHandover: {
          CityTown: "Hannover",
          Country: "Germany",
          HouseNumber: "11",
          Latitude: "52.31947731917296",
          Longitude: "9.81000507976999",
          Street: "Alte Kronsbergstraße",
          ZipCode: "30521",
        },
        PCFLifeCyclePhase: "A4",
        PCFQuantityOfMeasureForCalculation: "1",
        PCFReferenceValueForCalculation: "piece",
        PublicationDate: "2025-03-31",
      },
      ProductCarbonFootprint_B5: {
        PCFCO2eq: "4.0000",
        PCFCalculationMethod: "GHG Protocol",
        PCFGoodsAddressHandover: {
          CityTown: "Hannover",
          Country: "Germany",
          HouseNumber: "11",
          Latitude: "52.31947731917296",
          Longitude: "9.81000507976999",
          Street: "Alte Kronsbergstraße",
          ZipCode: "30521",
        },
        PCFLifeCyclePhase: "B5",
        PCFQuantityOfMeasureForCalculation: "1",
        PCFReferenceValueForCalculation: "piece",
        PublicationDate: "2025-03-31",
      },
    });
  }

  async function assertGetSubmodelElementValue(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org?.id);
    const req = request(app.getHttpServer())
      .get(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodels[1].id)}/submodel-elements/ProductCarbonFootprint_A1A3/$value`,
      )
      .set("Cookie", userCookie)
      .send();

    if (org?.id) {
      req.set(ORGANIZATION_ID_HEADER, org.id);
    }
    const response = await req.send();

    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      PCFCO2eq: "2.6300",
      PCFCalculationMethod: "GHG Protocol",
      PCFFactSheet: "http://pdf.shells.smartfactory.de/PCF_FactSheet/Truck_printed.pdf",
      PCFGoodsAddressHandover: {
        CityTown: "Kaiserslautern",
        Country: "Germany",
        HouseNumber: "122",
        Latitude: "49.428006",
        Longitude: "7.751222",
        Street: "Trippstadter Strasse",
        ZipCode: "67663",
      },
      PCFLifeCyclePhase: "A1-A3",
      PCFQuantityOfMeasureForCalculation: "1",
      PCFReferenceValueForCalculation: "piece",
      PublicationDate: "2025-03-31",
    });
  }

  async function assertModifySubmodel(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);

    await saveEntity(entity);

    const modificationBody = {
      idShort: submodel.idShort,
      displayName: [{ language: "en", text: "Bill of Materials" }],
      description: [{ language: "en", text: "A list of all products in the factory" }],
    };

    const response = await request(app.getHttpServer())
      .patch(`${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(modificationBody);
    expect(response.status).toEqual(200);
    expect({
      idShort: response.body.idShort,
      displayName: response.body.displayName,
      description: response.body.description,
    }).toEqual(modificationBody);
  }

  async function assertMoveSubmodel(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);

    const response = await request(app.getHttpServer())
      .post(`${basePathV2}/${entity.id}/submodels/${btoa(submodels[1].id)}/move`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send({ position: 0 });
    expect(response.status).toEqual(201);
    expect(response.body.id).toEqual(submodels[1].id);

    const getResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${entity.id}/submodels?limit=2`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(getResponse.status).toEqual(200);
    expect(getResponse.body.result.map((s: any) => s.id)).toEqual([
      submodels[1].id,
      submodels[0].id,
    ]);

    const activitiesResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${entity.id}/activities`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(activitiesResponse.status).toEqual(200);
    const moveActivity = activitiesResponse.body.result.find(
      (a: any) => a.header.type === "SubmodelMoved",
    );
    expect(moveActivity).toBeDefined();
    expect(moveActivity.payload.changes[0]).toMatchObject({
      type: "SubmodelMoved",
      submodelId: submodels[1].id,
      oldPosition: 1,
      position: 0,
      path: submodels[1].idShort,
    });

    // The move must also surface when the activity history is scoped to the
    // submodel's own path (e.g. the AAS editor drawer's Activity History tab) -
    // not just in the unscoped list.
    const pathFilteredResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${entity.id}/activities?path=sw:${submodels[1].idShort}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(pathFilteredResponse.status).toEqual(200);
    expect(
      pathFilteredResponse.body.result.some((a: any) => a.header.type === "SubmodelMoved"),
    ).toBe(true);
  }

  async function assertModifyValueOfSubmodel(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const submodel = Submodel.create({
      idShort: submodelBillOfMaterialPlainFactory.build().idShort!,
    });
    const property = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "Property01" }));
    submodel.addSubmodelElement(property, { ability });
    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);

    await saveEntity(entity);

    const modificationBody = {
      Property01: "value new",
    };

    const response = await request(app.getHttpServer())
      .patch(`${basePathV2}/${entity.id}/submodels/${submodel.id}/$value`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(modificationBody);
    expect(response.status).toEqual(200);
    const foundSubmodel = await submodelRepository.findOneOrFail(submodel.id);
    expect((foundSubmodel.getSubmodelElements()[0] as Property).value).toEqual("value new");
  }

  async function assertModifySubmodelElement(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const entity = await createEntity(org.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const property = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "Property01" }));
    submodel.addSubmodelElement(property, { ability });
    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const modificationBody = {
      idShort: property.idShort,
      displayName: [{ language: "en", text: "Bill of Materials" }],
      description: [{ language: "en", text: "A list of all products in the factory" }],
    };

    const response = await request(app.getHttpServer())
      .patch(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/Property01`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send(modificationBody);
    expect(response.status).toEqual(200);
    expect({
      idShort: response.body.idShort,
      displayName: response.body.displayName,
      description: response.body.description,
    }).toEqual(modificationBody);
  }

  async function assertGetActivities(createEntity: CreateEntity) {
    const { org, userCookie, user } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const date1 = new Date("2022-01-01T00:00:00.000Z");
    const date2 = new Date("2022-02-01T00:00:00.000Z");

    const activity1 = SubmodelElementModifiedActivity.create({
      digitalProductDocumentId: entity.id,
      userId: user.id,
      submodel: submodels[0].withTracking(
        ChangeTracker.fromChanges([
          DisplayNameChanged.create({
            path: IdShortPath.create({ path: `${submodels[0].idShort}.Design_V01.Author` }),
            oldValue: [],
            newValue: [LanguageText.create({ language: "en", text: "Author" })],
          }),
        ]),
      ),
      correlationId: "correlationId1",
      createdAt: date1,
    });

    const activity2 = SubmodelElementModifiedActivity.create({
      digitalProductDocumentId: entity.id,
      userId: user.id,
      submodel: submodels[0].withTracking(
        ChangeTracker.fromChanges([
          DisplayNameChanged.create({
            path: IdShortPath.create({ path: `${submodels[0].idShort}.Design_V01.Model` }),
            oldValue: [],
            newValue: [LanguageText.create({ language: "en", text: "Model" })],
          }),
        ]),
      ),
      correlationId: "correlationId1",
      createdAt: date2,
    });
    const activities = [activity1, activity2];
    await activityRepository.createMany(activities);

    const response = await request(app.getHttpServer())
      .get(`${basePathV2}/${entity.id}/activities`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(response.status).toEqual(200);
    expect(response.body.result).toEqual([activity2.toPlain(), activity1.toPlain()]);
  }

  async function assertDownloadActivities(createEntity: CreateEntity) {
    const { org, userCookie, user } = await getOrganizationAndUserWithCookie();
    const date1 = new Date("2022-01-01T00:00:00.000Z");
    const date2 = new Date("2022-02-01T00:00:00.000Z");
    const entity = await createEntity(org!.id);

    const activity1 = SubmodelElementModifiedActivity.create({
      digitalProductDocumentId: entity.id,
      userId: user.id,
      submodel: submodels[0].withTracking(
        ChangeTracker.fromChanges([
          DisplayNameChanged.create({
            path: IdShortPath.create({ path: `${submodels[0].idShort}.Design_V01.Author` }),
            oldValue: [],
            newValue: [LanguageText.create({ language: "en", text: "Author" })],
          }),
        ]),
      ),
      correlationId: "correlationId1",
      createdAt: date1,
    });

    const activity2 = SubmodelElementModifiedActivity.create({
      digitalProductDocumentId: entity.id,
      userId: user.id,
      submodel: submodels[0].withTracking(
        ChangeTracker.fromChanges([
          DisplayNameChanged.create({
            path: IdShortPath.create({ path: `${submodels[0].idShort}.Design_V01.Model` }),
            oldValue: [],
            newValue: [LanguageText.create({ language: "en", text: "Model" })],
          }),
        ]),
      ),
      correlationId: "correlationId1",
      createdAt: date2,
    });

    const activities = [activity1, activity2];
    await activityRepository.createMany(activities);

    const response = await request(app.getHttpServer())
      .get(`${basePathV2}/${entity.id}/activities/download`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(response.status).toEqual(200);
    expect(response.header["content-type"]).toEqual("application/zip");
    expect(response.header["content-disposition"]).toEqual('attachment; filename="activities.zip"');
  }

  async function assertModifySubmodelElementValue(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementCollection = SubmodelElementCollection.create({ idShort: "collection" });
    submodel.addSubmodelElement(submodelElementCollection, {
      ability,
    });
    const property = Property.fromPlain(
      propertyInputPlainFactory.build({ idShort: "Property01", value: "old value" }),
    );

    submodelElementCollection.addSubmodelElement(property, {
      ability,
    });

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const modificationBody = {
      Property01: "value new",
    };

    const response = await request(app.getHttpServer())
      .patch(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/collection/$value`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(modificationBody);
    expect(response.status).toEqual(200);
    expect({
      idShort: response.body.value[0].idShort,
      value: response.body.value[0].value,
    }).toEqual({ idShort: property.idShort, value: "value new" });
  }

  async function assertAddColumn(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const entity = await createEntity(org.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementList = SubmodelElementList.create({
      idShort: "tableList",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    const row0 = SubmodelElementCollection.create({ idShort: "row_0" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    submodel.addSubmodelElement(submodelElementList, {
      ability,
    });
    submodelElementList.addSubmodelElement(row0, { ability });

    row0.addSubmodelElement(col1, { ability });

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const col0Body = propertyInputPlainFactory.build({ idShort: "column0" });

    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/columns?position=0`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send(col0Body);
    expect(response.status).toEqual(201);
    const bodyRow0 = response.body.value[0];
    expect({ idShort: bodyRow0.idShort, value: bodyRow0.value }).toEqual({
      idShort: row0.idShort,
      value: [Property.fromPlain(col0Body).toPlain(), col1.toPlain()],
    });
  }

  async function assertModifyColumn(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const entity = await createEntity(org.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementList = SubmodelElementList.create({
      idShort: "tableList",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    const row0 = SubmodelElementCollection.create({ idShort: "row_0" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    submodel.addSubmodelElement(submodelElementList, {
      ability,
    });
    submodelElementList.addSubmodelElement(row0, { ability });

    row0.addSubmodelElement(col1, { ability });

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const newDisplayNames = [
      {
        language: "de",
        text: "CO2 Footprint New Text",
      },
    ];
    const colBody = {
      idShort: col1.idShort,
      displayName: newDisplayNames,
    };

    const response = await request(app.getHttpServer())
      .patch(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/columns/${col1.idShort}`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send(colBody);
    expect(response.status).toEqual(200);
    const bodyRow0 = response.body.value[0];
    expect({ idShort: bodyRow0.idShort, value: bodyRow0.value }).toEqual({
      idShort: row0.idShort,
      value: [{ ...col1.toPlain(), displayName: newDisplayNames }],
    });
  }

  async function assertDeleteColumn(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementList = SubmodelElementList.create({
      idShort: "tableList",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    const row0 = SubmodelElementCollection.create({ idShort: "row_0" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    submodel.addSubmodelElement(submodelElementList, {
      ability,
    });
    submodelElementList.addSubmodelElement(row0, { ability });

    row0.addSubmodelElement(col1, { ability });

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const response = await request(app.getHttpServer())
      .delete(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/columns/${col1.idShort}`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(response.status).toEqual(200);
    const bodyRow0 = response.body.value[0];
    expect(bodyRow0.value).toEqual([]);
    const foundSubmodel = await submodelRepository.findOneOrFail(submodel.id);
    const foundList = foundSubmodel.findSubmodelElementOrFail(
      IdShortPath.create({ path: "tableList" }),
    );
    const tableExtension = new TableExtension(foundList as SubmodelElementList);
    expect(tableExtension.columns).toEqual([]);
  }

  async function assertAddRow(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const entity = await createEntity(org.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementList = SubmodelElementList.create({
      idShort: "tableList",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    const row1 = SubmodelElementCollection.create({ idShort: "row_1" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    submodel.addSubmodelElement(submodelElementList, {
      ability,
    });
    submodelElementList.addSubmodelElement(row1, { ability });

    row1.addSubmodelElement(col1, { ability });

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/rows?position=0`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send();
    expect(response.status).toEqual(201);

    const bodyRow0 = response.body.value[0];
    expect({ value: bodyRow0.value }).toEqual({
      value: row1.toPlain().value.map((col: any) => ({ ...col, value: null })),
    });
    expect(bodyRow0.idShort).not.toEqual(row1.idShort);
  }

  async function assertDeleteRow(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementList = SubmodelElementList.create({
      idShort: "tableList",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    const row1 = SubmodelElementCollection.create({ idShort: "row_1" });
    const row2 = SubmodelElementCollection.create({ idShort: "row_2" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    const col1OfRow2 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    submodel.addSubmodelElement(submodelElementList, {
      ability,
    });
    submodelElementList.addSubmodelElement(row1, { ability });
    submodelElementList.addSubmodelElement(row2, { ability });

    row1.addSubmodelElement(col1, { ability });
    row2.addSubmodelElement(col1OfRow2, { ability });

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const deleteRow = async (rowIdShort: string) =>
      await request(app.getHttpServer())
        .delete(
          `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/rows/${rowIdShort}`,
        )
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org!.id)
        .send();

    const response = await deleteRow(row1.idShort);
    expect(response.status).toEqual(200);
    expect(response.body.value.map((row: any) => row.idShort)).toEqual([row2.idShort]);

    // The last remaining row holds the column definitions and cannot be deleted
    const lastRowResponse = await deleteRow(row2.idShort);
    expect(lastRowResponse.status).toEqual(400);

    const foundSubmodel = await submodelRepository.findOneOrFail(submodel.id);
    const foundList = foundSubmodel.findSubmodelElementOrFail(
      IdShortPath.create({ path: "tableList" }),
    );
    const tableExtension = new TableExtension(foundList as SubmodelElementList);
    expect(tableExtension.rows.map((row) => row.idShort)).toEqual([row2.idShort]);
  }

  async function assertDeleteSubmodel(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;
    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(
        { idShort: "toDelete" },
        { transient: { iriDomain } },
      ),
    );
    await submodelRepository.save(submodel);
    const submodelRef = Reference.create({
      type: ReferenceTypes.ModelReference,
      keys: [Key.create({ type: KeyTypes.Submodel, value: submodel.id })],
    });

    entity.getEnvironment().addSubmodel(submodel);
    const aasId = entity.getEnvironment().assetAdministrationShells[0]!;
    const assetAdministrationShell = await aasRepository.findOneOrFail(aasId);
    assetAdministrationShell.addSubmodelReference(submodelRef);
    await aasRepository.save(assetAdministrationShell);
    await saveEntity(entity);
    expect(
      assetAdministrationShell.submodels.some((s) => s.keys.some((k) => k.value === submodel.id)),
    ).toBeTruthy();

    const response = await request(app.getHttpServer())
      .delete(`${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(response.status).toEqual(204);
    const foundAas = await aasRepository.findOneOrFail(aasId);
    expect(foundAas.submodels.some((s) => s.keys.some((k) => k.value === submodel.id))).toBeFalsy();
    expect(await submodelRepository.findOne(submodel.id)).toBeUndefined();
  }

  async function createTableWithGroup(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;
    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementList = SubmodelElementList.create({
      idShort: "tableList",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    const row0 = SubmodelElementCollection.create({ idShort: "row_0" });
    const group1 = SubmodelElementCollection.create({ idShort: "group1" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    submodel.addSubmodelElement(submodelElementList, { ability });
    submodelElementList.addSubmodelElement(row0, { ability });
    row0.addSubmodelElement(group1, { ability });
    group1.addSubmodelElement(col1, { ability });
    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);
    return { org, userCookie, entity, submodel, col1 };
  }

  async function createEmpytTable(createEntity: CreateEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;

    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElementList = SubmodelElementList.create({
      idShort: "tableList",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    return {
      org,
      userCookie,
      entity,
      submodel,
      submodelElementList,
    };
  }

  async function createTableWithColumnAndGroup(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, submodel, submodelElementList, entity } =
      await createEmpytTable(createEntity);
    const row0 = SubmodelElementCollection.create({ idShort: "row_0" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    const group1 = SubmodelElementCollection.create({ idShort: "group1" });
    submodel.addSubmodelElement(submodelElementList, { ability });
    submodelElementList.addSubmodelElement(row0, { ability });
    row0.addSubmodelElement(col1, { ability });
    row0.addSubmodelElement(group1, { ability });
    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);
    return { org, userCookie, entity, submodel, col1 };
  }

  async function assertAddColumnToGroup(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, entity, submodel } = await createTableWithGroup(
      createEntity,
      saveEntity,
    );
    const col0Body = propertyInputPlainFactory.build({ idShort: "column0" });
    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/groups/group1/columns?position=0`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send(col0Body);
    expect(response.status).toEqual(201);
    const bodyGroup1 = response.body.value[0].value[0];
    expect(bodyGroup1.idShort).toEqual("group1");
    expect(bodyGroup1.value[0].idShort).toEqual("column0");
    expect(bodyGroup1.value[1].idShort).toEqual("column1");
  }

  async function assertModifyColumnInGroup(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, entity, submodel, col1 } = await createTableWithGroup(
      createEntity,
      saveEntity,
    );
    const newDisplayNames = [{ language: "de", text: "Neuer Spaltenname" }];
    const response = await request(app.getHttpServer())
      .patch(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/groups/group1/columns/${col1.idShort}`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send({ idShort: col1.idShort, displayName: newDisplayNames });
    expect(response.status).toEqual(200);
    const bodyGroup1 = response.body.value[0].value[0];
    expect(bodyGroup1.idShort).toEqual("group1");
    expect(bodyGroup1.value[0].idShort).toEqual(col1.idShort);
    expect(bodyGroup1.value[0].displayName).toEqual(newDisplayNames);
  }

  async function assertDeleteColumnFromGroup(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, entity, submodel, col1 } = await createTableWithGroup(
      createEntity,
      saveEntity,
    );
    const response = await request(app.getHttpServer())
      .delete(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/groups/group1/columns/${col1.idShort}`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(response.status).toEqual(200);
    const [bodyRow0, _] = response.body.value;
    // After deleting column1 from group1, group1 is empty and therefore deleted. That's why only column1 is left.
    expect(bodyRow0.value.map((col: any) => col.idShort)).toEqual(["column1"]);
  }

  async function assertMoveColumnToGroup(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, entity, submodel, col1 } = await createTableWithColumnAndGroup(
      createEntity,
      saveEntity,
    );
    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/groups/group1/columns/${col1.idShort}/move`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(response.status).toEqual(201);
    const bodyRow0 = response.body.value[0];
    expect(bodyRow0.value).toHaveLength(1);
    const bodyGroup1 = bodyRow0.value[0];
    expect(bodyGroup1.idShort).toEqual("group1");
    expect(bodyGroup1.value[0].idShort).toEqual(col1.idShort);
  }

  async function assertReorderColumn(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, submodel, submodelElementList, entity } =
      await createEmpytTable(createEntity);
    const row0 = SubmodelElementCollection.create({ idShort: "row_0" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    const col2 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column2" }));
    submodel.addSubmodelElement(submodelElementList, { ability });
    submodelElementList.addSubmodelElement(row0, { ability });
    row0.addSubmodelElement(col1, { ability });
    row0.addSubmodelElement(col2, { ability });
    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/columns/${col2.idShort}/reorder`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send({ position: 0 });
    expect(response.status).toEqual(201);
    const bodyRow0 = response.body.value[0];
    expect(bodyRow0.value.map((c: any) => c.idShort)).toEqual(["column2", "column1"]);
  }

  async function assertCreateGroupFromColumn(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie, submodel, submodelElementList, entity } =
      await createEmpytTable(createEntity);
    const row0 = SubmodelElementCollection.create({ idShort: "row_0" });
    const col1 = Property.fromPlain(propertyInputPlainFactory.build({ idShort: "column1" }));
    submodel.addSubmodelElement(submodelElementList, { ability });
    submodelElementList.addSubmodelElement(row0, { ability });
    row0.addSubmodelElement(col1, { ability });

    await submodelRepository.save(submodel);
    entity.getEnvironment().submodels.push(submodel.id);
    await saveEntity(entity);

    const response = await request(app.getHttpServer())
      .post(
        `${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/tableList/groups`,
      )
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send({
        columnIdShort: col1.idShort,
        group: {
          idShort: "group1",
          modelType: KeyTypes.SubmodelElementCollection,
          description: [],
          displayName: [],
          embeddedDataSpecifications: [],
          supplementalSemanticIds: [],
          qualifiers: [],
        },
      });
    expect(response.status).toEqual(201);
    const bodyRow0 = response.body.value[0];
    expect(bodyRow0.value.map((col: any) => col.idShort)).toEqual(["group1"]);
    const bodyGroup1 = bodyRow0.value[0];
    expect(bodyGroup1.value.map((col: any) => col.idShort)).toEqual([col1.idShort]);
  }

  async function assertDeleteSubmodelElement(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { org, userCookie } = await getOrganizationAndUserWithCookie();
    const entity = await createEntity(org!.id);
    const iriDomain = `http://open-dpp.de/${randomUUID()}`;
    const submodel = Submodel.fromPlain(
      submodelBillOfMaterialPlainFactory.build(undefined, { transient: { iriDomain } }),
    );
    const submodelElement = Property.fromPlain(
      propertyInputPlainFactory.build({ idShort: "Property01" }),
    );
    submodel.addSubmodelElement(submodelElement, { ability });
    entity.getEnvironment().addSubmodel(submodel);
    await saveEntity(entity);

    const path = submodelElement.idShort;

    expect(submodel.findSubmodelElement(IdShortPath.create({ path }))).toBeDefined();

    await submodelRepository.save(submodel);
    const response = await request(app.getHttpServer())
      .delete(`${basePathV2}/${entity.id}/submodels/${btoa(submodel.id)}/submodel-elements/${path}`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org!.id)
      .send();
    expect(response.status).toEqual(204);
    const foundSubmodel = await submodelRepository.findOneOrFail(submodel.id);
    expect(foundSubmodel.findSubmodelElement(IdShortPath.create({ path }))).toBeUndefined();
  }

  const multiLanguageTexts = [
    { language: "en", text: "Fragile" },
    { language: "de", text: "Zerbrechlich" },
  ];

  function createMultiLanguageRequestDto(idShort: string) {
    return {
      modelType: KeyTypes.MultiLanguageProperty,
      idShort,
      displayName: [{ language: "en", text: "Handling" }],
    };
  }

  function expectedMultiLanguageValueChange(path: string) {
    return expect.objectContaining({
      type: "MultiLanguagePropertyValueChanged",
      path: expect.stringContaining(path),
      values: expect.arrayContaining([
        { lng: "en", op: "add", oldValue: null, newValue: "Fragile" },
        { lng: "de", op: "add", oldValue: null, newValue: "Zerbrechlich" },
      ]),
    });
  }

  // A section containing a multi-language field and a table with one row.
  async function createSubmodelWithMultiLanguageElements(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const submodel = Submodel.create({
      idShort: "multiLanguageSubmodel",
      submodelElements: [
        MultiLanguageProperty.create({ idShort: "field" }),
        SubmodelElementList.create({
          idShort: "table",
          typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
          value: [
            SubmodelElementCollection.create({
              idShort: "row",
              value: [MultiLanguageProperty.create({ idShort: "existingColumn" })],
            }),
          ],
        }),
      ],
    });
    const { org, userCookie, passport } = await createSubmodel(submodel, createEntity, saveEntity);

    const documentPath = `${basePathV2}/${passport.id}`;
    const elementsPath = `${documentPath}/submodels/${btoa(submodel.id)}/submodel-elements`;
    const send = (method: "get" | "post" | "patch", path: string, body?: object) =>
      request(app.getHttpServer())
        [method](path)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org!.id)
        .send(body);
    const findActivity = async (type: string) => {
      const response = await send("get", `${documentPath}/activities`);
      return response.body.result.find((a: any) => a.header.type === type);
    };

    return { elementsPath, send, findActivity };
  }

  async function assertAddMultiLanguageColumn(createEntity: CreateEntity, saveEntity: SaveEntity) {
    const { elementsPath, send } = await createSubmodelWithMultiLanguageElements(
      createEntity,
      saveEntity,
    );
    const body = createMultiLanguageRequestDto("newColumn");

    const response = await send("post", `${elementsPath}/table/columns`, body);

    expect(response.status).toEqual(201);
    expect(response.body.value[0].value).toContainEqual(
      expect.objectContaining({ ...body, value: [] }),
    );
  }

  async function assertModifyMultiLanguageProperty(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const { elementsPath, send, findActivity } = await createSubmodelWithMultiLanguageElements(
      createEntity,
      saveEntity,
    );
    const body = {
      idShort: "field",
      displayName: [{ language: "en", text: "Handling" }],
      value: multiLanguageTexts,
    };

    const response = await send("patch", `${elementsPath}/field`, body);

    expect(response.status).toEqual(200);
    expect(response.body).toMatchObject(body);
    const activity = await findActivity(ActivityTypes.SubmodelElementModified);
    expect(activity.payload.changes).toContainEqual(expectedMultiLanguageValueChange("field"));
  }

  async function assertModifyMultiLanguagePropertyValue(
    createEntity: CreateEntity,
    saveEntity: SaveEntity,
  ) {
    const idShortPath = "table.row.existingColumn";
    const { elementsPath, send, findActivity } = await createSubmodelWithMultiLanguageElements(
      createEntity,
      saveEntity,
    );

    const response = await send("patch", `${elementsPath}/${idShortPath}/$value`, [
      { en: "Fragile" },
      { de: "Zerbrechlich" },
    ]);

    expect(response.status).toEqual(200);
    expect(response.body.value).toEqual(multiLanguageTexts);
    const activity = await findActivity(ActivityTypes.SubmodelElementValueModified);
    expect(activity.payload.changes).toContainEqual(expectedMultiLanguageValueChange(idShortPath));
  }

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  return {
    globals: () => ({
      app,
      betterAuthHelper,
      organizationId: orga1?.id,
      userId: user1data.user.id,
      getOrganizationAndUserWithCookie,
    }),
    getRepositories: () => ({
      dppIdentifiableRepository,
      aasRepository,
      submodelRepository,
      uniqueProductIdentifierRepository,
      activityRepository,
    }),
    getAasObjects: () => ({ aas, submodels }),
    getModuleRef: () => moduleRef,
    asserts: {
      getShells: assertGetShells,
      getSubmodelsV1: assertGetSubmodelsV1,
      getSubmodels: assertGetSubmodels,
      getSubmodelByIdV1: assertGetSubmodelByIdV1,
      getSubmodelById: assertGetSubmodelById,
      getSubmodelValueV1: assertGetSubmodelValueV1,
      getSubmodelValue: assertGetSubmodelValue,
      getSubmodelElementsV1: assertGetSubmodelElementsV1,
      getSubmodelElements: assertGetSubmodelElements,
      getSubmodelElementByIdV1: assertGetSubmodelElementByIdV1,
      getSubmodelElementById: assertGetSubmodelElementById,
      getSubmodelElementValueV1: assertGetSubmodelElementValueV1,
      getSubmodelElementValue: assertGetSubmodelElementValue,
      getActivities: assertGetActivities,
      modifyShell: assertModifyShell,
      postSubmodelV1: assertPostSubmodelV1,
      postSubmodel: assertPostSubmodel,
      modifySubmodel: assertModifySubmodel,
      moveSubmodel: assertMoveSubmodel,
      modifyValueOfSubmodel: assertModifyValueOfSubmodel,
      modifySubmodelElement: assertModifySubmodelElement,
      modifySubmodelElementValue: assertModifySubmodelElementValue,
      addColumn: assertAddColumn,
      modifyColumn: assertModifyColumn,
      deleteColumn: assertDeleteColumn,
      addColumnToGroup: assertAddColumnToGroup,
      modifyColumnInGroup: assertModifyColumnInGroup,
      deleteColumnFromGroup: assertDeleteColumnFromGroup,
      moveColumnToGroup: assertMoveColumnToGroup,
      reorderColumn: assertReorderColumn,
      createGroupFromColumn: assertCreateGroupFromColumn,
      addRow: assertAddRow,
      deletePolicy: assertDeletePolicy,
      deleteRow: assertDeleteRow,
      deleteSubmodel: assertDeleteSubmodel,
      deleteSubmodelElement: assertDeleteSubmodelElement,
      postSubmodelElementV1: assertPostSubmodelElementV1,
      postSubmodelElement: assertPostSubmodelElement,
      postSubmodelElementAtIdShortPathV1: assertPostSubmodelElementAtIdShortPathV1,
      postSubmodelElementAtIdShortPath: assertPostSubmodelElementAtIdShortPath,
      moveSubmodelElement: assertMoveSubmodelElement,
      downloadActivities: assertDownloadActivities,
      addMultiLanguageColumn: assertAddMultiLanguageColumn,
      modifyMultiLanguageProperty: assertModifyMultiLanguageProperty,
      modifyMultiLanguagePropertyValue: assertModifyMultiLanguagePropertyValue,
    },
  };
}
