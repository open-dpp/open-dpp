import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { convertToDomain, save } from "../../../lib/repositories";
import { InstanceSettings, InstanceSettingsDbProps } from "../../domain/instance-settings";
import {
  InstanceSettingsDocument,
  InstanceSettingsDocVersion,
  InstanceSettingsSchema,
} from "../schemas/instance-settings.schema";

@Injectable()
export class InstanceSettingsRepository {
  constructor(
    @InjectModel(InstanceSettingsSchema.name)
    private readonly model: Model<InstanceSettingsDocument>,
  ) {}

  async fromPlain(plain: unknown) {
    return InstanceSettings.loadFromDb(plain as InstanceSettingsDbProps);
  }

  async findOne(): Promise<InstanceSettings | null> {
    const document = await this.model.findOne();
    if (!document) {
      return null;
    }
    return convertToDomain(document, this.fromPlain.bind(this));
  }

  async save(settings: InstanceSettings): Promise<InstanceSettings> {
    // The generic save() writes what toPlain() returns; for the settings that is toDatabase()
    const persistable = { id: settings.id, toPlain: () => settings.toDatabase() };
    // Named explicitly: from a model of hydrated documents TypeScript infers the schema
    // class, which is no mongoose `Document` and so fails the helper's constraint.
    return await save<InstanceSettingsDocument, InstanceSettings>(
      persistable,
      this.model,
      InstanceSettingsDocVersion.v1_4_0,
      this.fromPlain.bind(this),
    );
  }
}
