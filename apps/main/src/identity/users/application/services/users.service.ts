import type { Auth } from "better-auth";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { DisplayLanguageType, UpdateProfileDto } from "@open-dpp/dto";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import { AUTH } from "../../../auth/auth.provider";
import { deriveDisplayName, User } from "../../domain/user";
import { UserRole, UserRoleType } from "../../domain/user-role.enum";
import { UsersRepository } from "../../infrastructure/adapters/users.repository";

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  private async sendPasswordResetEmail(email: string): Promise<void> {
    await this.auth.api.requestPasswordReset({
      body: { email, redirectTo: "/password-reset" },
    });
  }

  private async sendVerificationEmail(
    email: string,
    callbackPath = "/email-verified",
  ): Promise<void> {
    await this.auth.api.sendVerificationEmail({
      body: { email, callbackURL: callbackPath },
    });
  }

  /**
   * A User with a verified address and no password, so without a credential Account. Nobody can
   * sign in as them except through a session the backend creates. It goes through better-auth,
   * unlike `createUser`, so that better-auth's user hooks run, as for every sign-up.
   */
  async createPasswordlessUser(props: {
    email: string;
    firstName: string;
    lastName: string;
    preferredLanguage: DisplayLanguageType;
  }): Promise<User> {
    const created = await (this.auth.api as any).createUser({
      body: {
        email: props.email,
        name: deriveDisplayName(props.firstName, props.lastName) ?? props.firstName,
        role: UserRole.USER,
        data: {
          firstName: props.firstName,
          lastName: props.lastName,
          preferredLanguage: props.preferredLanguage,
          emailVerified: true,
        },
      },
    });
    return this.findOneOrFail(created.user.id);
  }

  async createUser(email: string, firstName?: string, lastName?: string): Promise<User> {
    const user = User.create({
      email,
      firstName: firstName ?? "",
      lastName: lastName ?? "",
      role: UserRole.USER,
    });
    const saved = await this.usersRepository.save(user);
    if (!saved) {
      throw new Error(`Failed to save user with email ${email}`);
    }
    try {
      await this.sendPasswordResetEmail(email);
    } catch (error) {
      this.logger.error(
        `User ${saved.id} was created but the password-reset email failed to send. The user cannot log in until an admin re-triggers the reset email.`,
        error,
      );
    }
    try {
      await this.sendVerificationEmail(email);
    } catch (error) {
      this.logger.error(
        `User ${saved.id} was created but the verification email failed to send. An admin can re-trigger it later.`,
        error,
      );
    }
    return saved;
  }

  async resendPasswordResetEmail(id: string): Promise<User> {
    const user = await this.findOneOrFail(id);
    await this.sendPasswordResetEmail(user.email);
    return user;
  }

  /** `callbackPath` is where the link of the mail leads to after the verification. */
  async resendVerificationEmail(id: string, callbackPath?: string): Promise<User> {
    const user = await this.findOneOrFail(id);
    await this.sendVerificationEmail(user.email, callbackPath);
    return user;
  }

  async findOne(id: string) {
    return this.usersRepository.findOneById(id);
  }

  async findOneOrFail(id: string) {
    return await this.usersRepository.findOneOrFail(id);
  }

  async findAllByIds(ids: Array<string>): Promise<User[]> {
    return this.usersRepository.findAllByIds(ids);
  }

  async setUserEmailVerified(email: string, emailVerified: boolean): Promise<User> {
    const user = await this.usersRepository.findOneByEmail(email);
    if (!user) {
      throw new NotFoundInDatabaseException(User.name, email);
    }
    const updatedUser = user.withEmailVerified(emailVerified);
    const saved = await this.usersRepository.update(updatedUser);
    if (!saved) {
      throw new NotFoundInDatabaseException(User.name, user.id);
    }
    return saved;
  }

  async setUserRole(id: string, role: UserRoleType): Promise<User> {
    const user = await this.findOneOrFail(id);
    const updatedUser = user.withRole(role);
    const saved = await this.usersRepository.update(updatedUser);
    if (!saved) {
      throw new NotFoundInDatabaseException(User.name, id);
    }
    return saved;
  }

  async getMe(userId: string): Promise<User> {
    return this.usersRepository.findOneOrFail(userId);
  }

  async updateProfile(userId: string, patch: UpdateProfileDto): Promise<User> {
    const user = await this.usersRepository.findOneOrFail(userId);
    let next = user;
    if (patch.firstName !== undefined || patch.lastName !== undefined) {
      next = next.withName(patch.firstName ?? user.firstName, patch.lastName ?? user.lastName);
    }
    if (patch.preferredLanguage !== undefined) {
      next = next.withPreferredLanguage(patch.preferredLanguage);
    }
    if (next === user) {
      return user;
    }
    const saved = await this.usersRepository.update(next);
    if (!saved) {
      throw new NotFoundInDatabaseException(User.name, userId);
    }
    return saved;
  }
}
