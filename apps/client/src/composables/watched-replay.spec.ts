import type { AccessCodeDto } from "@open-dpp/dto";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { listedSession, usedAccessCode } from "../lib/listed-challenge-session.test-helpers.ts";
import { replayLocationOf, useWatchedReplay } from "./watched-replay.ts";

async function watching(path: string, accessCodes: AccessCodeDto[]) {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/admin/challenge-mode",
        name: "AdminChallengeModeView",
        component: { template: "<div />" },
      },
    ],
  });
  await router.push(path);
  let watched: ReturnType<typeof useWatchedReplay> | undefined;
  mount(
    defineComponent({
      setup() {
        watched = useWatchedReplay(ref(accessCodes));
        return {};
      },
      template: "<div />",
    }),
    { global: { plugins: [router] } },
  );
  if (!watched) throw new Error("The composable did not run");
  return { router, ...watched };
}

describe("useWatchedReplay", () => {
  it("watches the ended session the address names", async () => {
    const { watched } = await watching("/admin/challenge-mode?replay=session-1", [
      usedAccessCode(listedSession({ id: "session-1" })),
    ]);

    expect(watched.value?.challengeSession.id).toBe("session-1");
  });

  it.each([
    ["no session", "/admin/challenge-mode", listedSession({ id: "session-1" })],
    [
      "an unknown session",
      "/admin/challenge-mode?replay=other",
      listedSession({ id: "session-1" }),
    ],
    [
      "a running session",
      "/admin/challenge-mode?replay=session-1",
      listedSession({ id: "session-1", end: null }),
    ],
    [
      "a deleted Replay",
      "/admin/challenge-mode?replay=session-1",
      listedSession({
        id: "session-1",
        replayDeletion: { at: "2027-03-02T09:00:00.000Z", by: "admin" },
      }),
    ],
  ])("watches nothing for an address naming %s", async (_case, path, session) => {
    const { watched } = await watching(path, [usedAccessCode(session)]);

    expect(watched.value).toBeNull();
  });

  it("closes by dropping the session from the address, keeping the page", async () => {
    const { router, close } = await watching("/admin/challenge-mode?replay=session-1", [
      usedAccessCode(),
    ]);

    close();
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe("/admin/challenge-mode");
  });

  it("leaves an address it cannot show for the page itself", async () => {
    const { router, leaveUnwatchableAddress } = await watching(
      "/admin/challenge-mode?replay=session-1",
      [usedAccessCode(listedSession({ id: "session-1", end: null }))],
    );

    leaveUnwatchableAddress();
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe("/admin/challenge-mode");
  });

  it("names the address that opens a session's Replay", () => {
    expect(replayLocationOf("session-1")).toEqual({
      name: "AdminChallengeModeView",
      query: { replay: "session-1" },
    });
  });
});
