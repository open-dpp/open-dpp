import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { Catch, Logger } from "@nestjs/common";
import { LimitExceededError } from "../domain/limit-exceeded.error";
import { LimitExceededException } from "./policy.exception";

/**
 * A write that passed the `PolicyGuard` can still be refused inside its transaction, when another
 * request took the last place first. That refusal is answered like the one of the guard: 429 with
 * `{ error, message, key, limit, used }`, and `reset` and `resetDate` for a Quota.
 */
@Catch(LimitExceededError)
export class LimitExceededErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(LimitExceededErrorFilter.name);

  catch(error: LimitExceededError, host: ArgumentsHost) {
    if (host.getType() !== "http") {
      // nothing outside HTTP changes a Usage today, so there is no answer to give here
      this.logger.error(`A limit was exceeded outside an HTTP request: ${error.message}`);
      return;
    }
    const answer = new LimitExceededException(error.details);
    host.switchToHttp().getResponse().status(answer.getStatus()).json(answer.getResponse());
  }
}
