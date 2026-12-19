import { Injectable, Logger, type NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { betterAuthPath } from "../../identity/auth/presentation/blocked-better-auth-paths";
import { ChallengeSessionEndingService } from "../application/services/challenge-session-ending.service";
import { challengeCookieTokenOf } from "./challenge-cookie";

/**
 * Signing out in a browser ends the Challenge Session running there, once better-auth has
 * accepted the sign-out. It never stands in the sign-out's way: a failure is only logged.
 */
@Injectable()
export class ChallengeSignOutMiddleware implements NestMiddleware {
  private readonly logger = new Logger(ChallengeSignOutMiddleware.name);

  constructor(private readonly ending: ChallengeSessionEndingService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const token = challengeCookieTokenOf(request.headers.cookie);
    if (request.method === "POST" && token && betterAuthPath(request.originalUrl) === "/sign-out") {
      response.on("finish", () => {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          this.ending
            .endInBrowser(token, "signed-out")
            .catch((error: unknown) =>
              this.logger.error("Could not end the Challenge Session of a sign-out", error),
            );
        }
      });
    }
    next();
  }
}
