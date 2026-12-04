import { Injectable, Logger } from "@nestjs/common";
import { ValueError } from "@open-dpp/exception";
import {
  AccountsService,
  INCORRECT_PASSWORD_MESSAGE,
} from "../../../accounts/application/services/accounts.service";
import { UserErasureRepository } from "../../infrastructure/adapters/user-erasure.repository";

@Injectable()
export class UserDeletionService {
  private readonly logger = new Logger(UserDeletionService.name);

  constructor(
    private readonly accountsService: AccountsService,
    private readonly userErasureRepository: UserErasureRepository,
  ) {}

  /** A User deletes themselves and confirms it with their password. */
  async deleteSelf(userId: string, password: string): Promise<void> {
    if (!(await this.accountsService.verifyPassword(userId, password))) {
      throw new ValueError(INCORRECT_PASSWORD_MESSAGE);
    }
    await this.delete(userId);
  }

  /** Deletes the User immediately and irreversibly. Nothing refuses it. */
  async delete(userId: string): Promise<void> {
    await this.userErasureRepository.erase(userId);
    this.logger.log(`Deleted user ${userId}`);
  }
}
