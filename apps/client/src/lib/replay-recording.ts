import type { ReplayEventDto } from "@open-dpp/dto";
import type { record as rrwebRecord } from "@rrweb/record";
import { ReplayEventType, ReplayIncrementalSource } from "./replay-event-type.ts";

/** Marks an editor whose input values a Replay shows: the Passport and Template editors only. */
const RELEASED = "[data-replay-release]";
/**
 * Marks text that shows who the Participant is: the user menu, the profile pages, member lists, an
 * email address the app repeats, the AI chat, an uploaded file's name.
 */
const MASKED_TEXT = "[data-replay-mask]";
/**
 * Not recorded at all, replayed as placeholders of the same size: images, as an upload may be a
 * personal photo, and file inputs, whose chosen file's name input masking leaves readable.
 */
const BLOCKED = 'img, picture, video, input[type="file"]';
/** rrweb marks a password input whose type a "show password" button switched to text. */
const SWITCHED_PASSWORD = "data-rr-is-password";

function isPassword(element: HTMLElement): boolean {
  return (
    (element instanceof HTMLInputElement && element.type === "password") ||
    element.hasAttribute(SWITCHED_PASSWORD)
  );
}

/**
 * Every input, textarea and select value is masked, unless a released editor holds it; a password
 * is masked everywhere.
 */
function maskedInput(text: string, element: HTMLElement): string {
  return element.closest(RELEASED) && !isPassword(element) ? text : "*".repeat(text.length);
}

type Plain = Record<string, unknown>;

function isPlain(value: unknown): value is Plain {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** An address without query and fragment: an invitation link carries an email address in them. */
function withoutQuery(address: string): string {
  return address.split(/[?#]/, 1)[0];
}

/**
 * rrweb masks no attribute, so a Replay keeps link addresses without query and fragment, and no
 * downloaded file's name.
 */
function keptAttribute(name: string, value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  if (name === "href") {
    return withoutQuery(value);
  }
  return name === "download" ? "" : value;
}

function keptAttributes(attributes: Plain): Plain {
  return Object.fromEntries(
    Object.entries(attributes).map(([name, value]) => [name, keptAttribute(name, value)]),
  );
}

/** A serialized node of a snapshot, with the attributes of it and its children as kept. */
function keptNode(node: unknown): unknown {
  if (!isPlain(node)) {
    return node;
  }
  return {
    ...node,
    ...(isPlain(node.attributes) && { attributes: keptAttributes(node.attributes) }),
    ...(Array.isArray(node.childNodes) && { childNodes: node.childNodes.map(keptNode) }),
  };
}

/** A DOM change: the nodes it adds and the attributes it changes, as kept. */
function keptMutation(data: Plain): Plain {
  return {
    ...data,
    ...(Array.isArray(data.adds) && {
      adds: data.adds.map((add: unknown) =>
        isPlain(add) ? { ...add, node: keptNode(add.node) } : add,
      ),
    }),
    ...(Array.isArray(data.attributes) && {
      attributes: data.attributes.map((change: unknown) =>
        isPlain(change) && isPlain(change.attributes)
          ? { ...change, attributes: keptAttributes(change.attributes) }
          : change,
      ),
    }),
  };
}

/** The event as a Replay keeps it: addresses without query, no downloaded file's name. */
function keptOf(event: ReplayEventDto): ReplayEventDto {
  const { data } = event;
  if (!isPlain(data)) {
    return event;
  }
  switch (event.type) {
    case ReplayEventType.META:
      return typeof data.href === "string"
        ? { ...event, data: { ...data, href: withoutQuery(data.href) } }
        : event;
    case ReplayEventType.FULL_SNAPSHOT:
      return { ...event, data: { ...data, node: keptNode(data.node) } };
    case ReplayEventType.INCREMENTAL_SNAPSHOT:
      return data.source === ReplayIncrementalSource.MUTATION
        ? { ...event, data: keptMutation(data) }
        : event;
    default:
      return event;
  }
}

/**
 * Records this page for a Replay with rrweb's `record`, which is loaded only once a Challenge
 * Session runs. Answers the function that stops it.
 */
export function recordReplay(
  record: typeof rrwebRecord,
  emit: (event: ReplayEventDto) => void,
): (() => void) | undefined {
  return record({
    emit: (event) => emit(keptOf(event)),
    maskAllInputs: true,
    maskInputFn: maskedInput,
    maskTextSelector: MASKED_TEXT,
    blockSelector: BLOCKED,
  });
}
