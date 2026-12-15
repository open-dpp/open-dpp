import type express from "express";
import type { Readable } from "node:stream";
import type { Media } from "../domain/media";
import { MEDIA_UPLOAD_MIME_TYPES, MediaMimeType, type PublicMediaInfoDto } from "@open-dpp/dto";

/**
 * An SVG opened directly is a document that can run script. Its content is sanitized on upload;
 * this policy keeps it inert even if something slipped through: no script, no network, sandboxed.
 * Not used for PDFs, because `sandbox` stops Chrome's built-in PDF viewer.
 */
export const SVG_CONTENT_SECURITY_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";

/**
 * Cache policy of every media answer, the `/info` JSON included. Each route decides per request
 * who may read (Organization membership, the publish state behind a Permalink, the logo
 * assignment), so a stored copy would keep answering after that access has ended.
 */
export const MEDIA_CACHE_CONTROL = "no-store";

/** A type older uploads were stored with and that no upload produces any more. */
const LEGACY_MEDIA_MIME_TYPE = "image/heic";

/**
 * The types a stored file is served as. Any other stored type is sent as a download of unknown
 * content, so a crafted file can never be rendered as HTML or script.
 */
const SERVED_MEDIA_MIME_TYPES: ReadonlySet<string> = new Set([
  ...MEDIA_UPLOAD_MIME_TYPES,
  LEGACY_MEDIA_MIME_TYPE,
]);

function setMediaHeaders(res: express.Response, media: Media): void {
  const isServedType = SERVED_MEDIA_MIME_TYPES.has(media.mimeType);
  res.setHeader("Content-Type", isServedType ? media.mimeType : "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  if (!isServedType) {
    res.setHeader("Content-Disposition", "attachment");
  }
  if (media.mimeType === MediaMimeType.SVG) {
    res.setHeader("Content-Security-Policy", SVG_CONTENT_SECURITY_POLICY);
  }
  if (media.updatedAt) {
    res.setHeader("Last-Modified", media.updatedAt.toUTCString());
  }
  res.setHeader("Cache-Control", MEDIA_CACHE_CONTROL);
}

/**
 * What a caller who may read a media file learns about it. The stored record also holds where
 * the file lies and who owns it (bucket, object name, Organization, uploader); none of that
 * leaves through the `/info` routes.
 */
export function toPublicMediaInfo(media: Media): PublicMediaInfoDto {
  return {
    id: media.id,
    title: media.title,
    mimeType: media.mimeType,
    size: media.size,
  };
}

/** Streams a stored media file with the headers every media download gets. */
export function sendMediaFile(
  res: express.Response,
  file: { readonly media: Media; readonly stream: Readable },
): void {
  setMediaHeaders(res, file.media);
  file.stream.pipe(res);
  file.stream.on("error", () => {
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to retrieve file" });
    } else {
      // Part of the file is already out: end the connection so the client sees a failed download.
      res.destroy();
    }
  });
}
