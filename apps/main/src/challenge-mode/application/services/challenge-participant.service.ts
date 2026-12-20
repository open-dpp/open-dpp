import { Injectable, Logger } from "@nestjs/common";
import type { CarrierExportFormatType } from "@open-dpp/dto";
import { NotFoundError } from "@open-dpp/exception";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { DateTime } from "../../../lib/date-time";
import type { Challenge, TaskCondition } from "../../domain/challenge";
import {
  hashChallengeCookieToken,
  NoChallengeSessionError,
} from "../../domain/challenge-cookie-token";
import { ChallengeRegistry } from "../../domain/challenge-registry";
import type { ChallengeSession, ClockStep } from "../../domain/challenge-session";
import { isConditionMet } from "../../domain/task-condition";
import {
  completeActiveTask,
  completeTasksAlreadyMet,
  type ConditionCheck,
} from "../../domain/task-evaluation";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { ChallengeFactsReader } from "./challenge-facts.reader";
import { retryOnStaleSave } from "./retry";

/** What only the browser can tell: it downloaded a Carrier Export of a Permalink. */
export interface CarrierExportDownloadReport {
  kind: "data-carrier-downloaded";
  permalinkId: string;
  format: CarrierExportFormatType;
}

/** The Participant's answer to the rating question of a completed Task. */
export type TaskRatingAnswer =
  | { outcome: "sent"; score?: number; comment?: string }
  | { outcome: "skipped" };

/** A Challenge Session with its Challenge, as the dock sees it at `now`. */
export interface ParticipantView {
  challengeSession: ChallengeSession;
  challenge: Challenge;
  now: Date;
}

type FoundInBrowser = Omit<ParticipantView, "now">;

/** What a change makes of the latest Challenge Session at `now`; the same one if nothing changes. */
type Change = (latest: ChallengeSession, now: Date) => Promise<ChallengeSession>;

/**
 * What the Participant does in a Challenge Session, through the Challenge cookie of their browser.
 * Nothing works while Challenge Mode is off.
 */
@Injectable()
export class ChallengeParticipantService {
  private readonly logger = new Logger(ChallengeParticipantService.name);

  constructor(
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly registry: ChallengeRegistry,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly factsReader: ChallengeFactsReader,
  ) {}

  /**
   * The dock's poll: checks the active Task and records its completion. Answers after the end
   * too, without checking, so the dock can show how it ended.
   */
  async progress(cookieToken: string | undefined): Promise<ParticipantView> {
    const found = await this.findInBrowser(cookieToken);
    const now = DateTime.now();
    if (!found.challengeSession.isRunningAt(now)) {
      return { ...found, now };
    }
    return this.saveLatest(found, async (latest, at) =>
      latest.isRunningAt(at)
        ? completeActiveTask(latest, found.challenge, at, this.check(latest))
        : latest,
    );
  }

  /** "I've done this", on the active Task if the Participant marks it done. */
  async markDone(cookieToken: string | undefined, taskId: string): Promise<ParticipantView> {
    return this.applyOutcome(cookieToken, (latest, challenge, now) =>
      latest.withTaskMarkedDone(challenge, taskId, now),
    );
  }

  /** Gives up the active Task: it asks for no rating, and the next goal comes up. */
  async giveUp(cookieToken: string | undefined, taskId: string): Promise<ParticipantView> {
    return this.applyOutcome(cookieToken, (latest, challenge, now) =>
      latest.withTaskGivenUp(challenge, taskId, now),
    );
  }

  /** Rates the Task waiting for its rating, or skips the rating; either brings the next goal up. */
  async rate(
    cookieToken: string | undefined,
    taskId: string,
    answer: TaskRatingAnswer,
  ): Promise<ParticipantView> {
    return this.applyOutcome(cookieToken, (latest, challenge, now) =>
      answer.outcome === "skipped"
        ? latest.withRatingSkipped(challenge, taskId, now)
        : latest.withRatingSent(challenge, taskId, {
            at: now,
            score: answer.score,
            comment: answer.comment,
          }),
    );
  }

