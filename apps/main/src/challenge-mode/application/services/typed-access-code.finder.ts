import { Inject, Injectable } from "@nestjs/common";
import {
  type AccessCode,
  type AccessCodeHasher,
  AccessCodeNotValidError,
  readTypedAccessCode,
} from "../../domain/access-code";
import { AccessCodeRepository } from "../../infrastructure/adapters/access-code.repository";
import { ACCESS_CODE_HASHER } from "./access-codes.service";

/** Finds the Access Code a Participant typed, wherever one is typed: the start and withdrawal. */
@Injectable()
export class TypedAccessCodeFinder {
  constructor(
    private readonly accessCodeRepository: AccessCodeRepository,
    @Inject(ACCESS_CODE_HASHER) private readonly hasher: AccessCodeHasher,
  ) {}

  /**
   * Reads the typed code leniently. A code that is no code or was never issued gets the one
   * `AccessCodeNotValidError`, so a guess learns nothing.
   */
  async find(typedCode: string): Promise<AccessCode> {
    const characters = readTypedAccessCode(typedCode);
    const accessCode = characters
      ? await this.accessCodeRepository.findOneByCodeHash(this.hasher.hash(characters))
      : null;
    if (!accessCode) {
      throw new AccessCodeNotValidError();
    }
    return accessCode;
  }
}
