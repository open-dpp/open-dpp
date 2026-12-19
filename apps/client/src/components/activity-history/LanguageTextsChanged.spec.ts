import type { LanguageTextChangedDto } from "@open-dpp/dto";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import LanguageTextsChanged from "./LanguageTextsChanged.vue";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

function sides(change: Pick<LanguageTextChangedDto, "op" | "oldValue" | "newValue">) {
  const wrapper = mount(LanguageTextsChanged, {
    props: { path: "s1.Handling", values: [{ lng: "en", ...change }] },
    global: {
      components: {
        IdShortPath: { template: "<span />" },
        Divider: { template: "<div />" },
        DescriptionTerm: {
          props: ["dt"],
          template: `<div class="side"><dt>{{ dt }}</dt><dd><slot /></dd></div>`,
        },
      },
    },
  });
  return wrapper.findAll(".side").map((side) => [side.get("dt").text(), side.get("dd").text()]);
}

const oldSide = "activityHistory.oldValue";
const newSide = "activityHistory.newValue";
const empty = "activityHistory.emptyText";

describe("LanguageTextsChanged", () => {
  it.each([
    {
      change: { op: "replace" as const, oldValue: "Fragile", newValue: "" },
      expected: [
        [oldSide, "Fragile"],
        [newSide, empty],
      ],
    },
    {
      change: { op: "replace" as const, oldValue: "", newValue: "Fragile" },
      expected: [
        [oldSide, empty],
        [newSide, "Fragile"],
      ],
    },
    {
      change: { op: "add" as const, oldValue: null, newValue: "" },
      expected: [[newSide, empty]],
    },
    {
      change: { op: "remove" as const, oldValue: "Fragile", newValue: null },
      expected: [[oldSide, "Fragile"]],
    },
  ])("shows the present sides of a $op change", ({ change, expected }) => {
    expect(sides(change)).toEqual(expected);
  });
});
