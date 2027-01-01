import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  DigitalProductDocumentStatusDto,
  GuestAccessInvitationDtoSchema,
  GuestAccessResponseDtoSchema,
  GuestRoleDto,
  InvitationStatusDto,
  MeDtoSchema,
  SubmodelElementSchema,
  UserRoleDto,
} from "@open-dpp/dto";
import {
  propertyModificationPlainFactory,
  subjectPlainFactory,
  submodelCarbonFootprintPlainFactory,
  submodelModificationPlainFactory,
} from "@open-dpp/testing";
import { AssetAdministrationShellType, OpenDppClient } from "../../src";
import { activeOrganization, orgaInvitation, organizations } from "./handlers/organization";
import {
  aasModification,
  aasResponse,
  aasWrapperId,
  filterParams,
  paginationParams,
  propertyToAdd,
  submodelCarbonFootprintElement0,
  submodelCarbonFootprintResponse,
  submodelDesignOfProduct,
  submodelDesignOfProductElement0,
  submodelValueResponse,
} from "./handlers/aas";
import { aasPropertiesWithParent, connection, connectionList } from "./handlers/aas-integration";
import {
  bulkImportConfig1,
  bulkImportConfig2,
  bulkImportRun1,
  bulkImportRun1Interrupted,
  bulkImportRunItem1,
} from "./handlers/bulk-import";
import { guestAccessOrganizationId, pendingGuestAccess } from "./handlers/guest-access";
import { passport1, passport2, passportFilterParams } from "./handlers/passports";
import { template1, template2 } from "./handlers/templates";

import { server } from "./msw.server";
import { finishedTour, meResponse, userInvitation } from "./handlers/users";
import {
  activity1,
  activity2,
  digitalProductDocumentId,
  periodParams,
} from "./handlers/digital-product-documents";
import { DEFAULT_API_URL } from "../../src/urls";

