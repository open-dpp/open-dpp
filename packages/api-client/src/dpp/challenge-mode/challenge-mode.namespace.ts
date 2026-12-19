import type {
  AccessCodeDto,
  ChallengeAvailabilityDto,
  ChallengeSummaryDto,
  IssueAccessCodeDto,
  IssuedAccessCodeDto,
  StartChallengeSessionDto,
  StartedChallengeSessionDto,
} from "@open-dpp/dto";
import type { AxiosInstance } from "axios";

/**
 * Challenge Mode: the admin page's Challenges and Access Codes, for instance admins only, and the
 * start page's two anonymous calls.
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
}
