import type {
  AccessCodeDto,
  ChallengeSummaryDto,
  IssueAccessCodeDto,
  IssuedAccessCodeDto,
} from "@open-dpp/dto";
import type { AxiosInstance } from "axios";

/** The Challenge Mode admin page: Challenges and their Access Codes, for instance admins only. */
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
}
