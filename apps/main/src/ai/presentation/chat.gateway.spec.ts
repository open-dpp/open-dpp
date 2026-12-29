import type { Socket } from "socket.io";
import type { CustomDomainService } from "../../custom-domains/application/services/custom-domain.service";
import type { PermalinkApplicationService } from "../../permalink/application/services/permalink.application.service";
import type { CapturedLogs } from "../chat-logs.test-helpers";
import type { ChatService } from "../chat.service";
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { CustomDomain } from "../../custom-domains/domain/custom-domain";
import { CHAT_CONTENT, captureLogs } from "../chat-logs.test-helpers";
import { ChatGateway } from "./chat.gateway";

const BOT_REPLY = "The Pacemaker X2 holds 1.2 Ah.";

describe("ChatGateway", () => {
  let askAgent: Mock<ChatService["askAgent"]>;
  let gateway: ChatGateway;
  let client: Socket;
  let logs: CapturedLogs;
  let customDomain: CustomDomain | null;
  let customDomainsEnabled: boolean;
  let resolveToPassport: Mock;

  function connectClient(user?: { id: string }): Socket {
    return {
      data: { user },
      handshake: { headers: { host: "passports.acme.com:443" } },
      emit: vi.fn(),
    } as unknown as Socket;
  }

  beforeEach(() => {
    askAgent = vi.fn<ChatService["askAgent"]>();
    customDomain = null;
    customDomainsEnabled = true;
    resolveToPassport = vi.fn(async () => ({
      passport: { id: "passport-1", organizationId: "org-1" },
    }));
    const customDomainService = {
      isEnabled: () => customDomainsEnabled,
      findByRequestHostname: vi.fn(async (hostname) =>
        hostname === "passports.acme.com" ? customDomain : null,
      ),
    } as unknown as CustomDomainService;
    gateway = new ChatGateway(
      { askAgent } as unknown as ChatService,
      { resolveToPassport } as unknown as PermalinkApplicationService,
      customDomainService,
    );
    client = connectClient();
    logs = captureLogs();
  });

  afterEach(() => {
    logs.restore();
  });

  it("never logs the user's message or the bot's reply", async () => {
    askAgent.mockResolvedValue(BOT_REPLY);

    await gateway.handleMessage({ msg: CHAT_CONTENT, permalink: "permalink-1" }, client);

    expect(client.emit).toHaveBeenCalledWith("botMessage", BOT_REPLY);
    expect(logs.text()).not.toContain(CHAT_CONTENT);
    expect(logs.text()).not.toContain(BOT_REPLY);
  });

  it("asks the agent as the signed-in user and leaves the organization to the passport", async () => {
    askAgent.mockResolvedValue(BOT_REPLY);
    const user = { id: "user-1" };
    // an organization named by the client in the handshake does not decide what is read
    client = connectClient(user);
    client.data.member = { organizationId: "other-org" };

    await gateway.handleMessage({ msg: CHAT_CONTENT, permalink: "permalink-1" }, client);

    expect(askAgent).toHaveBeenCalledExactlyOnceWith(CHAT_CONTENT, "passport-1", user);
  });

  describe("on a custom domain", () => {
    function customDomainOf(organizationId: string) {
      return CustomDomain.create({
        organizationId,
        hostname: "passports.acme.com",
        instanceHostnames: [],
      })
        .withDnsCheck(true)
        .withHttpsVerified();
    }

    it("answers about a passport of the domain's organization, as to an anonymous visitor", async () => {
      customDomain = customDomainOf("org-1");
      askAgent.mockResolvedValue(BOT_REPLY);
      client = connectClient({ id: "user-1" });

      await gateway.handleMessage({ msg: CHAT_CONTENT, permalink: "permalink-1" }, client);

      expect(resolveToPassport).toHaveBeenCalledWith("permalink-1", { userId: undefined });
      expect(askAgent).toHaveBeenCalledExactlyOnceWith(CHAT_CONTENT, "passport-1", undefined);
      expect(client.emit).toHaveBeenCalledWith("botMessage", BOT_REPLY);
    });

    it("does not answer about a passport of another organization", async () => {
      customDomain = customDomainOf("org-2");

      await gateway.handleMessage({ msg: CHAT_CONTENT, permalink: "permalink-1" }, client);

      expect(askAgent).not.toHaveBeenCalled();
      expect(client.emit).toHaveBeenCalledWith("limitError", {
        msg: "Not found on passports.acme.com",
        code: "ERROR",
      });
    });

    it("does not answer while the instance offers no custom domains", async () => {
      customDomain = customDomainOf("org-1");
      customDomainsEnabled = false;

      await gateway.handleMessage({ msg: CHAT_CONTENT, permalink: "permalink-1" }, client);

      expect(resolveToPassport).not.toHaveBeenCalled();
      expect(askAgent).not.toHaveBeenCalled();
      expect(client.emit).toHaveBeenCalledWith("limitError", {
        msg: "Not found on passports.acme.com",
        code: "ERROR",
      });
    });
  });

  it("logs a failing chat without the error message that quotes the chat", async () => {
    askAgent.mockRejectedValue(new Error(`Provider rejected: ${CHAT_CONTENT}`));

    await gateway.handleMessage({ msg: CHAT_CONTENT, permalink: "permalink-1" }, client);

    expect(Logger.prototype.error).toHaveBeenCalledWith(
      "Unexpected error in chat handler: Error",
      expect.stringMatching(/^\s+at /),
    );
    expect(logs.text()).not.toContain(CHAT_CONTENT);
  });
});
