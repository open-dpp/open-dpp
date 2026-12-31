import { Logger, UseFilters, UseGuards } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { NotFoundError, SocketIoExceptionFilter } from "@open-dpp/exception";
import { Server, Socket } from "socket.io";
import { CustomDomainService } from "../../custom-domains/application/services/custom-domain.service";
import { hostnameOfHostHeader } from "../../custom-domains/presentation/request-custom-domain";
import { WebsocketAuthGuard } from "../../identity/auth/infrastructure/guards/websocket-auth.guard";
import { OptionalAuth } from "../../identity/auth/presentation/decorators/optional-auth.decorator";
import { PermalinkApplicationService } from "../../permalink/application/services/permalink.application.service";
import { logChatError } from "../chat-error-log";
import { ChatService } from "../chat.service";
import { LatestApiVersionWithPrefixDto } from "@open-dpp/dto";

@UseGuards(WebsocketAuthGuard)
@WebSocketGateway({ cors: true, path: `/api/${LatestApiVersionWithPrefixDto}/ai-socket` })
@UseFilters(new SocketIoExceptionFilter())
export class ChatGateway {
  private readonly logger: Logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly chatService: ChatService,
    private readonly permalinkApplicationService: PermalinkApplicationService,
    private readonly customDomainService: CustomDomainService,
  ) {}

  @OptionalAuth()
  @SubscribeMessage("userMessage")
  async handleMessage(
    @MessageBody() message: { msg: string; permalink: string },
    @ConnectedSocket() client: Socket,
  ) {
    const startTime = Date.now();

    try {
      // Socket.io requests do not pass the host gate, so its rules for a custom domain are applied
      // here: only passports of its organization, and visitors are always anonymous
      const customDomain = await this.customDomainService.findByRequestHostname(
        hostnameOfHostHeader(client.handshake.headers.host),
      );
      if (customDomain && !this.customDomainService.isEnabled()) {
        throw new NotFoundError(`Not found on ${customDomain.hostname}`);
      }
      const user = customDomain ? undefined : client.data.user;
      const { passport } = await this.permalinkApplicationService.resolveToPassport(
        message.permalink,
        { userId: user?.id },
      );
      customDomain?.assertServes(passport.organizationId);

      // What the caller may read is decided by the passport's own organization, not by an
      // organization the client names in the handshake
      const reply = await this.chatService.askAgent(message.msg, passport.id, user);
      client.emit("botMessage", reply);
      const endTime = Date.now();
      const executionTime = endTime - startTime;
      this.logger.log(`Processing time: ${executionTime}ms`);
    } catch (error) {
      if (error instanceof Error) {
        if (error.name !== "QuotaExceededError") {
          logChatError(this.logger, "Unexpected error in chat handler", error);
        }
        client.emit("limitError", {
          msg: error.message,
          code: error.name === "QuotaExceededError" ? "QUOTA_EXCEEDED" : "ERROR",
        });
      } else {
        logChatError(this.logger, "Unknown error in chat handler", error);
        client.emit("limitError", {
          msg: "An error occurred",
          code: "ERROR",
        });
      }
    }
  }
}
