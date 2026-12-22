import type {
  AccessCodeDto,
  ChallengeAvailabilityDto,
  ChallengeProgressDto,
  ChallengeReportDto,
  ChallengeSummaryDto,
  ClockStepDtoType,
  IssueAccessCodeDto,
  IssuedAccessCodeDto,
  ReplayBatchUploadDto,
  ReplayDto,
  ReplayEventDto,
  StartChallengeSessionDto,
  StartedChallengeSessionDto,
  TaskRatingRequestDto,
  WithdrawChallengeSessionDto,
} from "@open-dpp/dto";
import type { AxiosInstance } from "axios";

/**
 * Challenge Mode: the admin page's Challenges, Access Codes and Replays, for instance admins only,
 * the start page's two anonymous calls, and the Participant's calls, which the Challenge cookie of
 * the browser authorizes.
 */
export class ChallengeModeNamespace {
  private readonly basePath = "/challenge-mode";

  constructor(private readonly axiosInstance: AxiosInstance) {}

  public async getChallenges() {
    return this.axiosInstance.get<ChallengeSummaryDto[]>(`${this.basePath}/challenges`);
  }

  /** Newest first. The codes themselves are never listed, only their first four characters. */
  public async getAccessCodes() {
    return this.axiosInstance.get<AccessCodeDto[]>(`${this.basePath}/access-codes`);
  }

  /** The only answer that carries the code itself. Refused while Challenge Mode is off. */
  public async issueAccessCode(data: IssueAccessCodeDto) {
    return this.axiosInstance.post<IssuedAccessCodeDto>(`${this.basePath}/access-codes`, data);
  }

  /** Only an unused code can be deleted. */
  public async deleteAccessCode(id: string) {
    return this.axiosInstance.delete<void>(
      `${this.basePath}/access-codes/${encodeURIComponent(id)}`,
    );
  }

  /** Anonymous. Answers while Challenge Mode is off too, and for an unknown Challenge. */
  public async getAvailability(challengeId: string) {
    return this.axiosInstance.get<ChallengeAvailabilityDto>(
      `${this.basePath}/challenges/${encodeURIComponent(challengeId)}/availability`,
    );
  }

  /**
   * Anonymous. Can take up to a minute while First Passport prepares its Organization. Sets the
   * Challenge cookie and signs out whoever was signed in in this browser.
   */
  public async startSession(data: StartChallengeSessionDto) {
    return this.axiosInstance.post<StartedChallengeSessionDto>(`${this.basePath}/sessions`, data);
  }

  /**
   * The dock's poll: checks the active Task, then answers with the state of this browser's
   * Challenge Session. 403 without one, 404 while Challenge Mode is off.
   */
  public async getProgress() {
    return this.axiosInstance.get<ChallengeProgressDto>(this.currentPath);
  }

  /** "I've done this", on the active Task if the Participant marks it done. */
  public async markTaskDone(taskId: string) {
    return this.axiosInstance.post<ChallengeProgressDto>(`${this.taskPath(taskId)}/done`);
  }

  /** There is no way back to a Task given up. */
  public async giveUpTask(taskId: string) {
    return this.axiosInstance.post<ChallengeProgressDto>(`${this.taskPath(taskId)}/give-up`);
  }

  /** Once per completed Task: a score and/or a comment, or a skip. */
  public async rateTask(taskId: string, rating: TaskRatingRequestDto) {
    return this.axiosInstance.post<ChallengeProgressDto>(`${this.taskPath(taskId)}/rating`, rating);
  }

  /**
   * Moves the Simulated Clock forward by one step. The answer carries the new offset, which the
   * client shows only once it is there. 409 once the Challenge Session has ended.
   */
  public async moveClock(step: ClockStepDtoType) {
    return this.axiosInstance.post<ChallengeProgressDto>(`${this.currentPath}/clock-moves`, {
      step,
    });
  }

  /** What only the browser can tell, such as a Data Carrier download. */
  public async report(report: ChallengeReportDto) {
    return this.axiosInstance.post<void>(`${this.currentPath}/reports`, report);
  }

  /**
   * One numbered batch of the Replay from this tab's recorder. 409 once the Challenge Session takes
   * no more batches, or once the Replay is cut off at its cap: stop recording on either. With
   * `keepalive`, for a page being hidden, it goes through `fetch`, which the browser finishes even
   * if the page unloads; such a request may carry 64 KiB at most. With `timeoutMs`, a request that
   * takes longer fails, so the recorder can send it again.
   */
  public async uploadReplayBatch(
    batch: ReplayBatchUploadDto,
    { keepalive = false, timeoutMs }: { keepalive?: boolean; timeoutMs?: number } = {},
  ) {
    return this.axiosInstance.post<void>(`${this.currentPath}/replay-batches`, batch, {
      ...(timeoutMs !== undefined && { timeout: timeoutMs }),
      ...(keepalive && { adapter: "fetch" as const, fetchOptions: { keepalive: true } }),
    });
  }

  /**
   * "Stop and delete recording": deletes this browser's Challenge Session's Replay, the
   * Participant's name and every outcome at once, and ends the session as withdrawn if it still
   * runs. The answer shows the end. 409 once there is nothing left to delete.
   */
  public async withdrawCurrentSession() {
    return this.axiosInstance.post<ChallengeProgressDto>(`${this.currentPath}/withdrawal`);
  }

  /**
   * Close, once the Challenge Session has ended: the backend expires the Challenge cookie, so no tab
   * of this browser shows the dock any more. Nothing is deleted: the session stays until its
   * deletion date. 409 while it runs.
   */
  public async closeCurrentSession() {
    return this.axiosInstance.delete<void>(this.currentPath);
  }

  /**
   * Anonymous, from any browser, and while Challenge Mode is off too: the Access Code the session
   * started with deletes what Stop and delete deletes. 204 deleted, 409 nothing left to delete,
   * 403 a code that started no session, 429 more than 5 tries a minute.
   */
  public async withdrawWithAccessCode(accessCode: string) {
    const body: WithdrawChallengeSessionDto = { accessCode };
    return this.axiosInstance.post<void>(`${this.basePath}/withdrawals`, body);
  }

  /**
   * For instance admins: deletes what a withdrawal deletes. 409 while the session runs, and once
   * there is nothing left to delete.
   */
  public async deleteReplay(challengeSessionId: string) {
    return this.axiosInstance.delete<void>(this.replayPath(challengeSessionId));
  }

  /**
   * For instance admins: a Replay without its events, its segments in the order they started and
   * where it was cut off. Answers while Challenge Mode is off, and for a running session too.
   */
  public async getReplay(challengeSessionId: string) {
    return this.axiosInstance.get<ReplayDto>(this.replayPath(challengeSessionId));
  }

  /**
   * For instance admins: one segment's events, in order. Untrusted input from the Participant's
   * browser: play them only in rrweb's sandboxed iframe.
   */
  public async getReplaySegmentEvents(challengeSessionId: string, segmentId: string) {
    return this.axiosInstance.get<ReplayEventDto[]>(
      `${this.replayPath(challengeSessionId)}/segments/${encodeURIComponent(segmentId)}/events`,
    );
  }

  private replayPath(challengeSessionId: string) {
    return `${this.basePath}/sessions/${encodeURIComponent(challengeSessionId)}/replay`;
  }

  private get currentPath() {
    return `${this.basePath}/sessions/current`;
  }

  private taskPath(taskId: string) {
    return `${this.currentPath}/tasks/${encodeURIComponent(taskId)}`;
  }
}
