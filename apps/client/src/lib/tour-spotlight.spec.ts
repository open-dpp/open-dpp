import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeSpotlight, type Spotlight } from "./tour-spotlight.ts";

describe("makeSpotlight", () => {
  const onClose = vi.fn();
  const onMissing = vi.fn();
  let spotlight: Spotlight;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    // jsdom has no layout, and only a visible control can be highlighted
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 10, 10));
    document.body.innerHTML = "<button id='control'>Add</button>";
    spotlight = makeSpotlight({ closeLabel: "End tour", onClose, onMissing });
  });

  afterEach(() => {
    spotlight.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const control = () => document.getElementById("control");
  const card = () => document.querySelector(".tour-card");
  const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.click();

  it("explains the control in a card", async () => {
    spotlight.show({ title: "Add a passport", text: "Click it.", target: control });
    await vi.waitFor(() => expect(card()).not.toBeNull());

    expect(card()!.textContent).toContain("Add a passport");
    expect(card()!.textContent).toContain("Click it.");
  });

  it("shows markup in a text as text", () => {
    spotlight.show({ title: "<img src=x onerror=alert(1)>", text: "<b>bold</b>" });

    expect(card()!.querySelector("img, b")).toBeNull();
    expect(card()!.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("reports the buttons of the card", () => {
    const onClick = vi.fn();
    spotlight.show({ title: "Done", text: "", next: { label: "Finish", onClick } });

    click(".driver-popover-next-btn");
    expect(onClick).toHaveBeenCalledOnce();

    click(".driver-popover-close-btn");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("reports a click on the control until the next station is shown", async () => {
    const onTargetClick = vi.fn();
    spotlight.show({ title: "", text: "", target: control, isTargetUsable: true, onTargetClick });
    await vi.waitFor(() => expect(card()).not.toBeNull());

    control()!.click();
    spotlight.show({ title: "Next station", text: "" });
    control()!.click();

    expect(onTargetClick).toHaveBeenCalledOnce();
  });

  it("waits for a control that shows up later", async () => {
    document.body.innerHTML = "";
    spotlight.show({ title: "", text: "", target: control });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(card()).toBeNull();

    document.body.innerHTML = "<button id='control'>Add</button>";
    await vi.advanceTimersByTimeAsync(100);

    expect(card()).not.toBeNull();
    expect(onMissing).not.toHaveBeenCalled();
  });

  it("reports a control that does not show up", async () => {
    document.body.innerHTML = "";
    spotlight.show({ title: "", text: "", target: control });

    await vi.advanceTimersByTimeAsync(11_000);

    expect(onMissing).toHaveBeenCalledOnce();
  });

  it("can be closed while it waits for the next control", () => {
    spotlight.show({ title: "Create", text: "" });
    spotlight.show({ title: "Values", text: "", target: () => null });

    click(".driver-popover-close-btn");

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("takes the card away", () => {
    spotlight.show({ title: "Done", text: "" });

    spotlight.clear();

    expect(card()).toBeNull();
  });
});
