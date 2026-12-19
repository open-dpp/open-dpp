import { ChallengeSession, type ChallengeSessionPlain } from "../../domain/challenge-session";
import type { ChallengeSessionSchemaVersionType } from "../schemas/challenge-session.schema";

export type ChallengeSessionPersistence = Omit<ChallengeSessionPlain, "id"> & {
  _id: string;
  _schemaVersion?: ChallengeSessionSchemaVersionType;
};

export class ChallengeSessionMapper {
  // Fields that are not set are undefined and therefore not stored in the document.
  static toPersistence(session: ChallengeSession): ChallengeSessionPersistence {
    const { id, ...rest } = session.toPlain();
    return { _id: id, ...rest };
  }

  static toDomain(persistence: ChallengeSessionPersistence): ChallengeSession {
    const { _id, _schemaVersion, ...rest } = persistence;
    return ChallengeSession.fromPlain({ ...rest, id: _id, revision: persistence.revision ?? 0 });
  }
}
