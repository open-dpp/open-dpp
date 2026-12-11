import { beforeAll, describe, expect, it } from "vitest";
import {
  AasSubmodelElements,
  DataTypeDef,
  KeyTypes,
  PermissionKind,
  Permissions,
  ReferenceTypes,
} from "@open-dpp/dto";
import { ForbiddenError, ValueError } from "@open-dpp/exception";
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { IdShortPath } from "./common/id-short-path";
import { Key } from "./common/key";
import { LanguageText } from "./common/language-text";
import { Reference } from "./common/reference";
import { Permission } from "./security/permission";
import { Security } from "./security/security";
import { SubjectAttributes } from "./security/subject-attributes";
import { File } from "./submodel-base/file";
import { MultiLanguageProperty } from "./submodel-base/multi-language-property";
import { Property } from "./submodel-base/property";
import { ReferenceElement } from "./submodel-base/reference-element";
import { registerSubmodelElementClasses } from "./submodel-base/register-submodel-element-classes";
import { Submodel } from "./submodel-base/submodel";
import { SubmodelElementCollection } from "./submodel-base/submodel-element-collection";
import { SubmodelElementList } from "./submodel-base/submodel-element-list";
import { TableExtension } from "./submodel-base/table/table-extension";
import {
  DescriptionChanged,
  DisplayNameChanged,
  MultiLanguagePropertyValueChanged,
} from "../../activity-history/domain/change-events/language-text-collection-changed";
import { PropertyValueChanged } from "../../activity-history/domain/change-events/property-value-changed";
import { FileValueChanged } from "../../activity-history/domain/change-events/file-value-changed";
import { ReferenceElementValueChanged } from "../../activity-history/domain/change-events/reference-element-value-changed";

