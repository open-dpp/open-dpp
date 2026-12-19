import { describe, expect, it, vi } from "vitest";
import { ChallengeModeNamespace } from "./challenge-mode.namespace";

function makeNamespace() {
  const get = vi.fn().mockResolvedValue({ data: {} });
  const post = vi.fn().mockResolvedValue({ data: {} });
  const axios = { get, post } as any;
  return { ns: new ChallengeModeNamespace(axios), axios };
}

describe("ChallengeModeNamespace for the start page", () => {
  it("getAvailability() asks about one Challenge and encodes its id", async () => {
    const { ns, axios } = makeNamespace();

    await ns.getAvailability("first passport/x");

    expect(axios.get).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/challenges/first%20passport%2Fx/availability",
    );
  });

  it("startSession() posts the start as given", async () => {
    const { ns, axios } = makeNamespace();
    const body = {
      challengeId: "onboarding",
      participantName: "Mara L.",
      accessCode: "k7mq 4xrt",
      consent: true as const,
      language: "de" as const,
    };

    await ns.startSession(body);

    expect(axios.post).toHaveBeenCalledExactlyOnceWith("/challenge-mode/sessions", body);
  });
});
