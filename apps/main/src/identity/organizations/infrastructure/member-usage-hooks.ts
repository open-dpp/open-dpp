import type { Logger } from "@nestjs/common";
import { PolicyKeyList } from "@open-dpp/dto";
import type { PolicyService } from "../../../policy/infrastructure/policy.service";

interface MemberChange {
  organization: { id: string };
}

/**
 * Keeps the Usage of the member limit right for the Member changes better-auth writes itself:
 * the owner of a new Organization, an accepted invitation and a removed Member.
 *
 * better-auth writes them outside our transactions and hands its hooks no session, so the Usage
 * cannot move together with the change. The Members of the Organization are recounted after it
 * instead. A failing recount must not fail a change that is already stored: it is logged, and
 * the next Member change recounts and corrects the Usage.
 */
export function memberUsageHooks(policyService: PolicyService, logger: Logger) {
  const recountMembers = async ({ organization }: MemberChange): Promise<void> => {
    try {
      await policyService.recount(organization.id, PolicyKeyList.ORGANIZATION_MEMBER_LIMIT);
    } catch (error) {
      logger.error(
        `Failed to recount the members of organization ${organization.id}; the next member change corrects it`,
        error,
      );
    }
  };

  return {
    afterAddMember: recountMembers,
    afterAcceptInvitation: recountMembers,
    afterRemoveMember: recountMembers,
  };
}