describe("modifier visitor", () => {
  const existingDisplayNames = () => [
    LanguageText.create({ language: "en", text: "Submodel Carbon Footprint" }),
  ];
  const existingDescriptions = () => [
    LanguageText.create({
      language: "en",
      text: "The Submodel Carbon Footprint OLD",
    }),
  ];

  beforeAll(() => {
    registerSubmodelElementClasses();
  });

  const newDisplayNames = [
    {
      language: "de",
      text: "CO2 Footprint New Text",
    },
  ];
  const newDescriptions = [
    {
      language: "en",
      text: "The Submodel Carbon Footprint NEW",
    },
    {
      language: "de",
      text: "Das Submodel liefert CO2",
    },
  ];
  const sharedModifications = { displayName: newDisplayNames, description: newDescriptions };

  const prefixPermissionError = "Missing permissions to modify element";

  const member = SubjectAttributes.create({
    userRole: UserRole.USER,
    memberRole: MemberRole.MEMBER,
  });

  it("should modify submodel", () => {
    const security = Security.create({});

    const submodel = Submodel.create({
      id: "s1",
      idShort: "s1",
      displayName: existingDisplayNames(),
      description: existingDescriptions(),
    });
    security.addPolicy(member, IdShortPath.create({ path: submodel.idShort }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Edit, kindOfPermission: PermissionKind.Allow }),
    ]);

    const ability = security.defineAbilityForSubject(member);
    submodel.modify({ idShort: "s1", ...sharedModifications }, { ability });
    expect(submodel.displayName).toEqual(newDisplayNames.map(LanguageText.fromPlain));
    expect(submodel.description).toEqual(newDescriptions.map(LanguageText.fromPlain));
    const changes = submodel.tracker.stop();
    expect(changes).toEqual([
      DisplayNameChanged.create({
        path: IdShortPath.create({ path: submodel.idShort }),
        oldValue: existingDisplayNames(),
        newValue: newDisplayNames.map(LanguageText.fromPlain),
      }),
      DescriptionChanged.create({
        path: IdShortPath.create({ path: submodel.idShort }),
        oldValue: existingDescriptions(),
        newValue: newDescriptions.map(LanguageText.fromPlain),
      }),
    ]);

    const anonymous = SubjectAttributes.create({ userRole: UserRole.ANONYMOUS });
    const abilityAnonymous = security.defineAbilityForSubject(anonymous);
    expect(() =>
      submodel.modify({ idShort: "s1", ...sharedModifications }, { ability: abilityAnonymous }),
    ).toThrow(new ForbiddenError(`${prefixPermissionError} ${submodel.idShort}.`));
  });

  it.each([
    {
      type: AasSubmodelElements.Property,
      item: Property.create({
        idShort: "prop1",
        displayName: existingDisplayNames(),
        description: existingDescriptions(),
        valueType: DataTypeDef.String,
      }),
      modifications: { ...sharedModifications, value: "prop New" },
      expValueChange: PropertyValueChanged.create({
        path: IdShortPath.create({ path: "s1.prop1" }),
        oldValue: null,
        newValue: "prop New",
        valueType: DataTypeDef.String,
      }),
    },
    {
      type: AasSubmodelElements.File,
      item: File.create({
        idShort: "prop1",
        displayName: existingDisplayNames(),
        description: existingDescriptions(),
        contentType: "image/png",
      }),
      modifications: { ...sharedModifications, value: "path New", contentType: "image/jpeg" },
      expValueChange: FileValueChanged.create({
        path: IdShortPath.create({ path: "s1.prop1" }),
        oldValue: { value: null, contentType: "image/png" },
        newValue: { value: "path New", contentType: "image/jpeg" },
      }),
    },
    {
      type: AasSubmodelElements.SubmodelElementCollection,
      item: SubmodelElementCollection.create({
        idShort: "prop2",
        displayName: existingDisplayNames(),
        description: existingDescriptions(),
      }),
      modifications: { ...sharedModifications, value: [] },
    },
  ])(
    "should modify submodel element with type $type",
    ({ item, modifications, expValueChange }) => {
      const security = Security.create({});
      const submodel = Submodel.create({
        id: "s1",
        idShort: "s1",
        displayName: existingDisplayNames(),
        description: existingDescriptions(),
      });

      security.addPolicy(member, IdShortPath.create({ path: `${submodel.idShort}` }), [
        Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
        Permission.create({
          permission: Permissions.Create,
          kindOfPermission: PermissionKind.Allow,
        }),
      ]);

      security.addPolicy(
        member,
        IdShortPath.create({ path: `${submodel.idShort}.${item.idShort}` }),
        [
          Permission.create({
            permission: Permissions.Read,
            kindOfPermission: PermissionKind.Allow,
          }),
          Permission.create({
            permission: Permissions.Edit,
            kindOfPermission: PermissionKind.Allow,
          }),
        ],
      );

      const ability = security.defineAbilityForSubject(member);
      submodel.addSubmodelElement(item, { ability });
      submodel.modifySubmodelElement(
        { idShort: item.idShort, ...modifications },
        IdShortPath.create({ path: item.idShort }),
        { ability },
      );
      expect(item.toPlain()).toMatchObject({
        ...modifications,
      });
      const changes = submodel.tracker.stop();
      expect(changes).toContainEqual(
        DisplayNameChanged.create({
          path: IdShortPath.create({ path: `${submodel.idShort}.${item.idShort}` }),
          oldValue: existingDisplayNames(),
          newValue: newDisplayNames.map(LanguageText.fromPlain),
        }),
      );
      expect(changes).toContainEqual(
        DescriptionChanged.create({
          path: IdShortPath.create({ path: `${submodel.idShort}.${item.idShort}` }),
          oldValue: existingDescriptions(),
          newValue: newDescriptions.map(LanguageText.fromPlain),
        }),
      );
      if (expValueChange) {
        expect(changes).toContainEqual(expValueChange);
      }

      const anonymous = SubjectAttributes.create({ userRole: UserRole.ANONYMOUS });
      const abilityAnonymous = security.defineAbilityForSubject(anonymous);
      expect(() =>
        submodel.modifySubmodelElement(
          { idShort: item.idShort, ...modifications },
          IdShortPath.create({ path: item.idShort }),
          { ability: abilityAnonymous },
        ),
      ).toThrow(
        new ForbiddenError(`${prefixPermissionError} ${submodel.idShort}.${item.idShort}.`),
      );
    },
  );

  it("should modify submodel element list", () => {
    const submodel = Submodel.create({
      id: "s1",
      idShort: "s1",
      displayName: existingDisplayNames(),
      description: existingDescriptions(),
    });

    const security = Security.create({});
    security.addPolicy(member, IdShortPath.create({ path: `${submodel.idShort}` }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Edit, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Create, kindOfPermission: PermissionKind.Allow }),
    ]);
    const ability = security.defineAbilityForSubject(member);

    const listItem = SubmodelElementList.create({
      idShort: "list",
      displayName: existingDisplayNames(),
      description: existingDescriptions(),
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    submodel.addSubmodelElement(listItem, { ability });
    const collection = SubmodelElementCollection.create({
      idShort: "collection",
      displayName: existingDisplayNames(),
      description: existingDescriptions(),
    });
    listItem.addSubmodelElement(collection, { ability });
    const property = Property.create({
      idShort: "prop1",
      displayName: existingDisplayNames(),
      description: existingDescriptions(),
      valueType: DataTypeDef.String,
    });
    collection.addSubmodelElement(property, { ability });

    const modifications = {
      idShort: "list",
      displayName: newDisplayNames,
      description: newDescriptions,
      value: [
        {
          idShort: "collection",
          displayName: newDisplayNames,
          value: [{ idShort: "prop1", value: "prop New" }],
        },
      ],
    };

    submodel.modifySubmodelElement(modifications, IdShortPath.create({ path: "list" }), {
      ability,
    });
    expect(listItem.displayName).toEqual(newDisplayNames.map(LanguageText.fromPlain));
    expect(listItem.description).toEqual(newDescriptions.map(LanguageText.fromPlain));
    expect(collection.displayName).toEqual(newDisplayNames.map(LanguageText.fromPlain));
    expect(property.value).toEqual("prop New");
  });

  it("should modify reference element", () => {
    const submodel = Submodel.create({
      id: "s1",
      idShort: "s1",
      displayName: existingDisplayNames(),
      description: existingDescriptions(),
    });
    const security = Security.create({});
    security.addPolicy(member, IdShortPath.create({ path: `${submodel.idShort}` }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Create, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Edit, kindOfPermission: PermissionKind.Allow }),
    ]);
    const ability = security.defineAbilityForSubject(member);
    const initialValue = Reference.create({
      type: ReferenceTypes.ExternalReference,
      keys: [
        Key.create({
          type: KeyTypes.GlobalReference,
          value: "https://example.com/ref/1234567890",
        }),
      ],
    });

    const oldValue = Reference.fromPlain(initialValue.toPlain());

    const referenceElement = ReferenceElement.create({
      idShort: "ref",
      displayName: existingDisplayNames(),
      description: existingDescriptions(),
      value: initialValue,
    });

    submodel.addSubmodelElement(referenceElement, { ability });
    const modifications = {
      idShort: "ref",
      displayName: newDisplayNames,
      description: newDescriptions,
      value: {
        type: ReferenceTypes.ModelReference,
        keys: [
          { type: KeyTypes.AssetAdministrationShell, value: "https://example.com/aas/1234567890" },
        ],
      },
    };
    const path = IdShortPath.create({ path: "ref" });

    submodel.modifySubmodelElement(modifications, path, { ability });
    expect(referenceElement.displayName).toEqual(newDisplayNames.map(LanguageText.fromPlain));
    expect(referenceElement.description).toEqual(newDescriptions.map(LanguageText.fromPlain));
    expect(referenceElement.value?.type).toEqual(ReferenceTypes.ModelReference);
    expect(referenceElement.value?.keys[0].type).toEqual(KeyTypes.AssetAdministrationShell);
    expect(referenceElement.value?.keys[0].value).toEqual("https://example.com/aas/1234567890");

    const changes = submodel.tracker.stop();
    expect(changes[2]).toEqual(
      ReferenceElementValueChanged.create({
        path: IdShortPath.create({ path: "s1.ref" }),
        oldValue,
        newValue: Reference.create({
          type: ReferenceTypes.ModelReference,
          keys: [
            Key.create({
              type: KeyTypes.AssetAdministrationShell,
              value: "https://example.com/aas/1234567890",
            }),
          ],
        }),
      }),
    );

    submodel.modifySubmodelElement(
      {
        idShort: "ref",
      },
      path,
      { ability },
    );
    expect(referenceElement.value?.type).toEqual(ReferenceTypes.ModelReference);
    expect(referenceElement.value?.keys[0].type).toEqual(KeyTypes.AssetAdministrationShell);
    expect(referenceElement.value?.keys[0].value).toEqual("https://example.com/aas/1234567890");
    submodel.modifySubmodelElement(
      {
        idShort: "ref",
        value: null,
      },
      path,
      { ability },
    );
    expect(referenceElement.value).toBeNull();
  });

  it("should modify multi language property", () => {
    const submodel = Submodel.create({ id: "s1", idShort: "s1" });
    const security = Security.create({});
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    security.addPolicy(subject, IdShortPath.create({ path: submodel.idShort }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Create, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Edit, kindOfPermission: PermissionKind.Allow }),
    ]);
    const ability = security.defineAbilityForSubject(subject);
    const property = MultiLanguageProperty.create({
      idShort: "text",
      value: [LanguageText.create({ language: "en", text: "english" })],
    });
    submodel.addSubmodelElement(property, { ability });
    submodel.withTracking();
    const path = IdShortPath.create({ path: "text" });
    const displayName = [{ language: "en", text: "Text" }];

    submodel.modifySubmodelElement(
      { idShort: "text", displayName, value: [{ language: "de", text: "deutsch" }] },
      path,
      { ability },
    );
    expect(property.displayName).toEqual(displayName.map(LanguageText.fromPlain));
    expect(property.value).toEqual([LanguageText.create({ language: "de", text: "deutsch" })]);

    submodel.modifySubmodelElement({ idShort: "text" }, path, { ability });
    expect(property.value).toEqual([LanguageText.create({ language: "de", text: "deutsch" })]);

    submodel.modifySubmodelElement({ idShort: "text", value: [] }, path, { ability });
    expect(property.value).toEqual([]);

    expect(() =>
      submodel.modifySubmodelElement(
        {
          idShort: "text",
          value: [
            { language: "en", text: "first" },
            { language: "en", text: "second" },
          ],
        },
        path,
        { ability },
      ),
    ).toThrow(new ValueError("All language texts must have unique languages"));

    const valueChanges = submodel.tracker
      .stop()
      .filter((change) => change instanceof MultiLanguagePropertyValueChanged)
      .map((change) => change.toPlain().values);
    expect(valueChanges).toEqual([
      [
        { lng: "de", op: "add", oldValue: null, newValue: "deutsch" },
        { lng: "en", op: "remove", oldValue: "english", newValue: null },
      ],
      [{ lng: "de", op: "remove", oldValue: "deutsch", newValue: null }],
    ]);

    const anonymous = security.defineAbilityForSubject(
      SubjectAttributes.create({ userRole: UserRole.ANONYMOUS }),
    );
    expect(() =>
      submodel.modifySubmodelElement({ idShort: "text", value: [] }, path, { ability: anonymous }),
    ).toThrow(ForbiddenError);
  });

  it("should modify name of a multi language column in all rows", () => {
    const submodel = Submodel.create({ id: "s1", idShort: "s1" });
    const security = Security.create({});
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    security.addPolicy(subject, IdShortPath.create({ path: submodel.idShort }), [
      Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Create, kindOfPermission: PermissionKind.Allow }),
      Permission.create({ permission: Permissions.Edit, kindOfPermission: PermissionKind.Allow }),
    ]);
    const ability = security.defineAbilityForSubject(subject);
    const list = SubmodelElementList.create({
      idShort: "list",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    submodel.addSubmodelElement(list, { ability });
    const table = new TableExtension(list);
    table.addColumn(MultiLanguageProperty.create({ idShort: "text" }), { ability });
    table.addRow({ ability });
    const displayName = [{ language: "en", text: "Text" }];

    table.modifyColumn("text", { displayName }, { ability });

    const rows = table.rows;
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) {
      expect(row.getSubmodelElements()[0].displayName).toEqual(
        displayName.map(LanguageText.fromPlain),
      );
    }
  });
});
