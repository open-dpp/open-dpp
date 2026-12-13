import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { PolicyManagementService } from "../../../../policy/application/services/policy-management.service";
import { OrganizationsRepository } from "../../infrastructure/adapters/organizations.repository";

/**
 * Gives every Organization the policy documents it does not have yet. It lives here rather than
 * in the policy module, which knows no Organization: that module depends on none of the modules
 * whose data it caps.
 */
@Injectable()
export class PolicyInitializerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PolicyInitializerService.name);

  constructor(
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly policyManagementService: PolicyManagementService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const organizationIds = await this.organizationsRepository.findAllIds();
    let failed = 0;

    for (const organizationId of organizationIds) {
      try {
        await this.policyManagementService.ensureDefaultPolicies(organizationId);
      } catch (error) {
        // A single unreachable organization must not take down the whole instance.
        failed++;
        this.logger.error(`Failed to ensure policies for organization ${organizationId}`, error);
      }
    }

    this.logger.log(
      `Ensured policies for ${organizationIds.length - failed} of ${organizationIds.length} organizations`,
    );
  }
}
