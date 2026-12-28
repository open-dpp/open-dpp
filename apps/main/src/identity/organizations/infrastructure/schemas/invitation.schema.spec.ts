import { Connection, Model, Types } from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getConnectionToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../../../database/config";
import { InvitationStatus } from "../../domain/invitation-status.enum";
import { MemberRole } from "../../domain/member-role.enum";
import { InvitationDoc, InvitationSchema } from "./invitation.schema";

describe("invitationSchema", () => {
  let mongoConnection: Connection;
  let InvitationModel: Model<InvitationDoc>;
  let module: TestingModule;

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
        MongooseModule.forFeature([{ name: InvitationDoc.name, schema: InvitationSchema }]),
      ],
    }).compile();
    mongoConnection = module.get<Connection>(getConnectionToken());
    InvitationModel = mongoConnection.model<InvitationDoc>(InvitationDoc.name, InvitationSchema);
  });

  afterEach(async () => {
    const collections = mongoConnection.collections;
    for (const key in collections) {
      const collection = collections[key];
      await collection.deleteMany({});
    }
  });

  afterAll(async () => {
    await mongoConnection.dropDatabase();
    await module.close();
  });

  it("should create an invitation document", async () => {
    const invitationData = {
      _id: new Types.ObjectId().toHexString(),
      email: "test@example.com",
      inviterId: "user-123",
      organizationId: "org-123",
      role: MemberRole.OWNER,
      status: InvitationStatus.PENDING,
      createdAt: new Date(),
      expiresAt: new Date(),
    };

    const invitation = new InvitationModel(invitationData);
    const savedInvitation = await invitation.save();

    expect(savedInvitation._id.toHexString()).toBe(invitationData._id);
    expect(savedInvitation.email).toBe(invitationData.email);
    expect(savedInvitation.role).toBe(invitationData.role);
  });

  it("deletes invitations once they have expired", async () => {
    await InvitationModel.syncIndexes();

    const indexes = await InvitationModel.collection.indexes();

    const ttlIndex = indexes.find((index) => index.name === "expiresAt_1");
    expect(ttlIndex?.key).toEqual({ expiresAt: 1 });
    expect(ttlIndex?.expireAfterSeconds).toBe(0);
  });

  it("should validate required fields", async () => {
    const invitation = new InvitationModel({});

    let err: any;
    try {
      await invitation.save();
    } catch (error) {
      err = error;
    }

    expect(err).toBeDefined();
    expect(err.errors.email).toBeDefined();
    expect(err.errors.inviterId).toBeDefined();
    expect(err.errors.organizationId).toBeDefined();
    expect(err.errors.role).toBeDefined();
  });

  it("should fail if role is invalid", async () => {
    const invitationData = {
      _id: "invitation-invalid-role",
      email: "test@example.com",
      inviterId: "user-123",
      organizationId: "org-123",
      role: "INVALID_ROLE",
      status: InvitationStatus.PENDING,
      createdAt: new Date(),
      expiresAt: new Date(),
    };

    const invitation = new InvitationModel(invitationData);
    let err: any;
    try {
      await invitation.save();
    } catch (error) {
      err = error;
    }

    expect(err).toBeDefined();
    expect(err.errors.role).toBeDefined();
  });
});
