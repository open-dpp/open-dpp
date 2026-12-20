import { Readable } from "node:stream";
import { pipeline } from "node:stream";
import { createGzip } from "node:zlib";
import { HttpStatus, type Logger, StreamableFile } from "@nestjs/common";
import type { Request, Response } from "express";

const JSON_TYPE = "application/json; charset=utf-8";

/**
 * Sends `chunks`, the text of one JSON document, as it is read: gzip-compressed for a client that
 * takes gzip, plain otherwise. A failure before anything was sent answers 500 as JSON; a later one
 * cuts the response off, so it never looks complete. Both are logged with `failure`.
 */
export function streamJson(
  chunks: AsyncIterable<string>,
  request: Request,
  response: Response,
  log: { logger: Logger; failure: string },
): StreamableFile {
  const json = Readable.from(chunks);
  const compressed = request.acceptsEncodings("gzip", "identity") === "gzip";
  response.setHeader("Vary", "Accept-Encoding");
  response.setHeader("Cache-Control", "no-store");
  if (compressed) {
    response.setHeader("Content-Encoding", "gzip");
  }
  return new StreamableFile(compressed ? gzipped(json) : json, { type: JSON_TYPE })
    .setErrorLogger((error) => log.logger.error(log.failure, error))
    .setErrorHandler((error) => {
      log.logger.error(log.failure, error);
      if (response.destroyed) {
        return;
      }
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.removeHeader("Content-Encoding");
      response
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .type(JSON_TYPE)
        .json({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: "Internal Server Error" });
    });
}

function gzipped(json: Readable): Readable {
  const gzip = createGzip();
  // A failure of `json` destroys `gzip` with it and reaches the error handler above; a client
  // that goes away only ends the pipeline early, which is no fault
  pipeline(json, gzip, () => undefined);
  return gzip;
}
