/**
 * The rrweb event types a Replay's recorder and the Replay view look at: rrweb's `EventType` from
 * `@rrweb/types`, which the client does not depend on directly.
 */
export const ReplayEventType = {
  FULL_SNAPSHOT: 2,
  INCREMENTAL_SNAPSHOT: 3,
  /** The page's address and size, once at the start of a recording. */
  META: 4,
} as const;

/** rrweb's `IncrementalSource` of an incremental snapshot event. */
export const ReplayIncrementalSource = {
  MUTATION: 0,
  MOUSE_MOVE: 1,
  MOUSE_INTERACTION: 2,
  SCROLL: 3,
  INPUT: 5,
  TOUCH_MOVE: 6,
} as const;
