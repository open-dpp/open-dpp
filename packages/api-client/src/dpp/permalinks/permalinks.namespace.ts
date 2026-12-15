import type {
  CarrierExportQueryParams,
  PassportPermalinkBundleDto,
  PermalinkCreateRequest,
  PermalinkPaginationDto,
  PermalinkPublicDto,
  PermalinkUpdateRequest,
} from "@open-dpp/dto";
import type { AxiosInstance, AxiosResponse } from "axios";
import { AasNamespace } from "../aas/aasNamespace";
import type { CursorListParams } from "../cursor-list-params";

export class PermalinksNamespace {
  public aas!: AasNamespace;

  private readonly backofficeEndpoint = "/permalinks";

  constructor(private readonly axiosInstance: AxiosInstance) {
    this.aas = new AasNamespace(this.axiosInstance, "p");
  }

  public async getByPassport(passportId: string) {
    return this.axiosInstance.get<PermalinkPublicDto[]>(
      `/p?passportId=${encodeURIComponent(passportId)}`,
    );
  }

  public async getById(idOrSlug: string) {
    return this.axiosInstance.get<PassportPermalinkBundleDto>(`/p/${encodeURIComponent(idOrSlug)}`);
  }

  public async updateByResolver(id: string, body: PermalinkUpdateRequest) {
    return this.axiosInstance.patch<PermalinkPublicDto>(`/p/${encodeURIComponent(id)}`, body);
  }

  public async list(params?: CursorListParams) {
    return this.axiosInstance.get<PermalinkPaginationDto>(this.backofficeEndpoint, { params });
  }

  public async create(data: PermalinkCreateRequest) {
    return this.axiosInstance.post<PermalinkPublicDto>(this.backofficeEndpoint, data);
  }

  public async updateById(id: string, data: PermalinkUpdateRequest) {
    return this.axiosInstance.patch<PermalinkPublicDto>(
      `${this.backofficeEndpoint}/${encodeURIComponent(id)}`,
      data,
    );
  }

  /**
   * Makes the permalink the official one of its passport, the one published to the EU registry.
   * Only possible while the passport is a draft.
   */
  public async makeOfficial(id: string) {
    return this.axiosInstance.post<PermalinkPublicDto>(
      `${this.backofficeEndpoint}/${encodeURIComponent(id)}/official`,
    );
  }

  /** The Carrier Export (SVG or PNG) of one permalink; omitted settings fall back to the defaults. */
  public async getCarrierExport(
    id: string,
    params?: CarrierExportQueryParams,
  ): Promise<AxiosResponse<Blob>> {
    return this.axiosInstance.get<Blob>(
      `${this.backofficeEndpoint}/${encodeURIComponent(id)}/carrier`,
      { params, responseType: "blob" },
    );
  }

  public async delete(id: string) {
    return this.axiosInstance.delete<void>(`${this.backofficeEndpoint}/${encodeURIComponent(id)}`);
  }
}
