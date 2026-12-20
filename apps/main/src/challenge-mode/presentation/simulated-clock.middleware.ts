import { Injectable, Logger, type NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { Clock } from "../../lib/clock";
import { SimulatedClockReader } from "../application/services/simulated-clock.reader";
import { challengeCookieTokenOf } from "./challenge-cookie";

/**
 * Runs every request of a browser with a running Challenge Session, guards included, on that
 * Challenge Session's Simulated Clock; so does all the work the request starts. Only the Challenge
 * cookie decides: nothing else the browser sends sets the offset. It never stands in the request's
 * way: a failed lookup is logged, and the request runs on real time.
 */
@Injectable()
export class SimulatedClockMiddleware implements NestMiddleware {
  private readonly logger = new Logger(SimulatedClockMiddleware.name);

  constructor(private readonly clockReader: SimulatedClockReader) {}

  async use(request: Request, _response: Response, next: NextFunction): Promise<void> {
    const offsetMs = await this.offsetOf(request);
    // Real time needs no Simulated Clock
    if (offsetMs === 0) {
      next();
      return;
    }
    Clock.runAhead(offsetMs, next);
  }

  private async offsetOf(request: Request): Promise<number> {
    try {
      return await this.clockReader.offsetInBrowser(challengeCookieTokenOf(request.headers.cookie));
    } catch (error) {
      this.logger.error(
        "Could not read the Simulated Clock of a Challenge cookie; the request runs on real time",
        error,
      );
      return 0;
    }
  }
}
