import { Injectable, Logger } from "@nestjs/common";
import { ValueError } from "@open-dpp/exception";
import { TransactionService } from "../../../../database/transaction.service";
import { TraceabilityEventsService } from "../../../../traceability-events/infrastructure/traceability-events.service";
import {
  AccountsService,
  INCORRECT_PASSWORD_MESSAGE,
} from "../../../accounts/application/services/accounts.service";
import { AccountsRepository } from "../../../accounts/infrastructure/adapters/accounts.repository";
import { ApiKeysRepository } from "../../../api-keys/infrastructure/api-keys.repository";
import { SessionsRepository } from "../../../auth/infrastructure/adapters/sessions.repository";
import { TrustedClientGrantsRepository } from "../../../auth/infrastructure/adapters/trusted-client-grants.repository";
import { VerificationsRepository } from "../../../auth/infrastructure/adapters/verifications.repository";
import { EmailChangeRequestsRepository } from "../../../email-change-requests/infrastructure/adapters/email-change-requests.repository";
import { GuestAccessRepository } from "../../../guest-access/infrastructure/adapters/guest-access.repository";
import { InvitationsRepository } from "../../../organizations/infrastructure/adapters/invitations.repository";
import { MembersRepository } from "../../../organizations/infrastructure/adapters/members.repository";
import { UsersRepository } from "../../infrastructure/adapters/users.repository";

@Injectable()
export class UserDeletionService {
  private readonly logger = new Logger(UserDeletionService.name);

  constructor(
    private readonly accountsService: AccountsService,
    private readonly transactionService: TransactionService,
    private readonly usersRepository: UsersRepository,
    private readonly sessionsRepository: SessionsRepository,
    private readonly accountsRepository: AccountsRepository,
    private readonly trustedClientGrantsRepository: TrustedClientGrantsRepository,
    private readonly emailChangeRequestsRepository: EmailChangeRequestsRepository,
    private readonly verificationsRepository: VerificationsRepository,
    private readonly membersRepository: MembersRepository,
    private readonly invitationsRepository: InvitationsRepository,
    private readonly guestAccessRepository: GuestAccessRepository,
    private readonly apiKeysRepository: ApiKeysRepository,
    private readonly traceabilityEventsService: TraceabilityEventsService,
  ) {}

  /** A User deletes themselves and confirms it with their password. */
  async deleteSelf(userId: string, password: string): Promise<void> {
    if (!(await this.accountsService.verifyPassword(userId, password))) {
      throw new ValueError(INCORRECT_PASSWORD_MESSAGE);
    }
    await this.delete(userId);
  }

  /**
   * Deletes the User immediately and irreversibly: the User, their Accounts and everything else
   * that only exists for them, in one MongoDB transaction. Nothing refuses it. Every module
   * deletes its own data; a new place that stores something about a User gets a step here.
   *
   * Private, so that no caller can skip the confirmation: every way in is a public method that
   * confirms or authorizes the deletion first.
   */
  private async delete(userId: string): Promise<void> {
    await this.transactionService.withTransaction(async (options) => {
      const user = await this.usersRepository.findOneOrFail(userId, options);
      await this.sessionsRepository.deleteAllByUserId(userId, options);
      await this.accountsRepository.deleteAllByUserId(userId, options);
      await this.trustedClientGrantsRepository.deleteAllByUserId(userId, options);
      await this.emailChangeRequestsRepository.deleteByUserId(userId, options);
      await this.verificationsRepository.deleteAllByUserId(userId, options);
      // the organizations stay, even without an owner or any member
      await this.membersRepository.deleteAllByUserId(userId, options);
      await this.invitationsRepository.deleteAllByInviterIdOrEmail(userId, user.email, options);
      // the access the user gave to other people stays theirs
      await this.guestAccessRepository.deleteAllByEmailOrAcceptedUserId(
        user.email,
        userId,
        options,
      );
      // a key that is created while this runs stays, and the AuthGuard refuses it without its User
      await this.apiKeysRepository.deleteAllByUserId(userId, options);
      // the events stay with the user id, which nothing links to a person any more; this also
      // stores the pass after the commit as pending, so that it survives this process
      await this.traceabilityEventsService.eraseIpOfUser(userId, options);
      await this.usersRepository.deleteById(userId, options);
    });
    this.logger.log(`Deleted user ${userId}`);
    // An event that was stored while the transaction ran still has its ip: the transaction did
    // not see it, and its request still found the User. Every later event finds none.
    try {
      await this.traceabilityEventsService.finishIpErasures();
    } catch (error) {
      // The User is deleted, so the request succeeds. The pass stays pending and
      // TraceabilityEventsService runs it again, without this request.
      this.logger.warn(
        `Could not finish the ip erasure of user ${userId} yet, it is retried`,
        error,
      );
    }
  }
}
