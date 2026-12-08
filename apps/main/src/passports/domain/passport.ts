import { randomUUID } from "node:crypto";
import {
  DigitalProductDocumentTypes,
  DigitalProductDocumentTypesType,
  PassportDtoSchema,
} from "@open-dpp/dto";
import { IDigitalProductDocument } from "../../digital-product-document/domain/digital-product-document";
import { Environment } from "../../aas/domain/environment";
import { EuSemantic } from "../../digital-product-document/domain/eu-semantic";
import { IPersistable } from "../../aas/domain/persistable";
import {
  archiveDpp,
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
  IDigitalProductDocumentStatusChangeable,
  publishDpp,
  restoreDpp,
} from "../../digital-product-document/domain/digital-product-document-status";
import {
  assertModeAllowsDataEdit,
  assertModeAllowsStructureEdit,
  PassportEditingMode,
  PassportEditingModeType,
} from "../../digital-product-document/domain/editing-mode";
import { DateTime } from "../../lib/date-time";
import { HasCreatedAt } from "../../lib/has-created-at";
import { UniqueProductIdentifier } from "../../unique-product-identifier/domain/unique.product.identifier";
import {
  ChangeTracker,
  ITrackable,
  withTrackingHelper,
} from "../../activity-history/domain/change-tracker";
import { DigitalProductDocumentStatusChanged } from "../../activity-history/domain/change-events/digital-product-document-status-changed";
import { ValueError } from "@open-dpp/exception";

export class Passport
  implements
    IPersistable,
    IDigitalProductDocument,
    HasCreatedAt,
    IDigitalProductDocumentStatusChangeable,
    ITrackable
{
  readonly tracker = ChangeTracker.create();

  private constructor(
    public readonly id: string,
    public readonly organizationId: string,
    public readonly templateId: string | null,
    public readonly environment: Environment,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    private lastStatusChange: DigitalProductDocumentStatusChange,
    private editingMode: PassportEditingModeType,
    public readonly euSemantic: EuSemantic | null,
  ) {}

  static create(data: {
    id?: string;
    organizationId: string;
    templateId?: string;
    environment: Environment;
    createdAt?: Date;
    updatedAt?: Date;
    lastStatusChange?: DigitalProductDocumentStatusChange;
    editingMode?: PassportEditingModeType;
    euSemantic?: EuSemantic | null;
  }) {
    const now = DateTime.now();

    return new Passport(
      data.id ?? randomUUID(),
      data.organizationId,
      data.templateId ?? null,
      data.environment,
      data.createdAt ?? now,
      data.updatedAt ?? now,
      data.lastStatusChange ?? DigitalProductDocumentStatusChange.create({}),
      data.editingMode ?? PassportEditingMode.Full,
      data.euSemantic ?? null,
    );
  }

  static fromPlain(data: unknown) {
    const parsed = PassportDtoSchema.parse(data);
    return new Passport(
      parsed.id,
      parsed.organizationId,
      parsed.templateId,
      Environment.fromPlain(parsed.environment),
      new Date(parsed.createdAt),
      new Date(parsed.updatedAt),
      DigitalProductDocumentStatusChange.fromPlain(parsed.lastStatusChange),
      parsed.editingMode,
      parsed.euSemantic ? EuSemantic.create(parsed.euSemantic) : null,
    );
  }

  withTracking(changeTracker?: ChangeTracker) {
    const result = withTrackingHelper(changeTracker, this);
    this.environment.withTracking(result.tracker);
    return result;
  }

  toPlain() {
    return {
      id: this.id,
      organizationId: this.organizationId,
      environment: this.environment.toPlain(),
      templateId: this.templateId,
      createdAt: this.createdAt.toISOString(),
      updatedAt: this.updatedAt.toISOString(),
      lastStatusChange: this.lastStatusChange.toPlain(),
      editingMode: this.editingMode,
      ...(this.euSemantic && { euSemantic: this.euSemantic.toPlain() }),
    };
  }

  getEnvironment(): Environment {
    return this.environment;
  }

  getType(): DigitalProductDocumentTypesType {
    return DigitalProductDocumentTypes.Passport;
  }

  getOrganizationId(): string {
    return this.organizationId;
  }

  createUniqueProductIdentifier(): UniqueProductIdentifier {
    return UniqueProductIdentifier.create({
      referenceId: this.id,
    });
  }

  getLastStatusChange(): DigitalProductDocumentStatusChange {
    return this.lastStatusChange;
  }

  getEditingMode(): PassportEditingModeType {
    return this.editingMode;
  }

  assertStructureEditable(): void {
    this.assertNotArchived();
    assertModeAllowsStructureEdit(this.editingMode, `Passport ${this.id}`);
  }

  assertDataEditable(): void {
    this.assertNotArchived();
    assertModeAllowsDataEdit(this.editingMode, `Passport ${this.id}`);
  }

  private assertNotArchived(): void {
    if (this.isArchived()) {
      throw new ValueError("Cannot modify an archived digital product document");
    }
  }

  publish() {
    this.setLastStatusChange(publishDpp(this.lastStatusChange));
  }

  archive() {
    this.setLastStatusChange(archiveDpp(this.lastStatusChange));
  }

  restore() {
    this.setLastStatusChange(restoreDpp(this.lastStatusChange));
  }

  isPublished(): boolean {
    return this.lastStatusChange.currentStatus === DigitalProductDocumentStatus.Published;
  }

  isArchived(): boolean {
    return this.lastStatusChange.currentStatus === DigitalProductDocumentStatus.Archived;
  }

  isDraft(): boolean {
    return this.lastStatusChange.currentStatus === DigitalProductDocumentStatus.Draft;
  }

  private setLastStatusChange(lastStatusChange: DigitalProductDocumentStatusChange) {
    this.lastStatusChange = lastStatusChange;
    this.tracker.track(
      DigitalProductDocumentStatusChanged.create({
        digitalProductDocumentStatusChange: lastStatusChange,
      }),
    );
  }
}
