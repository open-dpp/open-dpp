import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMemberInvitation, useOrganizationAssignment } from "./member-invitation.ts";

const mocks = vi.hoisted(() => ({
  inviteUser: vi.fn(),
  getMemberOrganizations: vi.fn(),
  addWarningNotification: vi.fn(),
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: {
      organizations: {
        inviteUser: mocks.inviteUser,
        getMemberOrganizations: mocks.getMemberOrganizations,
      },
    },
  },
}));

vi.mock("../stores/notification", () => ({
  useNotificationStore: () => ({ addWarningNotification: mocks.addWarningNotification }),
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

function memberLimitReached(): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("Too many requests", undefined, config, null, {
    status: 429,
    statusText: "",
    data: { key: "ORGANIZATION_MEMBER_LIMIT", limit: 5, used: 5 },
    headers: {},
    config,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useMemberInvitation", () => {
  function openedInvitation(email = "new@example.com") {
    const onSuccess = vi.fn();
    const invitation = useMemberInvitation(onSuccess);
    invitation.open("org-1");
    invitation.email.value = email;
    return { ...invitation, onSuccess };
  }

  it("invites the email into the organization and closes", async () => {
    mocks.inviteUser.mockResolvedValue({ status: 201 });
    const { invite, visible, success, loading, errors, onSuccess } = openedInvitation();

    await invite();

    expect(mocks.inviteUser.mock.calls).toEqual([["new@example.com", "org-1"]]);
    expect(success.value).toBe(true);
    expect(visible.value).toBe(false);
    expect(loading.value).toBe(false);
    expect(errors.value).toEqual([]);
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it("is loading while the invitation is sent", async () => {
    const { invite, loading } = openedInvitation();
    let loadingDuringCall = false;
    mocks.inviteUser.mockImplementation(async () => {
      loadingDuringCall = loading.value;
      return { status: 201 };
    });

    await invite();

    expect(loadingDuringCall).toBe(true);
  });

  it("sends nothing for an invalid email", async () => {
    const { invite, emailError } = openedInvitation("not-an-email");

    await invite();

    expect(emailError.value).toBe("common.form.email.invalid");
    expect(mocks.inviteUser).not.toHaveBeenCalled();
  });

  it("unmarks the email once it is corrected, even if the request then fails", async () => {
    mocks.inviteUser.mockRejectedValue(new Error("boom"));
    const { invite, email, emailError } = openedInvitation("not-an-email");
    await invite();

    email.value = "new@example.com";
    await invite();

    expect(emailError.value).toBe("");
  });

  it("sends nothing before it was opened for an organization", async () => {
    const { invite, email } = useMemberInvitation(vi.fn());
    email.value = "new@example.com";

    await invite();

    expect(mocks.inviteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["an unexpected status", () => mocks.inviteUser.mockResolvedValue({ status: 200 })],
    ["a failed request", () => mocks.inviteUser.mockRejectedValue(new Error("boom"))],
  ])("shows an error and stays open on %s", async (_, answer) => {
    answer();
    const { invite, visible, loading, errors, onSuccess } = openedInvitation();

    await invite();

    expect(errors.value).toEqual(["common.errorOccurred"]);
    expect(visible.value).toBe(true);
    expect(loading.value).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mocks.addWarningNotification).not.toHaveBeenCalled();
  });

  it("warns, keeps the input and stays open when the member limit is reached", async () => {
    mocks.inviteUser.mockRejectedValue(memberLimitReached());
    const { invite, visible, loading, errors, email, onSuccess } = openedInvitation();

    await invite();

    expect(mocks.addWarningNotification.mock.calls).toEqual([
      ["api.error.limit.ORGANIZATION_MEMBER_LIMIT"],
    ]);
    expect(errors.value).toEqual([]);
    expect(email.value).toBe("new@example.com");
    expect(visible.value).toBe(true);
    expect(loading.value).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("starts empty when opened again", async () => {
    mocks.inviteUser.mockRejectedValue(new Error("boom"));
    const { invite, open, email, errors, emailError } = openedInvitation();
    await invite();
    emailError.value = "common.form.email.invalid";

    open("org-2");

    expect(email.value).toBe("");
    expect(errors.value).toEqual([]);
    expect(emailError.value).toBe("");
  });
});

describe("useOrganizationAssignment", () => {
  function openedAssignment() {
    const assignment = useOrganizationAssignment();
    assignment.open("user@example.com");
    assignment.selectedOrganizationId.value = "org-1";
    return assignment;
  }

  it("loads the organizations to choose from", async () => {
    const organizations = [{ id: "org-1", name: "ACME" }];
    mocks.getMemberOrganizations.mockResolvedValue({ data: organizations });
    const assignment = useOrganizationAssignment();

    await assignment.fetchOrganizations();

    expect(assignment.organizations.value).toEqual(organizations);
    expect(assignment.loadingOrganizations.value).toBe(false);
  });

  it("shows an error when the organizations cannot be loaded", async () => {
    mocks.getMemberOrganizations.mockRejectedValue(new Error("boom"));
    const assignment = useOrganizationAssignment();

    await assignment.fetchOrganizations();

    expect(assignment.errors.value).toEqual(["common.errorOccurred"]);
    expect(assignment.loadingOrganizations.value).toBe(false);
  });

  it("invites the user into the selected organization and closes", async () => {
    mocks.inviteUser.mockResolvedValue({ status: 201 });
    const { invite, visible, success, loading } = openedAssignment();

    await invite();

    expect(mocks.inviteUser.mock.calls).toEqual([["user@example.com", "org-1"]]);
    expect(success.value).toBe(true);
    expect(visible.value).toBe(false);
    expect(loading.value).toBe(false);
  });

  it("sends nothing while no organization is selected", async () => {
    const { invite, open } = useOrganizationAssignment();
    open("user@example.com");

    await invite();

    expect(mocks.inviteUser).not.toHaveBeenCalled();
  });

  it("shows an error and stays open when the request fails", async () => {
    mocks.inviteUser.mockRejectedValue(new Error("boom"));
    const { invite, visible, loading, errors } = openedAssignment();

    await invite();

    expect(errors.value).toEqual(["organizations.admin.inviteToOrganizationDialog.error"]);
    expect(visible.value).toBe(true);
    expect(loading.value).toBe(false);
    expect(mocks.addWarningNotification).not.toHaveBeenCalled();
  });

  it("warns, keeps the selection and stays open when the member limit is reached", async () => {
    mocks.inviteUser.mockRejectedValue(memberLimitReached());
    const { invite, visible, loading, errors, selectedOrganizationId } = openedAssignment();

    await invite();

    expect(mocks.addWarningNotification.mock.calls).toEqual([
      ["api.error.limit.ORGANIZATION_MEMBER_LIMIT"],
    ]);
    expect(errors.value).toEqual([]);
    expect(selectedOrganizationId.value).toBe("org-1");
    expect(visible.value).toBe(true);
    expect(loading.value).toBe(false);
  });

  it("forgets the selection when opened for another user", () => {
    const { open, selectedOrganizationId, userEmail } = openedAssignment();

    open("other@example.com");

    expect(userEmail.value).toBe("other@example.com");
    expect(selectedOrganizationId.value).toBeNull();
  });
});
