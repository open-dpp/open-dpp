import type { AccessCodeDto, ChallengeSummaryDto } from "@open-dpp/dto";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter } from "vue-router";
import {
  afterStart,
  listedSession,
  sessionTask,
  usedAccessCode,
} from "../../../lib/listed-challenge-session.test-helpers.ts";
import enUS from "../../../translations/en-US.json";
import AccessCodeTable from "./AccessCodeTable.vue";
import { tooltipStub } from "./replay-view.test-helpers.ts";

const CHALLENGES: ChallengeSummaryDto[] = [
  { id: "onboarding", title: { en: "Getting started", de: "Der Einstieg" } },
];

const DELETED_AT = afterStart(20 * 60_000);

describe("AccessCodeTable, the rows of Challenge Sessions", () => {
  let wrapper: VueWrapper;

  afterEach(() => {
    wrapper?.unmount();
  });

  async function show(accessCodes: AccessCodeDto[]) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: "/admin/challenge-mode",
          name: "AdminChallengeModeView",
          component: { template: "<div />" },
        },
      ],
    });
    await router.push("/admin/challenge-mode");
    wrapper = mount(AccessCodeTable, {
      props: { accessCodes, challenges: CHALLENGES, loading: false },
      global: {
        plugins: [
          router,
          PrimeVue,
          createI18n({ legacy: false, locale: "en-US", messages: { "en-US": enUS } }),
        ],
        directives: { tooltip: tooltipStub },
      },
    });
    await flushPromises();
  }

  function row(index = 0) {
    return wrapper.findAll('[data-testid="access-code-row"]')[index];
  }

  function taskIcons(index = 0) {
    return row(index)
      .findAll('[data-testid="session-task-icon"]')
      .map((icon) => icon.attributes("aria-label"));
  }

  async function unfold(index = 0) {
    await row(index).get('[data-testid="toggle-session"]').trigger("click");
  }

  it("lists a running session with its Participant and Tasks, but neither Watch nor Delete", async () => {
    await show([
      usedAccessCode(
        listedSession({
          end: null,
          tasks: [
            sessionTask({ outcome: "done", cameUpAt: afterStart(0), endedAt: afterStart(60_000) }),
            sessionTask({ id: "email-proof", outcome: "active", cameUpAt: afterStart(60_000) }),
            sessionTask({ id: "organization" }),
          ],
        }),
      ),
    ]);

    expect(row().get(".p-tag").text()).toBe("Running");
    expect(row().get(".p-tag").attributes("data-tooltip")).toMatch(
      /^Running since .+\. The Replay opens once the session has ended\.$/,
    );
    expect(row().text()).toContain("Aylin");
    expect(taskIcons()).toEqual(["Task 1 · Done", "Task 2 · Running", "Task 3 · Not reached"]);
    expect(row().find('[data-testid="watch-replay"]').exists()).toBe(false);

    await unfold();

    expect(wrapper.text()).toContain("Started");
    expect(wrapper.find('[data-testid="delete-replay"]').exists()).toBe(false);
  });

  it("names each Task's goal and outcome in its icon's tooltip", async () => {
    await show([usedAccessCode()]);

    expect(row().get('[data-testid="session-task-icon"]').attributes("data-tooltip")).toBe(
      "Task 1 · Done\nGet access to open-dpp.",
    );
  });

  it("lists an ended session with its Task outcomes and Watch, which opens its Replay's own address", async () => {
    await show([usedAccessCode()]);

    expect(row().get(".p-tag").text()).toBe("Used");
    expect(row().text()).toContain("Aylin");
    expect(taskIcons()).toEqual(["Task 1 · Done", "Task 2 · Given up", "Task 3 · Not finished"]);
    expect(row().get('[data-testid="watch-replay"]').attributes("href")).toBe(
      "/admin/challenge-mode?replay=session-1",
    );
  });

  it("unfolds an ended session into its start, duration, deletion date, outcomes and Delete Replay", async () => {
    await show([usedAccessCode()]);

    await unfold();

    const details = wrapper.get('[data-testid="session-details"]');
    expect(details.text()).toContain("Started");
    expect(details.text()).toContain("15:00");
    expect(details.text()).toMatch(/Deleted on .*2027/);
    expect(details.text()).toContain("Ease 4 of 5");
    expect(details.text()).toContain("Quick.");

    await details.get('[data-testid="delete-replay"]').trigger("click");

    expect(wrapper.emitted("deleteReplay")).toEqual([[usedAccessCode()]]);
  });

  it("folds an unfolded row once its Replay is deleted, leaving no detail behind", async () => {
    await show([usedAccessCode()]);
    await unfold();

    await wrapper.setProps({
      accessCodes: [
        usedAccessCode(
          listedSession({
            participantName: null,
            replayDeletion: { at: DELETED_AT, by: "admin" },
            tasks: [],
          }),
        ),
      ],
    });

    expect(row().get(".p-tag").text()).toBe("Used · deleted");
    expect(wrapper.find('[data-testid="session-details"]').exists()).toBe(false);
  });

  it("still offers Watch for a session that recorded nothing, for its outcomes", async () => {
    await show([usedAccessCode(listedSession({ recorded: false }))]);

    expect(row().find('[data-testid="watch-replay"]').exists()).toBe(true);
  });

  it("shows a withdrawn and a deleted session without Participant, Tasks, Watch or details", async () => {
    await show([
      usedAccessCode(
        listedSession({
          id: "session-1",
          participantName: null,
          end: { at: DELETED_AT, reason: "withdrawn" },
          replayDeletion: { at: DELETED_AT, by: "participant" },
          tasks: [],
        }),
      ),
      usedAccessCode(
        listedSession({
          id: "session-2",
          participantName: null,
          replayDeletion: { at: DELETED_AT, by: "admin" },
          tasks: [],
        }),
      ),
    ]);

    for (const index of [0, 1]) {
      expect(taskIcons(index)).toEqual([]);
      expect(row(index).find('[data-testid="watch-replay"]').exists()).toBe(false);
      expect(row(index).find('[data-testid="toggle-session"]').exists()).toBe(false);
    }
    expect(row(0).get(".p-tag").text()).toBe("Used · withdrawn");
    expect(row(1).get(".p-tag").text()).toBe("Used · deleted");
  });
});
