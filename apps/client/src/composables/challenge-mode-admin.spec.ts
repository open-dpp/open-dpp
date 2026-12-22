import type { AccessCodeDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listedSession, usedAccessCode } from "../lib/listed-challenge-session.test-helpers.ts";
import { useChallengeModeAdmin } from "./challenge-mode-admin.ts";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  getChallenges: vi.fn(),
  getAccessCodes: vi.fn(),
  issueAccessCode: vi.fn(),
  deleteAccessCode: vi.fn(),
  deleteReplay: vi.fn(),
  logErrorWithNotification: vi.fn(),
  addSuccessNotification: vi.fn(),
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: {
      instanceSettings: { get: mocks.getSettings },
      challengeMode: {
        getChallenges: mocks.getChallenges,
        getAccessCodes: mocks.getAccessCodes,
        issueAccessCode: mocks.issueAccessCode,
        deleteAccessCode: mocks.deleteAccessCode,
        deleteReplay: mocks.deleteReplay,
      },
    },
  },
}));
vi.mock("../stores/error.handling.ts", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));
vi.mock("../stores/notification.ts", () => ({
  useNotificationStore: () => ({ addSuccessNotification: mocks.addSuccessNotification }),
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

const CHALLENGES = [{ id: "first-passport", title: { en: "Your first passport", de: "Ihr" } }];

const UNUSED: AccessCodeDto = {
  id: "code-1",
  challengeId: "first-passport",
  hint: "K7MQ",
  issuedAt: "2027-03-01T09:00:00.000Z",
  issuedByName: "Mara L.",
  expiresAt: "2027-03-08T09:00:00.000Z",
  state: "unused",
  usedAt: null,
  challengeSession: null,
};

const ISSUED: IssuedAccessCodeDto = { ...UNUSED, id: "code-2", code: "K7MQ-4XRT" };

function settings(enabled: boolean) {
  return { data: { challengeModeEnabled: { value: enabled } } };
}

describe("useChallengeModeAdmin", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSettings.mockResolvedValue(settings(true));
    mocks.getChallenges.mockResolvedValue({ data: CHALLENGES });
    mocks.getAccessCodes.mockResolvedValue({ data: [UNUSED] });
  });

  describe("loading", () => {
    it("loads the switch, the Challenges and the Access Codes", async () => {
      const admin = useChallengeModeAdmin();

      await admin.load();

      expect(admin.settingsLoaded.value).toBe(true);
      expect(admin.enabled.value).toBe(true);
      expect(admin.challenges.value).toEqual(CHALLENGES);
      expect(admin.accessCodes.value).toEqual([UNUSED]);
    });

    it("knows nothing about the switch when the settings could not be loaded", async () => {
      const error = new Error("offline");
      mocks.getSettings.mockRejectedValue(error);
      const admin = useChallengeModeAdmin();

      await admin.load();

      expect(admin.settingsLoaded.value).toBe(false);
      expect(admin.accessCodes.value).toEqual([UNUSED]);
      expect(mocks.logErrorWithNotification).toHaveBeenCalledWith(
        "challengeMode.admin.loadError",
        error,
      );
    });

    it("knows the switch when only the Access Codes could not be loaded", async () => {
      mocks.getAccessCodes.mockRejectedValue(new Error("offline"));
      mocks.getSettings.mockResolvedValue(settings(false));
      const admin = useChallengeModeAdmin();

      await admin.load();

      expect(admin.settingsLoaded.value).toBe(true);
      expect(admin.enabled.value).toBe(false);
      expect(mocks.logErrorWithNotification).toHaveBeenCalledTimes(1);
    });
  });

  describe("issuing", () => {
    it("holds the new code until it is closed and lists the new code", async () => {
      mocks.issueAccessCode.mockResolvedValue({ data: ISSUED });
      const admin = useChallengeModeAdmin();
      await admin.load();
      mocks.getAccessCodes.mockResolvedValue({ data: [ISSUED, UNUSED] });

      await admin.issue("first-passport");

      expect(mocks.issueAccessCode).toHaveBeenCalledExactlyOnceWith({
        challengeId: "first-passport",
      });
      expect(admin.issued.value).toEqual(ISSUED);
      expect(admin.accessCodes.value).toHaveLength(2);

      admin.closeIssued();

      expect(admin.issued.value).toBeNull();
    });

    it("names the Challenge it issues for while the request runs, and ignores a second click", async () => {
      let answer: (value: unknown) => void = () => {};
      mocks.issueAccessCode.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const admin = useChallengeModeAdmin();

      const first = admin.issue("first-passport");
      const second = admin.issue("onboarding");

      expect(admin.issuingChallengeId.value).toBe("first-passport");
      answer({ data: ISSUED });
      await Promise.all([first, second]);
      expect(admin.issuingChallengeId.value).toBeNull();
      expect(mocks.issueAccessCode).toHaveBeenCalledTimes(1);
    });

    it("reports a refusal and shows no code", async () => {
      const error = new Error("Challenge Mode is off");
      mocks.issueAccessCode.mockRejectedValue(error);
      const admin = useChallengeModeAdmin();

      await admin.issue("first-passport");

      expect(admin.issued.value).toBeNull();
      expect(admin.issuingChallengeId.value).toBeNull();
      expect(mocks.logErrorWithNotification).toHaveBeenCalledWith(
        "challengeMode.admin.issueError",
        error,
      );
    });
  });

  describe("deleting", () => {
    it("deletes the code, says so and reloads the list", async () => {
      mocks.deleteAccessCode.mockResolvedValue({});
      const admin = useChallengeModeAdmin();
      await admin.load();
      mocks.getAccessCodes.mockResolvedValue({ data: [] });

      await admin.remove(UNUSED);

      expect(mocks.deleteAccessCode).toHaveBeenCalledExactlyOnceWith("code-1");
      expect(mocks.addSuccessNotification).toHaveBeenCalledWith(
        "challengeMode.admin.delete.success",
      );
      expect(admin.accessCodes.value).toEqual([]);
    });

    it("reports a refusal and reloads, because the code may have changed meanwhile", async () => {
      const error = new Error("expired");
      mocks.deleteAccessCode.mockRejectedValue(error);
      const admin = useChallengeModeAdmin();
      await admin.load();
      mocks.getAccessCodes.mockResolvedValue({ data: [{ ...UNUSED, state: "expired" }] });

      await admin.remove(UNUSED);

      expect(mocks.addSuccessNotification).not.toHaveBeenCalled();
      expect(mocks.logErrorWithNotification).toHaveBeenCalledWith(
        "challengeMode.admin.delete.error",
        error,
      );
      expect(admin.accessCodes.value[0]?.state).toBe("expired");
    });
  });

  describe("deleting a Replay", () => {
    const USED = usedAccessCode(listedSession({ id: "session-1" }));

    it("deletes it, says so and reloads the list, where the code now reads deleted", async () => {
      mocks.deleteReplay.mockResolvedValue({});
      mocks.getAccessCodes.mockResolvedValue({ data: [USED] });
      const admin = useChallengeModeAdmin();
      await admin.load();
      const deleted = usedAccessCode(
        listedSession({
          id: "session-1",
          participantName: null,
          replayDeletion: { at: "2027-03-02T09:00:00.000Z", by: "admin" },
        }),
      );
      mocks.getAccessCodes.mockResolvedValue({ data: [deleted] });

      const succeeded = await admin.deleteReplay("session-1");

      expect(succeeded).toBe(true);
      expect(mocks.deleteReplay).toHaveBeenCalledExactlyOnceWith("session-1");
      expect(mocks.addSuccessNotification).toHaveBeenCalledWith(
        "challengeMode.admin.deleteReplay.success",
      );
      expect(admin.accessCodes.value).toEqual([deleted]);
    });

    it("reports a refusal and reloads, because the session may have changed meanwhile", async () => {
      const error = new Error("already deleted");
      mocks.deleteReplay.mockRejectedValue(error);
      const admin = useChallengeModeAdmin();
      await admin.load();

      const succeeded = await admin.deleteReplay("session-1");

      expect(succeeded).toBe(false);
      expect(mocks.addSuccessNotification).not.toHaveBeenCalled();
      expect(mocks.logErrorWithNotification).toHaveBeenCalledWith(
        "challengeMode.admin.deleteReplay.error",
        error,
      );
      expect(mocks.getAccessCodes).toHaveBeenCalledTimes(2);
    });
  });
});
