import { AccessCode, type AccessCodePlain } from "../../domain/access-code";
import type { AccessCodeSchemaVersionType } from "../schemas/access-code.schema";

export type AccessCodePersistence = Omit<AccessCodePlain, "id"> & {
  _id: string;
  _schemaVersion?: AccessCodeSchemaVersionType;
};

export class AccessCodeMapper {
  static toPersistence(accessCode: AccessCode): AccessCodePersistence {
    const { id, ...rest } = accessCode.toPlain();
    return { _id: id, ...rest };
  }

  static toDomain(persistence: AccessCodePersistence): AccessCode {
    const { _id, _schemaVersion, ...rest } = persistence;
    return AccessCode.fromPlain({ ...rest, id: _id });
  }
}
