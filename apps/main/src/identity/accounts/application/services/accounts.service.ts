import type { Auth } from "better-auth";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { ValueError } from "@open-dpp/exception";
import { AUTH } from "../../../auth/auth.provider";
import { AccountsRepository } from "../../infrastructure/adapters/accounts.repository";

const INCORRECT_PASSWORD_MESSAGE = "Current password is incorrect";

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    private readonly accountsRepository: AccountsRepository,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  async verifyPassword(userId: string, plaintext: string): Promise<boolean> {
    try {
      const account = await this.accountsRepository.findCredentialByUserId(userId);
      if (!account?.password) {
        return false;
      }
      const context = await this.auth.$context;
      return await context.password.verify({ hash: account.password, password: plaintext });
    } catch (error) {
      this.logger.error(`verifyPassword: credential verification failed for ${userId}`, error);
      throw error;
    }
  }

  /**
   * Lets a User confirm a sensitive change with their current password. Every flow that asks for
   * it answers a wrong one with the same error.
   */
  async assertCorrectPassword(userId: string, plaintext: string): Promise<void> {
    if (!(await this.verifyPassword(userId, plaintext))) {
      throw new ValueError(INCORRECT_PASSWORD_MESSAGE);
    }
  }
}
