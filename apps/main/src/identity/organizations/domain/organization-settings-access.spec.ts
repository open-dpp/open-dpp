import { ForbiddenError } from "@open-dpp/exception";
import { describe, expect, it } from "vitest";
import { UserRole } from "../../users/domain/user-role.enum";
import { MemberRole } from "./member-role.enum";
import { assertMayChangeOrganizationSettings } from "./organization-settings-access";

describe("assertMayChangeOrganizationSettings", () => {
  it.each([
    [MemberRole.OWNER, UserRole.USER],
    [MemberRole.OWNER, UserRole.ADMIN],
    [MemberRole.MEMBER, UserRole.ADMIN],
    [undefined, UserRole.ADMIN],
  ])("allows member role %s with user role %s", (memberRole, userRole) => {
    expect(() => assertMayChangeOrganizationSettings({ memberRole, userRole })).not.toThrow();
  });

  it.each([
    [MemberRole.MEMBER, UserRole.USER],
    [undefined, UserRole.USER],
    [undefined, undefined],
  ])("refuses member role %s with user role %s", (memberRole, userRole) => {
    expect(() => assertMayChangeOrganizationSettings({ memberRole, userRole })).toThrow(
      ForbiddenError,
    );
  });
});
