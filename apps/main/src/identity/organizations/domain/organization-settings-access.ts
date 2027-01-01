import type { UserRoleType } from "../../users/domain/user-role.enum";
import type { MemberRoleType } from "./member-role.enum";
import { ForbiddenError } from "@open-dpp/exception";
import { UserRole } from "../../users/domain/user-role.enum";
import { MemberRole } from "./member-role.enum";

export interface OrganizationSettingsActor {
  memberRole: MemberRoleType | undefined;
  userRole: UserRoleType | undefined;
}

/**
 * Settings that apply to the whole organization, such as its branding or its custom domain, are up
 * to its Owners and the instance admins.
 *
 * @throws ForbiddenError for anyone else
 */
export function assertMayChangeOrganizationSettings(actor: OrganizationSettingsActor): void {
  if (actor.memberRole !== MemberRole.OWNER && actor.userRole !== UserRole.ADMIN) {
    throw new ForbiddenError("Only owners of the organization can change its settings");
  }
}