describe("apiClient", () => {
  beforeAll(() => server.listen());
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
  const baseURL = DEFAULT_API_URL;

  describe("organizations", () => {
    it("should return organizations", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.organizations.getAll();
      expect(response.data).toEqual(organizations);
    });

    it("should return invitation", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.organizations.getInvitation(orgaInvitation.id);
      expect(response.data).toEqual(orgaInvitation);
    });

    it("should change member role", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      sdk.setActiveOrganizationId(activeOrganization.id);
      const response = await sdk.dpp.organizations.changeMemberRole(randomUUID(), "owner");
      expect(response.status).toEqual(200);
    });
  });

  describe("guest access", () => {
    function createOwnerSdk() {
      const sdk = new OpenDppClient({ dpp: { baseURL } });
      sdk.setActiveOrganizationId(guestAccessOrganizationId);
      return sdk;
    }

    it("should invite a guest via POST /guest-accesses", async () => {
      const response = await createOwnerSdk().dpp.guestAccess.invite({
        kind: "Direct",
        email: "authority@example.com",
        guestRole: GuestRoleDto.MARKET_SURVEILLANCE,
      });
      expect(response.status).toEqual(201);
      expect(response.data.email).toEqual("authority@example.com");
      expect(response.data.guestRole).toEqual(GuestRoleDto.MARKET_SURVEILLANCE);
      expect(GuestAccessResponseDtoSchema.safeParse(response.data).success).toBe(true);
    });

    it("should list the guest accesses via GET /guest-accesses", async () => {
      const response = await createOwnerSdk().dpp.guestAccess.getAll();
      expect(response.data).toEqual([pendingGuestAccess]);
    });

    it("should change the role via PATCH /guest-accesses/:id/role", async () => {
      const response = await createOwnerSdk().dpp.guestAccess.changeRole(pendingGuestAccess.id, {
        guestRole: GuestRoleDto.SUPPLIER,
      });
      expect(response.status).toEqual(200);
      expect(response.data.id).toEqual(pendingGuestAccess.id);
      expect(response.data.guestRole).toEqual(GuestRoleDto.SUPPLIER);
    });

    it("should revoke via POST /guest-accesses/:id/revoke", async () => {
      const response = await createOwnerSdk().dpp.guestAccess.revoke(pendingGuestAccess.id);
      expect(response.data.status).toEqual("Revoked");
      expect(GuestAccessResponseDtoSchema.safeParse(response.data).success).toBe(true);
    });

    it("should get the invitation without an organization via GET /guest-accesses/:id/invitation", async () => {
      const sdk = new OpenDppClient({ dpp: { baseURL } });
      const response = await sdk.dpp.guestAccess.getInvitation(pendingGuestAccess.id);
      expect(response.data.organizationName).toEqual("ACME GmbH");
      expect(response.data.guestRole).toEqual(pendingGuestAccess.guestRole);
      expect(GuestAccessInvitationDtoSchema.safeParse(response.data).success).toBe(true);
    });

    it("should accept without an organization via POST /guest-accesses/:id/accept", async () => {
      const sdk = new OpenDppClient({ dpp: { baseURL } });
      const response = await sdk.dpp.guestAccess.accept(pendingGuestAccess.id);
      expect(response.data.status).toEqual("Accepted");
      expect(response.data.acceptedByUserId).toEqual("user-1");
      expect(GuestAccessResponseDtoSchema.safeParse(response.data).success).toBe(true);
    });

    it("should send the owner requests only with the active organization", async () => {
      const sdk = new OpenDppClient({ dpp: { baseURL } });
      await expect(sdk.dpp.guestAccess.getAll()).rejects.toMatchObject({
        response: { status: 403 },
      });
    });
  });

  describe("users", () => {
    it("should return invitations of user", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.users.getInvitations({ status: InvitationStatusDto.PENDING });
      expect(response.data).toEqual([userInvitation]);
    });

    it("should get the current user via GET /users/me", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.users.getMe();
      expect(response.status).toEqual(200);
      expect(response.data.user.email).toEqual(meResponse.user.email);
      expect(response.data.pendingEmailChange).toBeNull();
      expect(MeDtoSchema.safeParse(response.data).success).toBe(true);
    });

    it("should get and save the tour states of the current user", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });

      const tours = await sdk.dpp.users.getTours();
      const saved = await sdk.dpp.users.saveTourProgress("first-passport", {
        status: "done",
        version: 2,
      });

      expect(tours.data).toEqual([finishedTour]);
      expect(saved.data).toEqual({ ...finishedTour, version: 2 });
    });

    it("should update the profile via PATCH /users/me", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.users.updateProfile({
        firstName: "Renamed",
        preferredLanguage: "de",
      });
      expect(response.status).toEqual(200);
      expect(response.data.user.firstName).toEqual("Renamed");
      expect(response.data.user.preferredLanguage).toEqual("de");
      expect(MeDtoSchema.safeParse(response.data).success).toBe(true);
    });

    it("should request an email change via POST /users/me/email-change", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.users.requestEmailChange({
        newEmail: "fresh@example.com",
        currentPassword: "current-password",
      });
      expect(response.status).toEqual(202);
      expect(response.data.pendingEmailChange?.newEmail).toEqual("fresh@example.com");
      expect(MeDtoSchema.safeParse(response.data).success).toBe(true);
    });

    it("should resend the verification email without a body via POST /users/me/resend-verification-email", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.users.resendMyVerificationEmail();
      expect(response.status).toEqual(200);
      expect(response.data.email).toEqual(meResponse.user.email);
    });

    it("should resend the verification email with the path to return to", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.users.resendMyVerificationEmail({
        callbackPath: "/accept-guest-access/access-1",
      });
      expect(response.status).toEqual(200);
    });

    it("should not resend the verification email to a path outside the application", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      await expect(
        sdk.dpp.users.resendMyVerificationEmail({ callbackPath: "https://evil.example.com" }),
      ).rejects.toMatchObject({ response: { status: 422 } });
    });

    it("should cancel the pending email change via DELETE /users/me/email-change", async () => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      const response = await sdk.dpp.users.cancelEmailChange();
      expect(response.status).toEqual(200);
      expect(response.data.pendingEmailChange).toBeNull();
      expect(MeDtoSchema.safeParse(response.data).success).toBe(true);
    });
  });

  describe("templates", () => {
    const sdk = new OpenDppClient({
      dpp: { baseURL },
    });
    sdk.setActiveOrganizationId(activeOrganization.id);
    it("should get all templates", async () => {
      const response = await sdk.dpp.templates.getAll({
        pagination: paginationParams,
        filter: filterParams,
      });
      expect(response.data.result).toEqual([template1, template2]);
    });

    it("should create template", async () => {
      const response = await sdk.dpp.templates.create({
        environment: {
          assetAdministrationShells: [{ displayName: [{ language: "en", text: "test" }] }],
        },
      });
      expect(response.data).toEqual(template1);
    });

    it("should copy template", async () => {
      const response = await sdk.dpp.templates.copy(template1.id);
      expect(response.status).toEqual(201);
      expect(response.data).toEqual(template2);
    });

    it("should delete template", async () => {
      const response = await sdk.dpp.templates.deleteById(template1.id);
      expect(response.status).toEqual(204);
    });

    it("should modify status of template", async () => {
      const response = await sdk.dpp.templates.modifyStatus(template1.id, {
        method: "Publish",
      });
      expect(response.data.lastStatusChange.currentStatus).toEqual(
        DigitalProductDocumentStatusDto.Published,
      );
    });
  });

  describe("passports", () => {
    const sdk = new OpenDppClient({
      dpp: { baseURL },
    });
    sdk.setActiveOrganizationId(activeOrganization.id);
    it("should get all passports", async () => {
      const response = await sdk.dpp.passports.getAll({
        pagination: paginationParams,
        filter: filterParams,
      });
      expect(response.data.result).toEqual([passport1, passport2]);
    });

    it("should get all passports with template and period filters", async () => {
      const response = await sdk.dpp.passports.getAll({
        pagination: paginationParams,
        filter: { ...filterParams, ...passportFilterParams },
      });
      expect(response.data.result).toEqual([passport1, passport2]);
    });

    it("should create passport", async () => {
      let response = await sdk.dpp.passports.create({ templateId: "temp" });
      expect(response.data).toEqual(passport1);

      response = await sdk.dpp.passports.create({
        environment: {
          assetAdministrationShells: [{ displayName: [{ language: "en", text: "test" }] }],
        },
      });

      expect(response.data).toEqual(passport1);
    });

    it("should export passports to registry as zip", async () => {
      const response = await sdk.dpp.passports.exportToRegistry(passportFilterParams);
      expect(response.status).toEqual(200);
      expect(response.headers["content-type"]).toEqual("application/zip");
      expect(response.headers["content-disposition"]).toEqual(
        'attachment; filename="eu-registry-export.zip"',
      );
    });

    it("should delete passport", async () => {
      const response = await sdk.dpp.passports.deleteById(passport1.id);
      expect(response.status).toEqual(204);
    });

    it("should modify status of passport", async () => {
      const response = await sdk.dpp.passports.modifyStatus(passport1.id, {
        method: "Publish",
      });
      expect(response.data.lastStatusChange.currentStatus).toEqual(
        DigitalProductDocumentStatusDto.Published,
      );
    });
  });

  describe.each(["templates", "passports"])(
    "digital product document for %s",
    (appIdentifiable) => {
      const sdk = new OpenDppClient({
        dpp: { baseURL },
      });
      it("should get activities", async () => {
        const response = await sdk.dpp[appIdentifiable].getActivities(digitalProductDocumentId, {
          pagination: paginationParams,
        });
        expect(response.data.result).toEqual(
          [activity1, activity2].map((a) => ({
            ...a,
            header: { ...a.header, createdAt: a.header.createdAt },
          })),
        );
      });

      it("should download activities", async () => {
        const response = await sdk.dpp[appIdentifiable].downloadActivities(
          digitalProductDocumentId,
          {
            period: periodParams,
          },
        );
        expect(JSON.parse(JSON.stringify(response.headers))).toEqual({
          "content-disposition": 'attachment; filename="data.zip"',
          "content-length": "0",
          "content-type": "application/zip",
        });
      });
    },
  );

  describe.each(["templates", "passports"])("aas for %s", (appIdentifiable) => {
    const sdk = new OpenDppClient({
      dpp: { baseURL },
    });

    it("should return shells", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.getShells(aasWrapperId, paginationParams);
      expect(response.data.paging_metadata.cursor).toEqual(aasResponse.id);
      expect(response.data.result).toEqual([aasResponse]);
    });

    it("should modify", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.modifyShell(
        aasWrapperId,
        btoa(aasResponse.id),
        aasModification,
      );
      expect(response.data).toEqual({
        ...aasResponse,
        displayName: aasModification.displayName,
      });
    });

    it("should return submodels", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.getSubmodels(
        aasWrapperId,
        paginationParams,
      );
      expect(response.data).toEqual([submodelCarbonFootprintResponse]);
    });
    it("should return submodel by id", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.getSubmodelById(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
      );
      expect(response.data).toEqual(submodelCarbonFootprintResponse);
    });

    it("should delete submodel by id", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.deleteSubmodelById(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
      );
      expect(response.status).toEqual(204);
    });
    it("should return submodel as value", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.getSubmodelValue(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
      );
      expect(response.data).toEqual(submodelValueResponse);
    });
    it("should return submodel elements of submodel", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.getSubmodelElements(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
      );
      expect(response.data).toEqual(submodelCarbonFootprintResponse.submodelElements);
    });

    it("should return submodel element by id", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.getSubmodelElementById(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelCarbonFootprintElement0.idShort,
      );
      expect(response.data).toEqual(submodelCarbonFootprintResponse.submodelElements[0]);
    });

    it("should delete policy by subject and object", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.deletePolicyBySubjectAndObject(
        aasWrapperId,
        {
          subject: subjectPlainFactory.build(undefined, {
            transient: { userRole: UserRoleDto.ADMIN },
          }),
          object: "section1",
        },
      );
      expect(response.status).toEqual(204);
    });

    it("should delete submodel element by id", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.deleteSubmodelElementById(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelCarbonFootprintElement0.idShort,
      );
      expect(response.status).toEqual(204);
    });

    it("should return submodel element value", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.getSubmodelElementValue(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        submodelDesignOfProductElement0.idShort,
      );
      expect(response.data).toEqual(submodelValueResponse.Design_V01);
    });

    it("should create submodel", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.createSubmodel(
        aasWrapperId,
        submodelCarbonFootprintPlainFactory.build(),
      );
      expect(response.data).toEqual(submodelCarbonFootprintResponse);
    });

    it("should modify submodel", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.modifySubmodel(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelModificationPlainFactory.build(),
      );
      expect(response.data).toEqual(submodelCarbonFootprintResponse);
    });

    it("should move submodel", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.moveSubmodel(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        { position: 0 },
      );
      expect(response.data).toEqual(submodelCarbonFootprintResponse);
    });

    it("should create submodel element", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.createSubmodelElement(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        propertyToAdd,
      );
      expect(response.data).toEqual(SubmodelElementSchema.parse(propertyToAdd));
    });

    it("should create submodel element at idShortPath", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.createSubmodelElementAtIdShortPath(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelCarbonFootprintElement0.idShort,
        propertyToAdd,
      );
      expect(response.data).toEqual(SubmodelElementSchema.parse(propertyToAdd));
    });

    it("should move submodel element", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.moveSubmodelElement(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelCarbonFootprintElement0.idShort,
        { position: 0 },
      );
      expect(response.data).toEqual(SubmodelElementSchema.parse(propertyToAdd));
    });

    it("should add column to submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.addColumnToSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        propertyModificationPlainFactory.build(),
        { position: 4 },
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should modify column of submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.modifyColumnOfSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "column1",
        propertyModificationPlainFactory.build({ idShort: "column1" }),
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should delete column from submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.deleteColumnFromSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "column1",
      );
      expect(response.status).toEqual(200);
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should reorder column of submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.reorderColumn(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "column1",
        { position: 0 },
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should add column to group in submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.addColumnToGroupInSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "group1",
        propertyModificationPlainFactory.build(),
        { position: 4 },
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should modify column in group of submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.modifyColumnInGroupOfSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "group1",
        "column1",
        propertyModificationPlainFactory.build({ idShort: "column1" }),
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should delete column from group in submodel element list", async () => {
      const response = await sdk.dpp[
        appIdentifiable
      ].aas.deleteColumnFromGroupInSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "group1",
        "column1",
      );
      expect(response.status).toEqual(200);
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should move column to group in submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.moveColumnToGroupInSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "group1",
        "column1",
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should create a group from an existing column in submodel element list", async () => {
      const response = await sdk.dpp[
        appIdentifiable
      ].aas.createGroupFromColumnInSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "column1",
        propertyModificationPlainFactory.build(),
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should add row to submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.addRowToSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        { position: 4 },
      );
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should delete row from submodel element list", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.deleteRowFromSubmodelElementList(
        aasWrapperId,
        btoa(submodelDesignOfProduct.id),
        "Design_V01.Author.ListProp",
        "row1",
      );
      expect(response.status).toEqual(200);
      expect(response.data).toEqual(submodelDesignOfProductElement0);
    });

    it("should modify submodel element", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.modifySubmodelElement(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelCarbonFootprintElement0.idShort,
        propertyModificationPlainFactory.build(),
      );
      expect(response.data).toEqual(SubmodelElementSchema.parse(propertyToAdd));
    });

    it("should modify value of submodel", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.modifyValueOfSubmodel(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        { PCFCalculationMethod: "GHG" },
      );
      expect(response.data).toEqual(submodelCarbonFootprintResponse);
    });

    it("should modify value of submodel element", async () => {
      const response = await sdk.dpp[appIdentifiable].aas.modifyValueOfSubmodelElement(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelCarbonFootprintElement0.idShort,
        { PCFCalculationMethod: "GHG" },
      );
      expect(response.data).toEqual(SubmodelElementSchema.parse(propertyToAdd));
    });

    it("should modify value of submodel element with a bare scalar payload (not wrapped in an object)", async () => {
      // Regression test: a raw string payload (e.g. a Property's value) must still be
      // sent as valid, correctly quoted JSON — axios does not JSON.stringify a bare
      // scalar body unless the request explicitly declares a JSON content-type.
      const response = await sdk.dpp[appIdentifiable].aas.modifyValueOfSubmodelElement(
        aasWrapperId,
        btoa(submodelCarbonFootprintResponse.id),
        submodelCarbonFootprintElement0.idShort,
        "a bare scalar value",
      );
      expect(response.status).toEqual(200);
      expect(response.data).toEqual(SubmodelElementSchema.parse(propertyToAdd));
    });
  });

  describe("aas-integration", () => {
    const sdk = new OpenDppClient({
      dpp: { baseURL },
    });
    sdk.setActiveOrganizationId(activeOrganization.id);
    it("should return aas connection", async () => {
      const response = await sdk.dpp.aasIntegration.getConnection(connection.id);
      expect(response.data).toEqual({
        ...connection,
      });
    });

    it("should return all aas connections of organization", async () => {
      const response = await sdk.dpp.aasIntegration.getAllConnections();
      expect(response.data).toEqual(connectionList);
    });

    it("should create aas connection", async () => {
      const response = await sdk.dpp.aasIntegration.createConnection({
        name: "Connection 1",
        aasType: AssetAdministrationShellType.Truck,
        dataModelId: randomUUID(),
        modelId: randomUUID(),
        fieldAssignments: [
          {
            dataFieldId: randomUUID(),
            sectionId: randomUUID(),
            idShortParent: "Parent",
            idShort: "Child",
          },
        ],
      });
      expect(response.data).toEqual({
        ...connection,
      });
    });

    it("should patch aas connection", async () => {
      const response = await sdk.dpp.aasIntegration.modifyConnection(connection.id, {
        name: "Connection 2",
        modelId: randomUUID(),
        fieldAssignments: [
          {
            dataFieldId: randomUUID(),
            sectionId: randomUUID(),
            idShortParent: "Parent",
            idShort: "Child",
          },
        ],
      });
      expect(response.data).toEqual({
        ...connection,
      });
    });

    it("should return aas properties with parent for given aas type", async () => {
      const response = await sdk.dpp.aasIntegration.getPropertiesOfAas(
        AssetAdministrationShellType.Truck,
      );
      expect(response.data).toEqual(aasPropertiesWithParent);
    });
  });

  describe("bulk-import", () => {
    const sdk = new OpenDppClient({
      dpp: { baseURL },
    });
    sdk.setActiveOrganizationId(activeOrganization.id);

    it("should create a config", async () => {
      const response = await sdk.dpp.bulkImport.createConfig({
        templateId: bulkImportConfig1.templateId,
        name: bulkImportConfig1.name,
        idField: bulkImportConfig1.idField,
        submodelMappings: bulkImportConfig1.submodelMappings,
        inputSample: bulkImportConfig1.inputSample,
      });
      expect(response.data).toEqual(bulkImportConfig1);
    });

    it("should return all configs", async () => {
      const response = await sdk.dpp.bulkImport.getConfigs();
      expect(response.data.result).toEqual([bulkImportConfig1, bulkImportConfig2]);
    });

    it("should return a config by id", async () => {
      const response = await sdk.dpp.bulkImport.getConfigById(bulkImportConfig1.id);
      expect(response.data).toEqual(bulkImportConfig1);
    });

    it("should update a config", async () => {
      const response = await sdk.dpp.bulkImport.updateConfig(bulkImportConfig1.id, {
        name: "Renamed export",
        idField: bulkImportConfig1.idField,
        submodelMappings: bulkImportConfig1.submodelMappings,
      });
      expect(response.data).toEqual({ ...bulkImportConfig1, name: "Renamed export" });
    });

    it("should delete a config", async () => {
      const response = await sdk.dpp.bulkImport.deleteConfig(bulkImportConfig1.id);
      expect(response.status).toEqual(204);
    });

    it("should create a run for a config", async () => {
      const response = await sdk.dpp.bulkImport.createRun(bulkImportConfig1.id, {
        rows: [{ sku: "4711" }, { sku: "4712" }],
      });
      expect(response.data).toEqual(bulkImportRun1);
    });

    it("should return all runs of a config", async () => {
      const response = await sdk.dpp.bulkImport.getRunsForConfig(bulkImportConfig1.id);
      expect(response.data.result).toEqual([bulkImportRun1]);
    });

    it("should return a run by id", async () => {
      const response = await sdk.dpp.bulkImport.getRunById(bulkImportRun1.id);
      expect(response.data).toEqual(bulkImportRun1);
    });

    it("should return the items of a run with pagination params", async () => {
      const response = await sdk.dpp.bulkImport.getRunItems(bulkImportRun1.id, {
        limit: paginationParams.limit,
      });
      expect(response.status).toEqual(200);
      expect(response.data.result).toEqual([bulkImportRunItem1]);
      expect(response.data.paging_metadata).toBeDefined();
    });

    it("should parse a file", async () => {
      const file = new File([], "test.csv", { type: "text/csv" });
      const response = await sdk.dpp.bulkImport.parseFile(file);
      expect(response.data.rows).toEqual([{ sku: "4711" }, { sku: "4712" }]);
    });

    it("should create a run from uploaded file", async () => {
      const file = new File([], "test.csv", { type: "text/csv" });
      const response = await sdk.dpp.bulkImport.createRunUpload(bulkImportConfig1.id, file);
      expect(response.data).toEqual(bulkImportRun1);
    });

    it("should interrupt a run", async () => {
      const response = await sdk.dpp.bulkImport.interruptRun(bulkImportRun1.id);
      expect(response.data).toEqual(bulkImportRun1Interrupted);
      expect(response.status).toEqual(200);
    });
  });
});
