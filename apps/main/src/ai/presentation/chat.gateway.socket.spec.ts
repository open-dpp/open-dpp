import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type INestApplication, StandardSchemaValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { LatestApiVersionWithPrefixDto } from "@open-dpp/dto";
import { io, type Socket } from "socket.io-client";
import { WebsocketAuthGuard } from "../../identity/auth/infrastructure/guards/websocket-auth.guard";
import { PermalinkApplicationService } from "../../permalink/application/services/permalink.application.service";
import { UniqueProductIdentifierRepository } from "../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import { ChatService } from "../chat.service";
import { ChatGateway } from "./chat.gateway";

const QUESTION = "How much does the battery hold?";
const BOT_REPLY = "The Pacemaker X2 holds 1.2 Ah.";

/**
 * Global pipes also run on gateway handlers. The chat message carries no schema, so the validation
 * pipe of the production bootstrap has to hand it to the handler exactly as the client sent it.
 */
describe("ChatGateway behind the global validation pipe", () => {
  let app: INestApplication;
  let client: Socket;
  const askAgent = vi.fn<ChatService["askAgent"]>();
  const resolveToPassport = vi.fn(async () => ({ passport: { id: "passport-1" } }));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        ChatGateway,
        { provide: ChatService, useValue: { askAgent } },
        { provide: PermalinkApplicationService, useValue: { resolveToPassport } },
        {
          provide: UniqueProductIdentifierRepository,
          useValue: { findOneByReferencedId: async () => ({ uuid: "upi-1" }) },
        },
      ],
    })
      .overrideGuard(WebsocketAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.listen(0);

    // the IPv6 loopback, where no foreign IPv4-only listener can take the port (see test/supertest-loopback.spec.ts)
    const { port, family } = app.getHttpServer().address() as AddressInfo;
    const host = family === "IPv6" ? "[::1]" : "127.0.0.1";
    client = io(`http://${host}:${port}`, {
      path: `/api/${LatestApiVersionWithPrefixDto}/ai-socket`,
      transports: ["websocket"],
    });
    await new Promise<void>((resolve, reject) => {
      client.once("connect", resolve);
      client.once("connect_error", reject);
    });
  });

  afterAll(async () => {
    client?.disconnect();
    await app?.close();
  });

  it("hands the chat message to the agent as the client sent it", async () => {
    askAgent.mockResolvedValue(BOT_REPLY);
    const reply = new Promise<string>((resolve, reject) => {
      client.once("botMessage", resolve);
      // the gateway reports a failing handler here, not as an exception
      client.once("limitError", (error: { msg: string }) => reject(new Error(error.msg)));
    });

    client.emit("userMessage", { msg: QUESTION, permalink: "permalink-1" });

    expect(await reply).toBe(BOT_REPLY);
    expect(resolveToPassport).toHaveBeenCalledExactlyOnceWith("permalink-1", {
      userId: undefined,
    });
    expect(askAgent).toHaveBeenCalledExactlyOnceWith(QUESTION, "upi-1", undefined);
  });
});
