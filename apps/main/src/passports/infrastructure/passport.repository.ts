import type { Model as MongooseModel } from "mongoose";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { NotFoundInDatabaseException } from "@open-dpp/exception";

import { DbSessionOptions } from "../../database/query-options";
import { DigitalProductDocumentStatus } from "../../digital-product-document/domain/digital-product-document-status";
import { PassportEditingMode } from "../../digital-product-document/domain/editing-mode";
import {
  findAllByOrganizationId,
  findByIds,
  findOne,
  findOneOrFail,
  FindOptions,
  save,
} from "../../lib/repositories";
import { PagingResult } from "../../pagination/paging-result";
import { Passport } from "../domain/passport";
import { PassportDoc, PassportDocVersion } from "./passport.schema";
import { IDigitalProductDocumentRepository } from "../../digital-product-document/infrastructure/digital-product-document-repository.interface";

export type PassportFindOptions = FindOptions & {
  filter?: NonNullable<FindOptions["filter"]> & { templateIds?: ReadonlyArray<string> };
};

@Injectable()
export class PassportRepository implements IDigitalProductDocumentRepository<Passport> {
  private passportDoc: MongooseModel<PassportDoc>;

  constructor(
    @InjectModel(PassportDoc.name)
    passportDoc: MongooseModel<PassportDoc>,
  ) {
    this.passportDoc = passportDoc;
  }

  async fromPlain(plain: any) {
    return Passport.fromPlain(plain);
  }

  migrate1_0_0To1_1_0(plain: any) {
    return {
      ...plain,
      lastStatusChange: {
        ...plain.lastStatusChange,
        currentStatus: DigitalProductDocumentStatus.Draft,
      },
      _schemaVersion: PassportDocVersion.v1_1_0,
    };
  }

  migrate1_1_0To1_2_0(plain: any) {
    return {
      ...plain,
      editingMode: PassportEditingMode.Full,
      _schemaVersion: PassportDocVersion.v1_2_0,
    };
  }

  /** 1.3.0 adds the optional EU semantic marking; older passports have none. */
  migrate1_2_0To1_3_0(plain: any) {
    return {
      ...plain,
      _schemaVersion: PassportDocVersion.v1_3_0,
    };
  }

  async fromPlainWithMigration(plain: any): Promise<Passport> {
    let migratedVersion = plain;
    if (
      !migratedVersion._schemaVersion ||
      migratedVersion._schemaVersion === PassportDocVersion.v1_0_0
    ) {
      migratedVersion = this.migrate1_0_0To1_1_0(migratedVersion);
    }
    if (migratedVersion._schemaVersion === PassportDocVersion.v1_1_0) {
      migratedVersion = this.migrate1_1_0To1_2_0(migratedVersion);
    }
    if (migratedVersion._schemaVersion === PassportDocVersion.v1_2_0) {
      migratedVersion = this.migrate1_2_0To1_3_0(migratedVersion);
    }
    return this.fromPlain(migratedVersion);
  }

  async save(passport: Passport, options?: DbSessionOptions) {
    return await save(
      passport,
      this.passportDoc,
      PassportDocVersion.v1_3_0,
      this.fromPlain.bind(this),
      undefined,
      options,
    );
  }

  async findOneOrFail(id: string) {
    return await findOneOrFail(id, this.passportDoc, this.fromPlainWithMigration.bind(this));
  }

  async findOne(id: string) {
    return await findOne(id, this.passportDoc, this.fromPlainWithMigration.bind(this));
  }

  async findAllByOrganizationId(
    organizationId: string,
    options?: PassportFindOptions,
  ): Promise<PagingResult<Passport>> {
    const templateIds = options?.filter?.templateIds;
    return await findAllByOrganizationId(
      this.passportDoc,
      this.fromPlainWithMigration.bind(this),
      organizationId,
      options,
      templateIds && templateIds.length > 0 ? { templateId: { $in: [...templateIds] } } : {},
    );
  }

  /** With `createdSince`, only the passports created at that moment or later. */
  async countByOrganizationId(
    organizationId: string,
    options?: DbSessionOptions & { createdSince?: Date },
  ): Promise<number> {
    return await this.passportDoc
      .countDocuments({
        organizationId,
        ...(options?.createdSince && { createdAt: { $gte: options.createdSince } }),
      })
      .session(options?.session ?? null)
      .exec();
  }

  async findByIds(ids: string[]): Promise<Map<string, Passport>> {
    return await findByIds(ids, this.passportDoc, this.fromPlainWithMigration.bind(this));
  }

  async deleteById(id: string, options?: DbSessionOptions): Promise<void> {
    await this.passportDoc.findByIdAndDelete(id, options);
  }

  /** Fails if no passport with this id is left, because another request deleted it first. */
  async deleteByIdOrFail(id: string, options?: DbSessionOptions): Promise<void> {
    const deleted = await this.passportDoc.findByIdAndDelete(id, options);
    if (!deleted) {
      throw new NotFoundInDatabaseException(this.passportDoc.modelName);
    }
  }
}
