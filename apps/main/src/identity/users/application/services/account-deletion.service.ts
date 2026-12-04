import { Injectable, Logger } from "@nestjs/common";
import { ValueError } from "@open-dpp/exception";
import {
  AccountsService,
  INCORRECT_PASSWORD_MESSAGE,
} from "../../../accounts/application/services/accounts.service";
import { AccountErasureRepository } from "../../infrastructure/adapters/account-erasure.repository";

@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly accountsService: AccountsService,
    private readonly accountErasureRepository: AccountErasureRepository,
  ) {}

  /** The user deletes their own account and confirms it with their password. */
  async deleteOwnAccount(userId: string, password: string): Promise<void> {
    if (!(await this.accountsService.verifyPassword(userId, password))) {
      throw new ValueError(INCORRECT_PASSWORD_MESSAGE);
    }
    await this.deleteAccount(userId);
  }

  /** Deletes the account immediately and irreversibly. Nothing refuses it. */
  async deleteAccount(userId: string): Promise<void> {
    await this.accountErasureRepository.erase(userId);
    this.logger.log(`Deleted the account of user ${userId}`);
  }
}
