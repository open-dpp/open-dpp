import { AxiosError } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useChallengeWithdrawal } from "./challenge-withdrawal.ts";

const mocks = vi.hoisted(() => ({
  withdrawWithAccessCode: vi.fn(),
  locale: { value: "en-US" },
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: { challengeMode: { withdrawWithAccessCode: mocks.withdrawWithAccessCode } },
  },
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key, locale: mocks.locale }),
}));

function httpError(status: number) {
  return new AxiosError("failed", undefined, undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: {} as never,
    data: {},
  });
}

/** The page with a code typed in, sent once. */
async function withdrawnWith(typed: string) {
  const page = useChallengeWithdrawal();
  page.code.value = typed;
  await page.withdraw();
  return page;
}

describe("useChallengeWithdrawal", () => {
  afterEach(() => {
    vi.resetAllMocks();
    mocks.locale.value = "en-US";
  });

  it("shows the typed code as an Access Code and sends it as shown", async () => {
    mocks.withdrawWithAccessCode.mockResolvedValue({ data: undefined });

    const page = await withdrawnWith("k7mq 4xrt");

    expect(page.code.value).toBe("K7MQ-4XRT");
    expect(mocks.withdrawWithAccessCode).toHaveBeenCalledExactlyOnceWith("K7MQ-4XRT");
    expect(page.outcome.value).toEqual({
      kind: "deleted",
      text: "challengeMode.withdraw.outcomes.deleted",
    });
    expect(page.focus.value).toBe("outcome");
    expect(page.withdrawing.value).toBe(false);
  });

  it("reads a 409 as nothing left to delete", async () => {
    mocks.withdrawWithAccessCode.mockRejectedValue(httpError(409));

    const page = await withdrawnWith("K7MQ-4XRT");

    expect(page.outcome.value?.kind).toBe("already-deleted");
    expect(page.focus.value).toBe("outcome");
    expect(page.failure.value).toBeNull();
  });

  it("reads a 403 as a code that is not valid, until the code changes", async () => {
    mocks.withdrawWithAccessCode.mockRejectedValue(httpError(403));

    const page = await withdrawnWith("K7MQ-4XRT");

    expect(page.codeError.value).toBe("challengeMode.accessCode.invalid");
    expect(page.focus.value).toBe("code");
    expect(page.outcome.value).toBeNull();

    page.code.value = "K7MQ-4XRA";
    expect(page.codeError.value).toBeNull();
  });

  it("asks to wait after a 429, and reports any other failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.withdrawWithAccessCode.mockRejectedValueOnce(httpError(429));
    const page = await withdrawnWith("K7MQ-4XRT");
    expect(page.failure.value).toBe("challengeMode.withdraw.failures.throttled");
    expect(console.error).not.toHaveBeenCalled();

    mocks.withdrawWithAccessCode.mockRejectedValueOnce(httpError(500));
    await page.withdraw();
    expect(page.failure.value).toBe("challengeMode.withdraw.failures.failed");
    expect(console.error).toHaveBeenCalledOnce();
    expect(page.outcome.value).toBeNull();
  });

  it("sends nothing for a code without all eight characters, and says so only after a try", async () => {
    const page = useChallengeWithdrawal();
    page.code.value = "K7MQ-4X";
    expect(page.codeError.value).toBeNull();

    await page.withdraw();

    expect(mocks.withdrawWithAccessCode).not.toHaveBeenCalled();
    expect(page.codeError.value).toBe("challengeMode.accessCode.format");
    expect(page.focus.value).toBe("code");
  });

  it("switches the page's language", () => {
    const page = useChallengeWithdrawal();

    page.language.value = "de";

    expect(mocks.locale.value).toBe("de-DE");
  });
});
