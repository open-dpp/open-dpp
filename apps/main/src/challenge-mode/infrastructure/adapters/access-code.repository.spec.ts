import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { ConflictError, NotFoundInDatabaseException } from "@open-dpp/exception";
import { generateMongoConfig } from "../../../database/config";
import { AccessCode, type AccessCodeHasher } from "../../domain/access-code";
import { firstPassport } from "../../domain/definitions/first-passport";
import { AccessCodeDoc, AccessCodeSchema } from "../schemas/access-code.schema";
import { AccessCodeRepository } from "./access-code.repository";

const ISSUED_AT = new Date("2027-03-01T09:00:00.000Z");
const A_DAY_LATER = new Date("2027-03-02T09:00:00.000Z");

/** Hashes the characters as they are, so each test can look its code up by them. */
const hasher: AccessCodeHasher = { hash: (characters) => `hashed:${characters}` };

function issue() {
  return AccessCode.issue(
    {
      challenge: firstPassport,
      challengeModeEnabled: true,
      issuedByUserId: "admin-1",
      issuedAt: ISSUED_AT,
    },
    hasher,
  );
}

describe("AccessCodeRepository", () => {
  let module: TestingModule;
  let repository: AccessCodeRepository;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({
            ...generateMongoConfig(configService),
          }),
          inject: [EnvService],
        }),
        MongooseModule.forFeature([{ name: AccessCodeDoc.name, schema: AccessCodeSchema }]),
      ],
      providers: [AccessCodeRepository],
    }).compile();

    repository = module.get(AccessCodeRepository);
  });

  afterAll(async () => {
    await module.close();
  });

  it("stores a new code as revision 0", async () => {
    const { accessCode } = issue();

    const inserted = await repository.insert(accessCode);

    expect(inserted.revision).toBe(0);
    expect((await repository.findOneByIdOrFail(accessCode.id)).toPlain()).toEqual(
      inserted.toPlain(),
    );
  });

  it("finds a code by the hash of its characters", async () => {
    const { accessCode, code } = issue();
    await repository.insert(accessCode);

    const found = await repository.findOneByCodeHash(hasher.hash(code.replace("-", "")));

    expect(found?.id).toBe(accessCode.id);
    expect(await repository.findOneByCodeHash("hashed:NOSUCHCODE")).toBeNull();
  });

  it("saves a redeemed code with its use and the next revision", async () => {
    const { accessCode } = issue();
    const inserted = await repository.insert(accessCode);

    const saved = await repository.save(
      inserted.redeemFor(firstPassport.id, "session-1", A_DAY_LATER),
    );

    expect(saved.revision).toBe(1);
    const found = await repository.findOneByIdOrFail(accessCode.id);
    expect(found.use).toEqual({ at: A_DAY_LATER, challengeSessionId: "session-1" });
  });

  it("drops the use again when a released code is saved", async () => {
    const { accessCode } = issue();
    const inserted = await repository.insert(accessCode);
    const used = await repository.save(
      inserted.redeemFor(firstPassport.id, "session-1", A_DAY_LATER),
    );

    await repository.save(used.releasedFrom({ id: "session-1" }));

    const found = await repository.findOneByIdOrFail(accessCode.id);
    expect(found.use).toBeUndefined();
    expect(found.stateAt(A_DAY_LATER)).toBe("unused");
  });

  it("lets only one of two starts racing on one code use it", async () => {
    const { accessCode } = issue();
    const inserted = await repository.insert(accessCode);

    const results = await Promise.allSettled([
      repository.save(inserted.redeemFor(firstPassport.id, "session-1", A_DAY_LATER)),
      repository.save(inserted.redeemFor(firstPassport.id, "session-2", A_DAY_LATER)),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.reason).toBeInstanceOf(ConflictError);
  });

  it("refuses an admin's delete of a code that was used after it was read", async () => {
    const { accessCode } = issue();
    const readByAdmin = await repository.insert(accessCode);
    await repository.save(readByAdmin.redeemFor(firstPassport.id, "session-1", A_DAY_LATER));

    await expect(repository.delete(readByAdmin)).rejects.toThrow(ConflictError);
    expect((await repository.findOneByIdOrFail(accessCode.id)).use).toBeDefined();
  });

  it("deletes a code that is unchanged since it was read", async () => {
    const { accessCode } = issue();
    const inserted = await repository.insert(accessCode);

    await repository.delete(inserted);

    await expect(repository.findOneByIdOrFail(accessCode.id)).rejects.toThrow(
      NotFoundInDatabaseException,
    );
  });
});
