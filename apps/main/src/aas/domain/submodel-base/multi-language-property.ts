import {
  AasSubmodelElements,
  AasSubmodelElementsType,
  KeyTypes,
  KeyTypesType,
  MultiLanguagePropertyJsonSchema,
} from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { IdShortPath } from "../common/id-short-path";
import { hasUniqueLanguagesOrFail, LanguageText } from "../common/language-text";
import { Qualifier } from "../common/qualififiable";
import { Reference } from "../common/reference";
import { ConvertToPlainOptions } from "../convertable-to-plain";
import { EmbeddedDataSpecification } from "../embedded-data-specification";
import { Extension } from "../extension";
import JsonVisitor from "../json-visitor";
import { IVisitor } from "../visitor";
import {
  copySubmodelElement,
  ISubmodelElement,
  SubmodelBaseProps,
  submodelBasePropsFromPlain,
} from "./submodel-base";
import { Pointer } from "./pointer";
import { ICopyOptions } from "../copy-options";
import { AccessResult } from "../security/access-allowed";

export class MultiLanguageProperty implements ISubmodelElement {
  private _displayName: Array<LanguageText>;
  private _description: Array<LanguageText>;
  private _value: Array<LanguageText>;
  private _parentPointer = Pointer.create({});

  private constructor(
    public readonly extensions: Extension[],
    public readonly category: string | null,
    public readonly idShort: string,
    displayName: Array<LanguageText>,
    description: Array<LanguageText>,
    public readonly semanticId: Reference | null,
    public readonly supplementalSemanticIds: Array<Reference>,
    public readonly qualifiers: Qualifier[],
    public readonly embeddedDataSpecifications: Array<EmbeddedDataSpecification>,
    value: LanguageText[],
    public readonly valueId: Reference | null = null,
  ) {
    this.displayName = displayName;
    this.description = description;
    this.value = value;
  }

  setParentPointer(parentPointer: Pointer): void {
    this._parentPointer = parentPointer;
  }

  getParentPointer(): Pointer {
    return this._parentPointer;
  }
  getPointer(): Pointer {
    return this._parentPointer.getPointerToElement(this);
  }

  getIdShortPath(): IdShortPath {
    return this._parentPointer.getIdShortPathToElement(this);
  }

  getReference(): Reference {
    return this._parentPointer.getReferenceToElement(this);
  }

  getKeyType(): KeyTypesType {
    return KeyTypes.MultiLanguageProperty;
  }

  set displayName(value: Array<LanguageText>) {
    hasUniqueLanguagesOrFail(value);
    this._displayName = value;
  }

  get displayName(): Array<LanguageText> {
    return this._displayName;
  }

  set description(value: Array<LanguageText>) {
    hasUniqueLanguagesOrFail(value);
    this._description = value;
  }

  get description(): Array<LanguageText> {
    return this._description;
  }

  set value(value: Array<LanguageText>) {
    hasUniqueLanguagesOrFail(value);
    this._value = value;
  }

  get value(): Array<LanguageText> {
    return this._value;
  }

  static create(
    data: SubmodelBaseProps & {
      extensions?: Extension[];
      value?: LanguageText[];
      valueId?: Reference | null;
    },
  ) {
    return new MultiLanguageProperty(
      data.extensions ?? [],
      data.category ?? null,
      data.idShort,
      data.displayName ?? [],
      data.description ?? [],
      data.semanticId ?? null,
      data.supplementalSemanticIds ?? [],
      data.qualifiers ?? [],
      data.embeddedDataSpecifications ?? [],
      data.value ?? [],
      data.valueId ?? null,
    );
  }

  static fromPlain(data: unknown): ISubmodelElement {
    const parsed = MultiLanguagePropertyJsonSchema.parse(data);
    const baseObjects = submodelBasePropsFromPlain(parsed);
    return new MultiLanguageProperty(
      parsed.extensions.map((e) => Extension.fromPlain(e)),
      baseObjects.category,
      baseObjects.idShort,
      baseObjects.displayName,
      baseObjects.description,
      baseObjects.semanticId,
      baseObjects.supplementalSemanticIds,
      baseObjects.qualifiers,
      baseObjects.embeddedDataSpecifications,
      parsed.value.map((l) => LanguageText.fromPlain(l)),
      parsed.valueId ? Reference.fromPlain(parsed.valueId) : undefined,
    );
  }

  accept<ContextT, R>(visitor: IVisitor<ContextT, R>, context?: ContextT): any {
    return visitor.visitMultiLanguageProperty(this, context);
  }

  copy(options?: ICopyOptions): AccessResult<ISubmodelElement> {
    return copySubmodelElement(this, options);
  }

  toPlain(options?: ConvertToPlainOptions): Record<string, any> {
    const jsonVisitor = new JsonVisitor(options);
    return this.accept(jsonVisitor, options?.context);
  }

  setSubmodelElements(_submodelElements: Array<ISubmodelElement>): void {}

  getSubmodelElements(): ISubmodelElement[] {
    return [];
  }

  addSubmodelElement(_submodelElement: ISubmodelElement): ISubmodelElement {
    throw new ValueError("MultiLanguageProperty cannot contain submodel elements");
  }

  deleteSubmodelElement(_idShort: string): ISubmodelElement {
    throw new ValueError("MultiLanguageProperty does not support to delete submodel elements");
  }

  getSubmodelElementType(): AasSubmodelElementsType {
    return AasSubmodelElements.MultiLanguageProperty;
  }
}
