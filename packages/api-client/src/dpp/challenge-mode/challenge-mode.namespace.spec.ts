import { describe, expect, it, vi } from "vitest";
import { ChallengeModeNamespace } from "./challenge-mode.namespace";

function makeNamespace() {
  const get = vi.fn().mockResolvedValue({ data: {} });
  const post = vi.fn().mockResolvedValue({ data: {} });
  const del = vi.fn().mockResolvedValue({ data: undefined });
  const axios = { get, post, delete: del } as any;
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

describe("ChallengeModeNamespace for the Participant's Challenge Session", () => {
  it("getProgress() asks about the Challenge Session of this browser", async () => {
    const { ns, axios } = makeNamespace();

    await ns.getProgress();

    expect(axios.get).toHaveBeenCalledExactlyOnceWith("/challenge-mode/sessions/current");
  });

  it("markTaskDone() and giveUpTask() post to the Task, its id encoded", async () => {
    const { ns, axios } = makeNamespace();

    await ns.markTaskDone("customer view");
    await ns.giveUpTask("label/code");

    expect(axios.post.mock.calls).toEqual([
      ["/challenge-mode/sessions/current/tasks/customer%20view/done"],
      ["/challenge-mode/sessions/current/tasks/label%2Fcode/give-up"],
    ]);
  });

  it("rateTask() posts the rating as given, a skip too", async () => {
    const { ns, axios } = makeNamespace();

    await ns.rateTask("passport", { outcome: "sent", score: 4, comment: "Found it." });
    await ns.rateTask("passport", { outcome: "skipped" });

    expect(axios.post.mock.calls).toEqual([
      [
        "/challenge-mode/sessions/current/tasks/passport/rating",
        { outcome: "sent", score: 4, comment: "Found it." },
      ],
      ["/challenge-mode/sessions/current/tasks/passport/rating", { outcome: "skipped" }],
    ]);
  });

  it("report() posts what only the browser can tell", async () => {
    const { ns, axios } = makeNamespace();
    const report = {
      kind: "data-carrier-downloaded" as const,
      permalinkId: "permalink-1",
      format: "png" as const,
    };

    await ns.report(report);

    expect(axios.post).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/current/reports",
      report,
    );
  });

  it("moveClock() posts the step only; the server decides how far", async () => {
    const { ns, axios } = makeNamespace();

    await ns.moveClock("week");

    expect(axios.post).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/current/clock-moves",
      {
        step: "week",
      },
    );
  });
});

describe("ChallengeModeNamespace for Replays", () => {
  it("uploadReplayBatch() posts the batch of this browser's Challenge Session as given", async () => {
    const { ns, axios } = makeNamespace();
    const batch = {
      tabId: "tab-1",
      segmentId: "segment-a",
      number: 3,
      sentAt: 1_803_895_205_000,
      events: [{ type: 3, timestamp: 1_803_895_204_000, data: { source: 2 } }],
    };

    await ns.uploadReplayBatch(batch);

    expect(axios.post).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/current/replay-batches",
      batch,
      {},
    );
  });

  it("uploadReplayBatch() with a time limit lets the request fail once it is over", async () => {
    const { ns, axios } = makeNamespace();
    const batch = {
      tabId: "tab-1",
      segmentId: "segment-a",
      number: 5,
      sentAt: 1_803_895_215_000,
      events: [{ type: 3, timestamp: 1_803_895_214_000, data: { source: 2 } }],
    };

    await ns.uploadReplayBatch(batch, { timeoutMs: 15_000 });

    expect(axios.post).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/current/replay-batches",
      batch,
      { timeout: 15_000 },
    );
  });

  it("uploadReplayBatch() with keepalive sends through fetch, which a hidden page may still finish", async () => {
    const { ns, axios } = makeNamespace();
    const batch = {
      tabId: "tab-1",
      segmentId: "segment-a",
      number: 4,
      sentAt: 1_803_895_210_000,
      events: [{ type: 3, timestamp: 1_803_895_209_000, data: { source: 2 } }],
    };

    await ns.uploadReplayBatch(batch, { keepalive: true });

    expect(axios.post).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/current/replay-batches",
      batch,
      { adapter: "fetch", fetchOptions: { keepalive: true } },
    );
  });

  it("getReplay() asks about one Challenge Session's Replay, its id encoded", async () => {
    const { ns, axios } = makeNamespace();

    await ns.getReplay("session/1");

    expect(axios.get).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/session%2F1/replay",
    );
  });

  it("getReplaySegmentEvents() asks for one segment's events, both ids encoded", async () => {
    const { ns, axios } = makeNamespace();

    await ns.getReplaySegmentEvents("session/1", "segment a");

    expect(axios.get).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/session%2F1/replay/segments/segment%20a/events",
    );
  });
});

describe("ChallengeModeNamespace for withdrawal and deletion", () => {
  it("withdrawCurrentSession() posts Stop and delete for this browser's Challenge Session", async () => {
    const { ns, axios } = makeNamespace();

    await ns.withdrawCurrentSession();

    expect(axios.post).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/current/withdrawal",
    );
  });

  it("closeCurrentSession() has the backend drop this browser's Challenge cookie", async () => {
    const { ns, axios } = makeNamespace();

    await ns.closeCurrentSession();

    expect(axios.delete).toHaveBeenCalledExactlyOnceWith("/challenge-mode/sessions/current");
  });

  it("withdrawWithAccessCode() posts the code as typed", async () => {
    const { ns, axios } = makeNamespace();

    await ns.withdrawWithAccessCode("k7mq 4xrt");

    expect(axios.post).toHaveBeenCalledExactlyOnceWith("/challenge-mode/withdrawals", {
      accessCode: "k7mq 4xrt",
    });
  });

  it("deleteReplay() deletes one Challenge Session's Replay, its id encoded", async () => {
    const { ns, axios } = makeNamespace();

    await ns.deleteReplay("session 1/x");

    expect(axios.delete).toHaveBeenCalledExactlyOnceWith(
      "/challenge-mode/sessions/session%201%2Fx/replay",
    );
  });
});
