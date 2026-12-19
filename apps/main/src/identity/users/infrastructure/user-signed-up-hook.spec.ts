import { describe, expect, it, vi } from "vitest";
import type { Logger } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { USER_SIGNED_UP_EVENT, UserSignedUpEvent } from "../domain/events/user-signed-up.event";
import { announceSignUp } from "./user-signed-up-hook";

const SIGN_UP = { path: "/sign-up/email", headers: new Headers({ cookie: "a=1; b=2" }) };

function silentLogger() {
  return { error: vi.fn() } as unknown as Logger & { error: ReturnType<typeof vi.fn> };
}

describe("announceSignUp", () => {
  it("tells the listeners who signed up, with the cookies of the sign-up request", async () => {
    const emitter = new EventEmitter2();
    const heard: UserSignedUpEvent[] = [];
    emitter.on(USER_SIGNED_UP_EVENT, async (event: UserSignedUpEvent) => {
      heard.push(event);
    });

    await announceSignUp(emitter, silentLogger(), { id: "user-1" }, SIGN_UP);

    expect(heard).toEqual([
      UserSignedUpEvent.create({ userId: "user-1", cookieHeader: "a=1; b=2" }),
    ]);
  });

  it("waits for the listeners, so the sign-up answers once they are done", async () => {
    const emitter = new EventEmitter2();
    let finished = false;
    emitter.on(USER_SIGNED_UP_EVENT, async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      finished = true;
    });

    await announceSignUp(emitter, silentLogger(), { id: "user-1" }, SIGN_UP);

    expect(finished).toBe(true);
  });

  it.each([
    ["a User an admin creates", { path: "/admin/create-user" }],
    ["a User created outside any request", null],
  ])("announces nothing for %s", async (_case, context) => {
    const emitter = new EventEmitter2();
    const listener = vi.fn();
    emitter.on(USER_SIGNED_UP_EVENT, listener);

    await announceSignUp(emitter, silentLogger(), { id: "user-1" }, context);

    expect(listener).not.toHaveBeenCalled();
  });

  it("announces a sign-up without cookies", async () => {
    const emitter = new EventEmitter2();
    const listener = vi.fn();
    emitter.on(USER_SIGNED_UP_EVENT, listener);

    await announceSignUp(emitter, silentLogger(), { id: "user-1" }, { path: "/sign-up/email" });

    expect(listener).toHaveBeenCalledWith(
      UserSignedUpEvent.create({ userId: "user-1", cookieHeader: undefined }),
    );
  });

  it("never throws, so a failing listener cannot break the sign-up: it logs the User", async () => {
    const emitter = new EventEmitter2();
    emitter.on(USER_SIGNED_UP_EVENT, async () => {
      throw new Error("listener failed");
    });
    const logger = silentLogger();

    await expect(
      announceSignUp(emitter, logger, { id: "user-1" }, SIGN_UP),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("user-1"), expect.any(Error));
  });

  it("does nothing where no event emitter is wired", async () => {
    await expect(
      announceSignUp(undefined, silentLogger(), { id: "user-1" }, SIGN_UP),
    ).resolves.toBeUndefined();
  });
});
