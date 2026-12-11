import { ChangeEventDtoTypes } from "@open-dpp/dto";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import deDE from "../../translations/de-DE.json";
import enUS from "../../translations/en-US.json";
import EditorActivityHistory from "./EditorActivityHistory.vue";

const values = [{ lng: "de", op: "modified", oldValue: "Zart", newValue: "Zerbrechlich" }];

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("vue-router", () => ({ useRoute: () => ({ query: {} }) }));
// The API boundary: one activity holding a changed multi-language value.
vi.mock("../../composables/activity-history.ts", () => ({
  useActivityHistory: () => ({
    activities: ref([
      {
        header: {
          id: "a1",
          createdAt: "2026-01-01T00:00:00.000Z",
          type: "SubmodelElementModified",
        },
        payload: {
          changes: [{ type: "MultiLanguagePropertyValueChanged", path: "s1.Handling", values }],
        },
      },
    ]),
    fetchActivities: vi.fn(),
    changePeriod: vi.fn(),
    period: ref([new Date(), new Date()]),
  }),
}));
vi.mock("../../composables/pagination.ts", () => ({
  usePagination: () => ({ nextPage: vi.fn(), reloadCurrentPage: vi.fn(), resetCursor: vi.fn() }),
}));

const slotted = { template: "<div><slot /></div>" };

describe("EditorActivityHistory", () => {
  it("shows the changed texts of a multi-language property", async () => {
    const wrapper = mount(EditorActivityHistory, {
      props: { id: "p1", type: "passport" as never },
      global: {
        components: {
          Toolbar: slotted,
          Button: slotted,
          Card: { template: `<div><slot name="content" /></div>` },
          Timeline: {
            props: ["value"],
            template: `<div><div v-for="item in value"><slot name="content" :item="item" /></div></div>`,
          },
          TimelineContentItem: slotted,
          LanguageTextsChanged: {
            name: "LanguageTextsChanged",
            props: ["path", "values"],
            template: "<div />",
          },
        },
      },
    });
    await flushPromises();

    const changed = wrapper.findComponent({ name: "LanguageTextsChanged" });
    expect(changed.props()).toEqual({ path: "s1.Handling", values });
  });

  it.each([enUS, deDE])("labels the change type", (messages) => {
    expect(messages.activityHistory.changeTypes).toHaveProperty(
      ChangeEventDtoTypes.MultiLanguagePropertyValueChanged,
    );
  });
});
