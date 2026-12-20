import type { Auth } from "better-auth";
import type { DbSessionOptions } from "../../../../database/query-options";
import { randomBytes } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import { ObjectId } from "mongodb";
import { Model } from "mongoose";
import { AUTH } from "../../../auth/auth.provider";
import { User } from "../../domain/user";
import { UserMapper } from "../mappers/user.mapper";
import { User as UserSchema } from "../schemas/user.schema";

@Injectable()
export class UsersRepository {
  private readonly logger = new Logger(UsersRepository.name);

  constructor(
    @InjectModel(UserSchema.name)
    private readonly userModel: Model<UserSchema>,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  async save(user: User, password?: string): Promise<User | null> {
    // If no password provided, generate a secure random one
    // This prevents empty password accounts while still allowing programmatic creation
    const generatedPassword = randomBytes(32).toString("base64url"); // 256-bit
    const finalPassword = password?.trim() ? password : generatedPassword;
    try {
      await (this.auth.api as any).createUser({
        body: {
          email: user.email, // required
          password: finalPassword, // required
          name:
            user.name ?? ([user.firstName, user.lastName].filter((n) => n != null).join(" ") || ""), // required
          role: "user",
          data: {
            firstName: user.firstName,
            lastName: user.lastName,
          },
        },
      });
      return this.findOneByEmail(user.email);
    } catch (error) {
      this.logger.error(`Failed to create user ${user.email}`, error);
      return null;
    }
  }

  async findOneOrFail(id: string, options?: DbSessionOptions) {
    const userEntity = await this.findOneById(id, options);
    if (!userEntity) {
      throw new NotFoundInDatabaseException(User.name);
    }
    return userEntity;
  }

  async findOneById(id: string, options?: DbSessionOptions): Promise<User | null> {
    if (!ObjectId.isValid(id)) {
      return null;
    }
    // Double check with try/catch in case isValid allows something that new ObjectId throws on,
    // though isValid handles most cases.
    try {
      const document = await this.userModel.findOne({ _id: new ObjectId(id) }, null, options);
      if (!document) return null;
      return UserMapper.toDomain(document);
    } catch (error) {
      // inside a transaction the error may be one the transaction retries on: pass it on
      if (options?.session) {
        throw error;
      }
      return null;
    }
  }

  /**
   * Whether the User exists. Unlike `findOneById` it passes a failed query on, for a caller that
   * acts on the absence of the User: false never stands for a query that failed.
   */
  async existsById(id: string): Promise<boolean> {
    if (!ObjectId.isValid(id)) {
      return false;
    }
    return (await this.userModel.exists({ _id: new ObjectId(id) })) !== null;
  }

  /**
   * Whether the User's email address is verified; `null` when there is no such User. Like
   * `existsById` it passes a failed query on, for a caller that refuses on the answer: neither
   * `false` nor `null` ever stands for a query that failed.
   */
  async isEmailVerified(id: string): Promise<boolean | null> {
    if (!ObjectId.isValid(id)) {
      return null;
    }
    const document = await this.userModel.findOne({ _id: new ObjectId(id) }, { emailVerified: 1 });
    return document ? document.emailVerified === true : null;
  }

  async deleteById(id: string, options?: DbSessionOptions): Promise<void> {
    if (!ObjectId.isValid(id)) {
      return;
    }
    await this.userModel.deleteOne({ _id: new ObjectId(id) }, options);
  }

  async findOneByEmail(email: string): Promise<User | null> {
    const document = await this.userModel.findOne({ email: { $eq: email } });
    if (!document) return null;
    return UserMapper.toDomain(document);
  }

  async findAllByIds(ids: string[]): Promise<User[]> {
    // Filter valid IDs first to avoid throwing
    const validIds = ids.filter((id) => ObjectId.isValid(id));

    if (validIds.length === 0) {
      return [];
    }

    const objectIds = validIds.map((id) => new ObjectId(id));
    const documents = await this.userModel.find({ _id: { $in: objectIds } });
    return documents.map((doc) => UserMapper.toDomain(doc));
  }

  async update(user: User, options?: DbSessionOptions): Promise<User | null> {
    if (!ObjectId.isValid(user.id)) {
      return null;
    }
    // `email` is intentionally excluded from the $set: only better-auth writes it
    const { _id, email: _email, ...fields } = UserMapper.toPersistence(user);
    const document = await this.userModel.findOneAndUpdate(
      { _id: new ObjectId(user.id) },
      { $set: fields },
      { new: true, session: options?.session },
    );
    if (!document) return null;
    return UserMapper.toDomain(document);
  }
}
