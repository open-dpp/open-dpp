import { randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { SessionsService } from "../../../identity/auth/application/services/sessions.service";
import { OrganizationsService } from "../../../identity/organizations/application/services/organizations.service";
import { UsersService } from "../../../identity/users/application/services/users.service";
import { DateTime } from "../../../lib/date-time";
import { TemplateAssetsService } from "../../../templates/application/services/template-assets.service";
import type { PreparedOrganizationStart } from "../../domain/challenge";
import type { ChallengeSession } from "../../domain/challenge-session";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { ChallengeSessionEndingService } from "./challenge-session-ending.service";

/** A domain that can never receive mail (RFC 2606), so the address is recognisable at a glance. */
const THROWAWAY_EMAIL_DOMAIN = "challenge.invalid";

export interface PreparedOrganization {
  challengeSession: ChallengeSession;
  organizationId: string;
  /** The `Set-Cookie` values that sign the browser in as the throwaway User. */
  signInCookies: string[];
}

/**
 * Prepares what a Challenge that starts signed in needs: a throwaway User without a password, the
 * Organization, the official Templates and a sign-in until the time limit. The Challenge Session
 * names the User and the Organization as soon as each exists, so cleanup finds them even if a
 * later step fails. `signal` stops it before the next step once the start has given up.
 */
@Injectable()
export class PreparedOrganizationPreparation {
  constructor(
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    private readonly templateAssetsService: TemplateAssetsService,
    private readonly sessionsService: SessionsService,
    private readonly ending: ChallengeSessionEndingService,
  ) {}

  async prepare(
    challengeSession: ChallengeSession,
    start: PreparedOrganizationStart,
    signal: AbortSignal,
  ): Promise<PreparedOrganization> {
    signal.throwIfAborted();
    const user = await this.usersService.createPasswordlessUser({
      email: `participant-${randomBytes(8).toString("hex")}@${THROWAWAY_EMAIL_DOMAIN}`,
      firstName: challengeSession.nameForThrowawayUser(),
      lastName: "",
      preferredLanguage: challengeSession.language,
    });
    let current = await this.challengeSessionRepository.save(
      challengeSession.withUserBound(user.id, DateTime.now()),
    );

    signal.throwIfAborted();
    // Named before the official Templates arrive, which can take most of a minute
    const organization = await this.organizationsService.createOrganizationAsSystem(
      { name: start.organizationName, metadata: {} },
      user.id,
      async (created) => {
        current = await this.challengeSessionRepository.save(
          current.withOrganizationBound(created.id, DateTime.now()),
        );
      },
    );

    signal.throwIfAborted();
    const holdsTemplate = await this.templateAssetsService.holdsTemplateForAnyAsset(
      organization.id,
      start.requiredTemplateGlobalAssetIds,
    );
    if (!holdsTemplate) {
      throw new Error(
        `Organization ${organization.id} received none of the Templates the Challenge needs`,
      );
    }
    current = await this.challengeSessionRepository.save(current.withPrepared(DateTime.now()));

    signal.throwIfAborted();
    const signInCookies = await this.sessionsService.createSessionUntil(
      user.id,
      current.timeLimitAt,
    );
    await this.handOver(current.id, user.id);
    return { challengeSession: current, organizationId: organization.id, signInCookies };
  }

  /**
   * Switching Challenge Mode off during the preparation ends it, and then nobody stays signed in.
   * Checked once the sign-in exists: a switch-off before this point is seen here, one after it
   * revokes the sign-in itself. A failed check fails the start too, so its sign-in goes as well.
   */
  private async handOver(challengeSessionId: string, throwawayUserId: string): Promise<void> {
    try {
      await this.ending.assertMayHandOver(challengeSessionId);
    } catch (error) {
      await this.ending.signOut(throwawayUserId);
      throw error;
    }
  }
}
