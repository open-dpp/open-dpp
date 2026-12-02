import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  AssetKind,
  KeyTypes,
  Language,
  PermissionKind,
  Permissions,
  ReferenceTypes,
} from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { allPermissionsPlainAllow } from "@open-dpp/testing";
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { AssetAdministrationShell } from "./asset-adminstration-shell";
import { AssetInformation } from "./asset-information";
import { AdministrativeInformation } from "./common/administrative-information";
import { IdShortPath } from "./common/id-short-path";
import { Key } from "./common/key";
import { LanguageText } from "./common/language-text";
import { Reference } from "./common/reference";
import { Resource } from "./resource";
import { createAasObject } from "./security/aas-object";
import { AccessPermissionRule } from "./security/access-permission-rule";
import { Permission } from "./security/permission";
import { PermissionPerObject } from "./security/permission-per-object";
import { Security } from "./security/security";

import { SubjectAttributes } from "./security/subject-attributes";
import { Submodel, submodelToReference } from "./submodel-base/submodel";
import { DefaultThumbnailsModified } from "../../activity-history/domain/change-events/default-thumbnails-modified";

describe("assetAdministrationShell", () => {
  it("should create a new asset administration shell", () => {
    const aas = AssetAdministrationShell.create({
      assetInformation: AssetInformation.create({ assetKind: AssetKind.Instance }),
    });
    expect(aas.assetInformation.assetKind).toEqual(AssetKind.Instance);
    expect(aas.administration).toEqual(
      AdministrativeInformation.create({ version: "1", revision: "0" }),
    );
    expect(aas.security).toEqual(Security.create({}));
  });

  it("fails to create a new asset administration shell cause of duplicates in language texts", () => {
    const expectedError = new ValueError("All language texts must have unique languages");
    const languageWithDuplicates = [
      LanguageText.create({ language: Language.en, text: "Test AAS" }),
      LanguageText.create({ language: Language.en, text: "Test other AAS" }),
    ];
    expect(() =>
      AssetAdministrationShell.create({
        assetInformation: AssetInformation.create({ assetKind: AssetKind.Instance }),
        displayName: languageWithDuplicates,
      }),
    ).toThrow(expectedError);

    expect(() =>
      AssetAdministrationShell.create({
        assetInformation: AssetInformation.create({ assetKind: AssetKind.Instance }),
        description: languageWithDuplicates,
      }),
    ).toThrow(expectedError);
  });

  it("should delete submodel", () => {
    const submodelId1 = "submodelId1";
    const submodelToDelete = Submodel.create({ id: submodelId1, idShort: "subD" });

    const submodelRef1 = Reference.create({
      type: ReferenceTypes.ModelReference,
      keys: [Key.create({ type: KeyTypes.Submodel, value: submodelId1 })],
    });
    const submodelId2 = "submodelId2";
    const submodelRef2 = Reference.create({
      type: ReferenceTypes.ModelReference,
      keys: [Key.create({ type: KeyTypes.Submodel, value: submodelId2 })],
    });
    const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    const security = Security.create({});
    security.addPolicy(admin, IdShortPath.create({ path: submodelToDelete.idShort }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
    ]);
    security.addPolicy(
      admin,
      IdShortPath.create({ path: submodelId2 }),
      allPermissionsPlainAllow.map(Permission.fromPlain),
    );

    const aas = AssetAdministrationShell.create({
      assetInformation: AssetInformation.create({ assetKind: AssetKind.Instance }),
      submodels: [submodelRef1, submodelRef2],
      security,
    });
    aas.deleteSubmodel(submodelToDelete);
    expect(aas.submodels).toEqual([submodelRef2]);
    expect(aas.security.localAccessControl.accessPermissionRules).toEqual([
      AccessPermissionRule.create({
        targetSubjectAttributes: SubjectAttributes.create({ userRole: UserRole.ADMIN }),
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: submodelId2 })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
    ]);
  });

  it("should append the display name suffix to every language when copying", () => {
    const aas = AssetAdministrationShell.create({
      displayName: [
        LanguageText.create({ language: "en", text: "Name" }),
        LanguageText.create({ language: "de", text: "Bezeichnung" }),
      ],
    });

    const copy = aas.copy([], " (Copy)");

    expect(copy.displayName.map((d) => [d.language, d.text])).toEqual([
      ["en", "Name (Copy)"],
      ["de", "Bezeichnung (Copy)"],
    ]);
    expect(aas.displayName.map((d) => d.text)).toEqual(["Name", "Bezeichnung"]);
  });

  it("should use the bare suffix as display name when the aas has none", () => {
    const copy = AssetAdministrationShell.create({}).copy([], " (Copy)");

    expect(copy.displayName.map((d) => d.text)).toEqual(["(Copy)"]);
  });

  it("should keep the display name when copying without suffix", () => {
    const aas = AssetAdministrationShell.create({
      displayName: [LanguageText.create({ language: "en", text: "Name" })],
    });

    expect(aas.copy([]).displayName.map((d) => d.text)).toEqual(["Name"]);
  });

  it("should copy aas", () => {
    const submodelId1 = "submodelId1";
    const submodel1 = Submodel.create({ id: submodelId1, idShort: "s1" });
    const submodelRef1 = submodelToReference(submodel1);
    const submodelId2 = "submodelId2";
    const submodel2 = Submodel.create({ id: submodelId2, idShort: "s2" });
    const submodelRef2 = submodelToReference(submodel2);

    const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    const security = Security.create({});
    security.addPolicy(
      admin,
      IdShortPath.create({ path: submodel1.idShort }),
      allPermissionsPlainAllow.map(Permission.fromPlain),
    );
    security.addPolicy(
      admin,
      IdShortPath.create({ path: submodel2.idShort }),
      allPermissionsPlainAllow.map(Permission.fromPlain),
    );
    const member = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    security.addPolicy(
      member,
      IdShortPath.create({ path: submodel1.idShort }),
      allPermissionsPlainAllow.map(Permission.fromPlain),
    );

    const aas = AssetAdministrationShell.create({
      id: "aasId",
      assetInformation: AssetInformation.create({
        assetKind: AssetKind.Instance,
        globalAssetId: "aasId",
      }),
      submodels: [submodelRef1, submodelRef2],
      security,
    });

    const copyS1 = submodel1.copy().value;
    const copyS2 = submodel2.copy().value;
    const copy = aas.copy([copyS1, copyS2]);
    expect(copy.id).not.toEqual(aas.id);
    expect(copy.assetInformation).toEqual({ ...aas.assetInformation, globalAssetId: copy.id });
    expect(copy.submodels).toEqual([submodelToReference(copyS1), submodelToReference(copyS2)]);

    expect(copy.security.localAccessControl.accessPermissionRules).toEqual([
      AccessPermissionRule.create({
        targetSubjectAttributes: admin,
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: copyS1.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: copyS2.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
      AccessPermissionRule.create({
        targetSubjectAttributes: member,
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: copyS1.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
    ]);

    const copyWithoutS2 = aas.copy([copyS1]);
    expect(copyWithoutS2.id).not.toEqual(aas.id);
    expect(copyWithoutS2.assetInformation).toEqual({
      ...aas.assetInformation,
      globalAssetId: copyWithoutS2.id,
    });
    expect(copyWithoutS2.submodels).toEqual([submodelToReference(copyS1)]);

    expect(copyWithoutS2.security.localAccessControl.accessPermissionRules).toEqual([
      AccessPermissionRule.create({
        targetSubjectAttributes: admin,
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: copyS1.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
      AccessPermissionRule.create({
        targetSubjectAttributes: member,
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: copyS1.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
    ]);
  });

  it("should be modified", () => {
    const aas = AssetAdministrationShell.create({
      assetInformation: AssetInformation.create({
        assetKind: AssetKind.Instance,
        globalAssetId: "globalAssetId",
      }),
    });
    const displayName = [{ language: "en", text: "MyAAS" }];
    const description = [{ language: "en", text: "My description" }];
    const defaultThumbnails = [{ path: "path.to.image", contentType: "image/jepg" }];
    const subject = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    const security = Security.create({});
    security.addPolicy(subject, IdShortPath.create({ path: aas.id }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Edit, kindOfPermission: PermissionKind.Allow }),
    ]);
    const ability = security.defineAbilityForSubject(subject);
    aas
      .withTracking()
      .modify(
        { displayName, description, assetInformation: { defaultThumbnails } },
        { subject, ability },
      );
    expect(aas.displayName).toEqual(displayName.map(LanguageText.fromPlain));
    expect(aas.description).toEqual(description.map(LanguageText.fromPlain));
    expect(aas.assetInformation.assetKind).toEqual(AssetKind.Instance);
    expect(aas.assetInformation.globalAssetId).toEqual("globalAssetId");
    expect(aas.assetInformation.defaultThumbnails).toEqual(
      defaultThumbnails.map(Resource.fromPlain),
    );
    expect(aas.tracker.stop()).toContainEqual(
      DefaultThumbnailsModified.create({
        oldValue: [],
        newValue: [Resource.create({ path: "path.to.image", contentType: "image/jepg" })],
      }),
    );
  });

  it("should add a submodel", () => {
    const aas = AssetAdministrationShell.create({
      assetInformation: AssetInformation.create({ assetKind: "Instance" }),
    });

    const submodel = Submodel.create({
      id: randomUUID(),
      idShort: "MySubmodel",
    });

    aas.addSubmodel(submodel);

    expect(aas.submodels).toEqual([
      Reference.create({
        type: ReferenceTypes.ModelReference,
        keys: [
          Key.create({
            type: KeyTypes.Submodel,
            value: submodel.id,
          }),
        ],
      }),
    ]);
    expect(aas.security.localAccessControl.accessPermissionRules).toEqual([
      AccessPermissionRule.create({
        targetSubjectAttributes: SubjectAttributes.create({ userRole: UserRole.ADMIN }),
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: submodel.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
      AccessPermissionRule.create({
        targetSubjectAttributes: SubjectAttributes.create({
          userRole: UserRole.USER,
          memberRole: MemberRole.OWNER,
        }),
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: submodel.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
      AccessPermissionRule.create({
        targetSubjectAttributes: SubjectAttributes.create({
          userRole: UserRole.USER,
          memberRole: MemberRole.MEMBER,
        }),
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: submodel.idShort })),
            permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
          }),
        ],
      }),
      AccessPermissionRule.create({
        targetSubjectAttributes: SubjectAttributes.create({ userRole: UserRole.ANONYMOUS }),
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: submodel.idShort })),
            permissions: [
              Permission.create({
                permission: Permissions.Read,
                kindOfPermission: PermissionKind.Allow,
              }),
            ],
          }),
        ],
      }),
    ]);
  });

  it("should add a submodel and keep existing policy", () => {
    const security = Security.create({});
    security.addPolicy(
      SubjectAttributes.create({ userRole: UserRole.ADMIN }),
      IdShortPath.create({ path: "section1" }),
      [Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow })],
    );
    const aas = AssetAdministrationShell.create({
      assetInformation: AssetInformation.create({ assetKind: "Instance" }),
      security,
    });

    const submodel = Submodel.create({
      id: randomUUID(),
      idShort: "section1",
    });
    aas.addSubmodel(submodel);
    expect(aas.security.localAccessControl.accessPermissionRules).toEqual([
      AccessPermissionRule.create({
        targetSubjectAttributes: SubjectAttributes.create({ userRole: UserRole.ADMIN }),
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: submodel.idShort })),
            permissions: [
              Permission.create({
                permission: Permissions.Read,
                kindOfPermission: PermissionKind.Allow,
              }),
            ],
          }),
        ],
      }),
    ]);
  });

  it("should return plain", () => {
    const security = Security.create({});
    const member = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    security.addPolicy(admin, IdShortPath.create({ path: "section1" }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
    ]);
    security.addPolicy(member, IdShortPath.create({ path: "section1" }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
    ]);
    security.addPolicy(member, IdShortPath.create({ path: "section2" }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
    ]);
    security.addPolicy(member, IdShortPath.create({ path: "section2.field1" }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
    ]);
    const aas = AssetAdministrationShell.create({
      security,
    });
    const submodel1 = Submodel.create({ id: "submodel1", idShort: "section1" });
    const submodel2 = Submodel.create({ id: "submodel2", idShort: "section2" });
    aas.addSubmodel(submodel1);
    aas.addSubmodel(submodel2);
    let plain = aas.toPlain({ context: { filterSubmodels: [submodel1] } });
    expect(plain.submodels).toEqual([submodelToReference(submodel1)]);

    expect(plain.security.localAccessControl.accessPermissionRules).toEqual([
      AccessPermissionRule.create({
        targetSubjectAttributes: admin,
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: "section1" })),
            permissions: [
              Permission.create({
                permission: Permissions.Read,
                kindOfPermission: PermissionKind.Allow,
              }),
            ],
          }),
        ],
      }).toPlain(),
      AccessPermissionRule.create({
        targetSubjectAttributes: member,
        permissionsPerObject: [
          PermissionPerObject.create({
            object: createAasObject(IdShortPath.create({ path: "section1" })),
            permissions: [
              Permission.create({
                permission: Permissions.Read,
                kindOfPermission: PermissionKind.Allow,
              }),
            ],
          }),
        ],
      }).toPlain(),
    ]);

    plain = aas.toPlain();
    expect(plain.submodels).toEqual([
      submodelToReference(submodel1),
      submodelToReference(submodel2),
    ]);
  });
});
