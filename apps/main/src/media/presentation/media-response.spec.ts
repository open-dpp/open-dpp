import { Readable } from "node:stream";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { Media } from "../domain/media";
import { SVG_CONTENT_SECURITY_POLICY, sendMediaFile, toPublicMediaInfo } from "./media-response";

function mediaOfType(mimeType: string): Media {
  return Media.create({
    title: "manual.pdf",
    description: "manual.pdf",
    mimeType,
    fileExtension: "pdf",
    size: 100,
    originalFilename: "manual.pdf",
    bucket: "bucket",
    objectName: "product-passport-files/upi/field",
    eTag: "etag",
    versionId: "v1",
    ownedByOrganizationId: "organization",
    createdByUserId: "creator",
    uniqueProductIdentifier: "upi",
    dataFieldId: "field",
  });
}

const media = mediaOfType("application/pdf");

/** A file stream that fails, optionally after it has sent its first chunk. */
function failingStream({ afterFirstChunk }: { afterFirstChunk: boolean }): Readable {
  let chunkSent = !afterFirstChunk;
  return new Readable({
    read() {
      if (!chunkSent) {
        chunkSent = true;
        this.push(Buffer.from("partial content"));
        return;
      }
      setImmediate(() => this.destroy(new Error("storage failed")));
    },
  });
}

function appServing(stream: Readable, served: Media = media): express.Express {
  const app = express();
  app.get("/file", (_req, res) => sendMediaFile(res, { media: served, stream }));
  return app;
}

/** The headers a stored file of the given type is answered with. */
async function headersOfFileStoredAs(mimeType: string) {
  const response = await request(appServing(Readable.from(["content"]), mediaOfType(mimeType)))
    .get("/file")
    .responseType("blob");
  expect(response.status).toBe(200);
  return response.headers;
}

describe("sendMediaFile", () => {
  it.each(["image/webp", "image/png", "image/jpeg", "application/pdf", "image/heic"])(
    "serves a file stored as %s under that type, shown in place",
    async (mimeType) => {
      const headers = await headersOfFileStoredAs(mimeType);

      expect(headers["content-type"]).toBe(mimeType);
      expect(headers["content-disposition"]).toBeUndefined();
      expect(headers["content-security-policy"]).toBeUndefined();
      expect(headers["x-content-type-options"]).toBe("nosniff");
    },
  );

  it("serves an SVG under its type with the sandboxing policy", async () => {
    const headers = await headersOfFileStoredAs("image/svg+xml");

    expect(headers["content-type"]).toBe("image/svg+xml");
    expect(headers["content-disposition"]).toBeUndefined();
    expect(headers["content-security-policy"]).toBe(SVG_CONTENT_SECURITY_POLICY);
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });

  it("sends a file of any other stored type as a download of unknown content", async () => {
    const headers = await headersOfFileStoredAs("text/html");

    expect(headers["content-type"]).toBe("application/octet-stream");
    expect(headers["content-disposition"]).toBe("attachment");
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });

  it("forbids storing the answer, so it is not reused after access has ended", async () => {
    const headers = await headersOfFileStoredAs("image/webp");

    expect(headers["cache-control"]).toBe("no-store");
  });

  it("answers 500 when the file stream fails before anything was sent", async () => {
    const response = await request(appServing(failingStream({ afterFirstChunk: false })))
      .get("/file")
      .responseType("blob");

    expect(response.status).toBe(500);
    expect(JSON.parse(response.body.toString("utf8"))).toEqual({
      error: "Failed to retrieve file",
    });
  });

  it("closes the connection when the file stream fails after the headers were sent", async () => {
    await expect(
      request(appServing(failingStream({ afterFirstChunk: true }))).get("/file"),
    ).rejects.toThrow();
  }, 5_000);
});

describe("toPublicMediaInfo", () => {
  it("keeps what is needed to show the file and drops where it is stored and who owns it", () => {
    expect(toPublicMediaInfo(media)).toEqual({
      id: media.id,
      title: "manual.pdf",
      mimeType: "application/pdf",
      size: 100,
    });
  });
});
