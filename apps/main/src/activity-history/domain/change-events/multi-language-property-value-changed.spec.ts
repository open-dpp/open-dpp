import { beforeAll, describe, expect, it } from "vitest";
import { IdShortPath } from "../../../aas/domain/common/id-short-path";
import { LanguageText } from "../../../aas/domain/common/language-text";
import { parseChangeEvent } from "./change-event";
import { ChangeEventTypes } from "./change-event-types";
import { MultiLanguagePropertyValueChanged } from "./language-text-collection-changed";
import { registerChangeEventClasses } from "./register-change-event-classes";

describe("multiLanguagePropertyValueChanged", () => {
  const path = IdShortPath.create({ path: "section.text" });
  const english = (text: string) => LanguageText.create({ language: "en", text });
  const german = (text: string) => LanguageText.create({ language: "de", text });

  beforeAll(() => {
    registerChangeEventClasses();
  });

  it("should record add, replace and remove operations per language", () => {
    const event = MultiLanguagePropertyValueChanged.create({
      path,
      oldValue: [english("before"), german("vorher")],
      newValue: [english("after")],
    });
    expect(event.type).toEqual(ChangeEventTypes.MultiLanguagePropertyValueChanged);
    expect(event.values).toEqual([
      { lng: "de", op: "remove", oldValue: "vorher", newValue: null },
      { lng: "en", op: "replace", oldValue: "before", newValue: "after" },
    ]);
    expect(event.isNoop()).toBe(false);
  });

  it("should record the first text of a previously empty value as add", () => {
    const event = MultiLanguagePropertyValueChanged.create({
      path,
      oldValue: [],
      newValue: [german("neu")],
    });
    expect(event.values).toEqual([{ lng: "de", op: "add", oldValue: null, newValue: "neu" }]);
  });

  it("should be a noop when the texts are unchanged", () => {
    const event = MultiLanguagePropertyValueChanged.create({
      path,
      oldValue: [english("same"), german("gleich")],
      newValue: [german("gleich"), english("same")],
    });
    expect(event.values).toEqual([]);
    expect(event.isNoop()).toBe(true);
  });

  it("should round trip through plain and the event registry", () => {
    const event = MultiLanguagePropertyValueChanged.create({
      path,
      oldValue: [english("before")],
      newValue: [english("after")],
    });
    const plain = event.toPlain();
    expect(plain).toEqual({
      type: "MultiLanguagePropertyValueChanged",
      path: "section.text",
      values: [{ lng: "en", op: "replace", oldValue: "before", newValue: "after" }],
    });
    const parsed = parseChangeEvent(plain);
    expect(parsed).toBeInstanceOf(MultiLanguagePropertyValueChanged);
    expect(parsed.toPlain()).toEqual(plain);
  });
});
