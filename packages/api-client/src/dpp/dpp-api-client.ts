import type { AxiosInstance } from "axios";
import type { ApiClientOptions, IApiClient } from "../api-client";
import { createAxiosClient } from "../api-client";
import { BrandingNamespace } from "./branding/branding.namespace";
import { BulkImportNamespace } from "./bulk-import/bulk-import.namespace";
import { ChallengeModeNamespace } from "./challenge-mode/challenge-mode.namespace";
import { GuestAccessNamespace } from "./guest-access/guest-access.namespace";
import { InstanceSettingsNamespace } from "./instance-settings/instance-settings.namespace";
import { AasIntegrationNamespace } from "./integrations/aas-integration.namespace";
import { OAuthProviderNamespace } from "./oauth-provider/oauth-provider.namespace";
import { OrganizationsNamespace } from "./organizations/organizations.namespace";
import { PassportNamespace } from "./passport/passports.namespace";
import { PermalinksNamespace } from "./permalinks/permalinks.namespace";
import { PoliciesNamespace } from "./policy/policies.namespace";
import { TemplatesNamespace } from "./templates/templates.namespace";
import { UniqueProductIdentifiersNamespace } from "./unique-product-identifiers/unique-product-identifiers.namespace";
import { UsersNamespace } from "./users/users.namespace";
import { DEFAULT_API_URL } from "../urls";

export class DppApiClient implements IApiClient {
  public organizations!: OrganizationsNamespace;
  public guestAccess!: GuestAccessNamespace;
  public templates!: TemplatesNamespace;
  public passports!: PassportNamespace;
  public branding!: BrandingNamespace;
  public bulkImport!: BulkImportNamespace;

  public permalinks!: PermalinksNamespace;
  public uniqueProductIdentifiers!: UniqueProductIdentifiersNamespace;
  public aasIntegration!: AasIntegrationNamespace;
  public users!: UsersNamespace;
  public instanceSettings!: InstanceSettingsNamespace;
  public policies!: PoliciesNamespace;
  public oauthProvider!: OAuthProviderNamespace;
  public challengeMode!: ChallengeModeNamespace;
  private axiosInstance!: AxiosInstance;
  private options: ApiClientOptions;

  constructor(options: ApiClientOptions = {}) {
    this.options = options;
    this.createNewAxiosInstance();
  }

  public setApiKey(apiKey: string) {
    this.options.apiKey = apiKey;
    this.createNewAxiosInstance();
  }

  public setActiveOrganizationId(id: string) {
    this.options.activeOrganizationId = id;
    this.createNewAxiosInstance();
  }

  private createNewAxiosInstance() {
    this.axiosInstance = createAxiosClient(this.options, DEFAULT_API_URL);
    this.organizations = new OrganizationsNamespace(this.axiosInstance);
    this.guestAccess = new GuestAccessNamespace(this.axiosInstance);

    this.templates = new TemplatesNamespace(this.axiosInstance);
    this.passports = new PassportNamespace(this.axiosInstance);
    this.branding = new BrandingNamespace(this.axiosInstance);
    this.bulkImport = new BulkImportNamespace(this.axiosInstance);
    this.aasIntegration = new AasIntegrationNamespace(this.axiosInstance);

    this.permalinks = new PermalinksNamespace(this.axiosInstance);
    this.uniqueProductIdentifiers = new UniqueProductIdentifiersNamespace(this.axiosInstance);
    this.users = new UsersNamespace(this.axiosInstance);
    this.instanceSettings = new InstanceSettingsNamespace(this.axiosInstance);
    this.policies = new PoliciesNamespace(this.axiosInstance);
    this.oauthProvider = new OAuthProviderNamespace(this.axiosInstance);
    this.challengeMode = new ChallengeModeNamespace(this.axiosInstance);
  }
}
