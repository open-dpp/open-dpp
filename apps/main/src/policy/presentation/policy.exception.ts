import { HttpException, HttpStatus } from "@nestjs/common";
import type { LimitExceededDetails } from "../domain/limit-exceeded.error";

export class LimitExceededException extends HttpException {
  constructor(details: LimitExceededDetails) {
    super(
      {
        error: "limit_exceeded",
        message: "Limit exceeded",
        ...details,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
