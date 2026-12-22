import { Inject, Injectable } from "@nestjs/common";
import { ValueError } from "@open-dpp/exception";
import { UsersService } from "../../../identity/users/application/services/users.service";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { DateTime } from "../../../lib/date-time";
import {
  AccessCode,
  type AccessCodeHasher,
  type AccessCodeState,
  type IssuedAccessCode,
} from "../../domain/access-code";
import type { Task } from "../../domain/challenge";
import { ChallengeRegistry } from "../../domain/challenge-registry";
import type { ChallengeSession, ChallengeSessionEndSeen } from "../../domain/challenge-session";
import type { TaskOnTimeline } from "../../domain/task-timeline";
import { AccessCodeRepository } from "../../infrastructure/adapters/access-code.repository";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";

/** Hashes Access Codes; the module binds it to an HMAC keyed with the auth secret. */
export const ACCESS_CODE_HASHER = Symbol("ACCESS_CODE_HASHER");

/** The Challenge Session of a used Access Code, as its row and its Replay view show it. */
export interface ListedChallengeSession {
  challengeSession: ChallengeSession;
  /** How it ended, also by its time limit; undefined while it runs. */
  end: ChallengeSessionEndSeen | undefined;
  /** Each Task of its Challenge with its section of the timeline; none once deleted. */
  tasks: Array<{ task: Task; onTimeline: TaskOnTimeline }>;
}

/** An Access Code as an instance admin sees it in the list. */
export interface AccessCodeListItem {
  accessCode: AccessCode;
  state: AccessCodeState;
  /** The issuing admin's name, or null once their account is deleted. */
  issuedByName: string | null;
  /** The Challenge Session the code started; null while it is unused or expired. */
  challengeSession: ListedChallengeSession | null;
}

/** A newly issued Access Code, with the code itself, which is shown only this once. */
export interface IssuedAccessCodeItem extends AccessCodeListItem {
  code: IssuedAccessCode["code"];
}

/** What instance admins do with Access Codes on the Challenge Mode page. */
@Injectable()
export class AccessCodesService {
  constructor(
    private readonly repository: AccessCodeRepository,
    private readonly registry: ChallengeRegistry,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly usersService: UsersService,
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    @Inject(ACCESS_CODE_HASHER) private readonly hasher: AccessCodeHasher,
  ) {}

  async issue(challengeId: string, issuedByUserId: string): Promise<IssuedAccessCodeItem> {
    const challenge = this.registry.find(challengeId);
    if (!challenge) {
      throw new ValueError(`There is no Challenge ${challengeId}`);
    }
    const settings = await this.instanceSettingsService.getSettings();
    const now = DateTime.now();
    const issued = AccessCode.issue(
      {
        challenge,
        challengeModeEnabled: settings.challengeModeEnabled.value,
        issuedByUserId,
        issuedAt: now,
      },
      this.hasher,
    );
    const accessCode = await this.repository.insert(issued.accessCode);
    const [item] = await this.toListItems([accessCode], now);
    return { ...item, code: issued.code };
  }

  /** Every Access Code, newest first. Readable while Challenge Mode is off. */
  async list(): Promise<AccessCodeListItem[]> {
    const accessCodes = await this.repository.findAllNewestFirst();
    return this.toListItems(accessCodes, DateTime.now());
  }

  /** Only an unused code can be deleted; it is gone at once. */
  async delete(id: string): Promise<void> {
    const accessCode = await this.repository.findOneByIdOrFail(id);
    accessCode.assertDeletableAt(DateTime.now());
    await this.repository.delete(accessCode);
  }

  private async toListItems(
    accessCodes: readonly AccessCode[],
    now: Date,
  ): Promise<AccessCodeListItem[]> {
    const [names, challengeSessions] = await Promise.all([
      this.issuerNames(accessCodes),
      this.challengeSessionsStartedBy(accessCodes),
    ]);
    return accessCodes.map((accessCode) => {
      const challengeSessionId = accessCode.use?.challengeSessionId;
      const challengeSession = challengeSessionId && challengeSessions.get(challengeSessionId);
      return {
        accessCode,
        state: accessCode.stateAt(now),
        issuedByName: names.get(accessCode.issuedByUserId) ?? null,
        challengeSession: challengeSession ? this.listed(challengeSession, now) : null,
      };
    });
  }

  private listed(challengeSession: ChallengeSession, now: Date): ListedChallengeSession {
    const challenge = this.registry.find(challengeSession.challengeId);
    // The registry validates every Challenge at startup; a session of one that left it shows no Task
    const tasks = challenge
      ? challengeSession
          .taskTimeline(challenge)
          .map((onTimeline, index) => ({ task: challenge.tasks[index], onTimeline }))
      : [];
    return { challengeSession, end: challengeSession.endSeenAt(now), tasks };
  }

  private async challengeSessionsStartedBy(
    accessCodes: readonly AccessCode[],
  ): Promise<Map<string, ChallengeSession>> {
    const ids = accessCodes.flatMap((accessCode) =>
      accessCode.use ? [accessCode.use.challengeSessionId] : [],
    );
    if (ids.length === 0) {
      return new Map();
    }
    const challengeSessions = await this.challengeSessionRepository.findAllByIds(ids);
    return new Map(
      challengeSessions.map((challengeSession) => [challengeSession.id, challengeSession]),
    );
  }

  private async issuerNames(accessCodes: readonly AccessCode[]): Promise<Map<string, string>> {
    const ids = [...new Set(accessCodes.map((accessCode) => accessCode.issuedByUserId))];
    if (ids.length === 0) {
      return new Map();
    }
    const users = await this.usersService.findAllByIds(ids);
    return new Map(users.map((user) => [user.id, user.name ?? user.email]));
  }
}