  /**
   * Moves the Simulated Clock forward by one step. A move brings no Task up, so it checks nothing:
   * a goal the moved clock meets is met at the next poll. Two tabs moving at once both count.
   */
  async moveClock(cookieToken: string | undefined, step: ClockStep): Promise<ParticipantView> {
    const found = await this.findInBrowser(cookieToken);
    return this.saveLatest(found, async (latest, now) => latest.withClockMoved(step, now));
  }

  /**
   * Records a download whatever Task is active; the domain keeps it only for a Permalink of the
   * Challenge Session's Organization. A report brings no Task up, so it checks nothing: a condition
   * on downloads is met at the next poll.
   */
  async report(
    cookieToken: string | undefined,
    report: CarrierExportDownloadReport,
  ): Promise<void> {
    const found = await this.findInBrowser(cookieToken);
    const permalinkOrganizationId = await this.factsReader.organizationOfPermalink(
      report.permalinkId,
    );
    await this.saveLatest(found, async (latest, now) =>
      latest.withDataCarrierDownloaded(
        { at: now, permalinkId: report.permalinkId, format: report.format },
        permalinkOrganizationId,
      ),
    );
  }

  /**
   * Applies an outcome of the Participant, with every Task it brings up already met. The domain
   * refuses an outcome that doesn't fit, such as a repeated or late one, with a `ConflictError`.
   */
  private async applyOutcome(
    cookieToken: string | undefined,
    outcome: (latest: ChallengeSession, challenge: Challenge, now: Date) => ChallengeSession,
  ): Promise<ParticipantView> {
    const found = await this.findInBrowser(cookieToken);
    return this.saveLatest(found, async (latest, now) => {
      const changed = outcome(latest, found.challenge, now);
      return completeTasksAlreadyMet(
        changed,
        found.challenge,
        this.checkTreatingFailureAsUnmet(changed),
      );
    });
  }

  /**
   * Reloads the Challenge Session, lets `change` decide on it at the current time and saves what it
   * makes, from the start again when another request, such as another tab's poll, saved in between.
   */
  private async saveLatest(found: FoundInBrowser, change: Change): Promise<ParticipantView> {
    return retryOnStaleSave(async () => {
      const latest = await this.challengeSessionRepository.findOneByIdOrFail(
        found.challengeSession.id,
      );
      const now = DateTime.now();
      const changed = await change(latest, now);
      const challengeSession =
        changed === latest ? latest : await this.challengeSessionRepository.save(changed);
      return { challengeSession, challenge: found.challenge, now };
    });
  }

  /** Loads the facts a condition needs; the domain decides whether they meet it. */
  private check(challengeSession: ChallengeSession): ConditionCheck {
    return async (condition: TaskCondition) =>
      isConditionMet(
        condition,
        challengeSession,
        await this.factsReader.conditionFactsFor(condition, challengeSession),
      );
  }

  /**
   * After an outcome, a failed check counts as unmet and is logged: the outcome is never lost, and
   * the Task it brought up stays active for the next poll, which records an ordinary completion.
   */
  private checkTreatingFailureAsUnmet(challengeSession: ChallengeSession): ConditionCheck {
    const check = this.check(challengeSession);
    return async (condition: TaskCondition) => {
      try {
        return await check(condition);
      } catch (error) {
        this.logger.error(
          `Could not check whether a ${condition.kind} goal was already met in Challenge Session ${challengeSession.id}`,
          error,
        );
        return false;
      }
    };
  }

  private async findInBrowser(cookieToken: string | undefined): Promise<FoundInBrowser> {
    const settings = await this.instanceSettingsService.getSettings();
    if (!settings.challengeModeEnabled.value) {
      throw new NotFoundError();
    }
    const challengeSession =
      cookieToken &&
      (await this.challengeSessionRepository.findOneByCookieTokenHash(
        hashChallengeCookieToken(cookieToken),
      ));
    const challenge = challengeSession && this.registry.find(challengeSession.challengeId);
    if (!challengeSession || !challenge) {
      throw new NoChallengeSessionError();
    }
    return { challengeSession, challenge };
  }
}
