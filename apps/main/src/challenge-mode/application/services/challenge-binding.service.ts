import { Injectable, Logger } from "@nestjs/common";
import { MembersRepository } from "../../../identity/organizations/infrastructure/adapters/members.repository";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { DateTime } from "../../../lib/date-time";
import type { Challenge } from "../../domain/challenge";
import { hashChallengeCookieToken } from "../../domain/challenge-cookie-token";
import { ChallengeRegistry } from "../../domain/challenge-registry";
import type { ChallengeSession } from "../../domain/challenge-session";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { retryOnAnyFailure } from "./retry";

/** What a binding makes of the Challenge Session it found, or null if it awaits nothing. */
type Binding = (
  challengeSession: ChallengeSession,
  challenge: Challenge,
  now: Date,
) => ChallengeSession | null;

/**
 * Binds what the Participant makes in a Challenge that starts before sign-up: the User who signs
 * up in their browser, then the first Organization that User creates. Only what a Challenge
 * Session names is ever treated as part of it, so binding never guesses. It never throws: whoever
 * signs up or creates an Organization must not notice it. After three failed tries it logs.
 */
@Injectable()
export class ChallengeBindingService {
  private readonly logger = new Logger(ChallengeBindingService.name);

  constructor(
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly registry: ChallengeRegistry,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly membersRepository: MembersRepository,
  ) {}

  /** The sign-up came from a browser whose Challenge cookie holds `challengeCookieToken`, if any. */
  async bindSignedUpUser(userId: string, challengeCookieToken: string | undefined): Promise<void> {
    if (!challengeCookieToken) {
      return;
    }
    const cookieTokenHash = hashChallengeCookieToken(challengeCookieToken);
    // A User left unbound stays an ordinary account: cleanup never touches what no record names
    await this.bindOnce(
      `User ${userId} (Challenge cookie hash ${cookieTokenHash})`,
      () => this.challengeSessionRepository.findOneByCookieTokenHash(cookieTokenHash),
      (challengeSession, challenge, now) =>
        challengeSession.awaitsSignedUpUser(challenge, now)
          ? challengeSession.withUserBound(userId, now)
          : null,
    );
  }

  /** The owner Member exists before `organization.created` fires. */
  async bindCreatedOrganization(organizationId: string): Promise<void> {
    let ownerId: string | undefined;
    await this.bindOnce(
      `Organization ${organizationId}`,
      async () => {
        const members = await this.membersRepository.findByOrganizationId(organizationId);
        ownerId = members.find((member) => member.isOwner())?.userId;
        return ownerId ? this.challengeSessionRepository.findOneByUserId(ownerId) : null;
      },
      (challengeSession, challenge, now) =>
        ownerId && challengeSession.awaitsOrganizationOf(challenge, ownerId, now)
          ? challengeSession.withOrganizationBound(organizationId, now)
          : null,
    );
  }

  /**
   * Finds the Challenge Session, lets `bind` decide and saves what it makes, from the start again
   * when anything fails. Switching off ends every Challenge Session; checking the switch here also
   * covers one that it missed.
   */
  private async bindOnce(
    subject: string,
    find: () => Promise<ChallengeSession | null>,
    bind: Binding,
  ): Promise<void> {
    let challengeSessionId: string | undefined;
    try {
      const settings = await this.instanceSettingsService.getSettings();
      if (!settings.challengeModeEnabled.value) {
        return;
      }
      await retryOnAnyFailure(async () => {
        const challengeSession = await find();
        const challenge = challengeSession && this.registry.find(challengeSession.challengeId);
        if (!challengeSession || !challenge) {
          return;
        }
        challengeSessionId = challengeSession.id;
        const bound = bind(challengeSession, challenge, DateTime.now());
        if (bound) {
          await this.challengeSessionRepository.save(bound);
        }
      });
    } catch (error) {
      this.logger.error(
        `Could not bind ${subject} to Challenge Session ${challengeSessionId ?? "(not loaded)"}`,
        error,
      );
    }
  }
}
