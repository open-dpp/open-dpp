import type { CustomDomainRequest, CustomDomainSettingsDto } from "@open-dpp/dto";
import type { AxiosInstance } from "axios";

/** The hostname an organization shows its passports on. */
export class CustomDomainNamespace {
  private readonly customDomainEndpoint = "/custom-domain";

  constructor(private readonly axiosInstance: AxiosInstance) {}

  public async get() {
    return await this.axiosInstance.get<CustomDomainSettingsDto>(this.customDomainEndpoint);
  }

  /** Reserves the hostname for the organization, in place of the one in `replaces`. */
  public async set(request: CustomDomainRequest) {
    return await this.axiosInstance.put<CustomDomainSettingsDto>(
      this.customDomainEndpoint,
      request,
    );
  }

  /** Removes the custom domain, but only if it is still this one. */
  public async remove(hostname: string) {
    return await this.axiosInstance.delete<void>(this.customDomainEndpoint, {
      params: { hostname },
    });
  }

  /** Checks the DNS entry and HTTPS now, and answers with what it found. */
  public async check() {
    return await this.axiosInstance.post<CustomDomainSettingsDto>(
      `${this.customDomainEndpoint}/check`,
    );
  }
}
