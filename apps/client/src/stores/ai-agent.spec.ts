import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MsgStatus, Sender, useAiAgentStore } from "./ai-agent.ts";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
}));

vi.mock("socket.io-client", () => ({
  io: () => ({
    connected: false,
    connect: vi.fn(),
    emit: vi.fn(),
    on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler),
  }),
}));

vi.mock("../const", () => ({ AGENT_WEBSOCKET_URL: "http://localhost:3000" }));

vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { permalink: "my-passport" } }),
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

describe("useAiAgentStore", () => {
  beforeEach(() => {
    mocks.handlers.clear();
    setActivePinia(createPinia());
  });

  function askQuestion() {
    const store = useAiAgentStore();
    store.connect();
    store.sendMessage("What is this made of?");
    return store;
  }

  function serverSends(event: string, payload: unknown) {
    mocks.handlers.get(event)?.(payload);
  }

  function lastReply(store: ReturnType<typeof useAiAgentStore>) {
    const { sender, text, status } = store.messages.at(-1)!;
    return { sender, text, status };
  }

  it("answers neutrally, without the numbers, when the token quota is used up", () => {
    const store = askQuestion();

    serverSends("limitError", {
      code: "QUOTA_EXCEEDED",
      msg: "Quota exceeded: 1000/1000 tokens used.",
    });

    expect(lastReply(store)).toEqual({
      sender: Sender.Bot,
      text: "presentation.chatUnavailable",
      status: MsgStatus.Error,
    });
    // the pending answer is replaced, not followed
    expect(store.messages).toHaveLength(2);
    expect(store.isLastMessagePendingFromBot).toBe(false);
  });

  it("answers the same when the AI provider rejects the request", () => {
    const store = askQuestion();

    serverSends("limitError", {
      code: "ERROR",
      msg: 'API error occurred: Status 429\nBody: {"message":"Rate limit exceeded"}',
    });

    expect(lastReply(store)).toEqual({
      sender: Sender.Bot,
      text: "presentation.chatUnavailable",
      status: MsgStatus.Error,
    });
    expect(store.messages).toHaveLength(2);
    expect(store.isLastMessagePendingFromBot).toBe(false);
  });
});
