import { z } from "zod";

/** A random id the browser chooses for a tab or a segment. */
export const ReplayIdDtoSchema = z
  .string()
  .regex(/^[\w-]{1,64}$/, "1 to 64 letters, digits, - or _");

/** A time on the Participant's browser clock, in milliseconds since 1970, as rrweb stamps events. */
const BrowserTimeDtoSchema = z.number().int().min(0).max(8_640_000_000_000_000);

/**
 * One rrweb event. The backend checks only its type and time and stores the rest unread: it is
 * untrusted input from the Participant's browser.
 */
export const ReplayEventDtoSchema = z.looseObject({
  type: z.number().int(),
  timestamp: BrowserTimeDtoSchema,
});
export type ReplayEventDto = z.infer<typeof ReplayEventDtoSchema>;

/**
 * A numbered batch of one segment, uploaded by the recorder of one tab. A segment is one page load
 * of that tab; a repeat of a stored batch is answered as stored.
 */
export const ReplayBatchUploadDtoSchema = z.strictObject({
  /** Kept in `sessionStorage`: the same across reloads of a tab, different between tabs. */
  tabId: ReplayIdDtoSchema,
  segmentId: ReplayIdDtoSchema,
  /** Counts from 0 within the segment. */
  number: z.number().int().min(0).max(1_000_000),
  /** When the browser sent it, on its own clock. */
  sentAt: BrowserTimeDtoSchema,
  events: z.array(ReplayEventDtoSchema).min(1),
});
export type ReplayBatchUploadDto = z.infer<typeof ReplayBatchUploadDtoSchema>;

/** One recording run of a Replay: one page load in one tab. Segments of two tabs may overlap. */
export const ReplaySegmentDtoSchema = z.object({
  id: z.string(),
  tabId: z.string(),
  /** Browser time of its first and last event. */
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  /**
   * How far the server's clock ran ahead of the browser's, in milliseconds. Subtract it from a
   * server time, such as a Task outcome's, to place that time on the segment's timeline.
   */
  clockDifferenceMs: z.number().int(),
  bytes: z.number().int().min(0),
  batchCount: z.number().int().min(1),
});
export type ReplaySegmentDto = z.infer<typeof ReplaySegmentDtoSchema>;

/**
 * The batch that would have taken the Replay past its 100 MB cap, which was not stored. Its
 * segment may have no stored batch at all, for example when it was a reload's full snapshot.
 */
export const ReplayCutOffDtoSchema = z.object({
  /** Server time: place it on a timeline with a segment's clock difference. */
  at: z.iso.datetime(),
  tabId: z.string(),
  segmentId: z.string(),
});
export type ReplayCutOffDto = z.infer<typeof ReplayCutOffDtoSchema>;

/** A Replay as the Replay view loads it, without the events of its segments. */
export const ReplayDtoSchema = z.object({
  /** In the order they started. Empty without recording. */
  segments: z.array(ReplaySegmentDtoSchema),
  /** Null unless the Replay was cut off. */
  cutOff: ReplayCutOffDtoSchema.nullable(),
});
export type ReplayDto = z.infer<typeof ReplayDtoSchema>;
