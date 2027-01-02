import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour-spotlight.css";

const TARGET_TIMEOUT_MS = 10_000;
const TARGET_POLL_MS = 50;

export type SpotlightStation = {
  title: string;
  text: string;
  /** The control to highlight, looked up again when it is replaced. Without one the card is centered. */
  target?: () => Element | null;
  /** Where the card goes if there is room, by default below the control. */
  side?: "top";
  /** Whether the user can operate the highlighted control. Nothing else on the page can be used. */
  isTargetUsable?: boolean;
  onTargetClick?: () => void;
  /** The button of the card, for a station that does not end with a click on the control. */
  next?: { label: string; onClick: () => void };
};

export type SpotlightCallbacks = {
  closeLabel: string;
  /** The user clicks the X of the card. */
  onClose: () => void;
  /** The control of a station does not show up. */
  onMissing: () => void;
};

export type Spotlight = {
  show: (station: SpotlightStation) => void;
  clear: () => void;
};

// Driver.js sets its texts as HTML, and the name of a template is anybody's input
function escapeHtml(text: string): string {
  const element = document.createElement("div");
  element.textContent = text;
  return element.innerHTML;
}

function isVisible(element: Element): boolean {
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0;
}

/** Resolves with null when the signal aborts or the target does not show up in time. */
function waitForTarget(target: () => Element | null, signal: AbortSignal): Promise<Element | null> {
  const find = () => {
    const element = target();
    return element && isVisible(element) ? element : null;
  };
  return new Promise((resolve) => {
    const deadline = Date.now() + TARGET_TIMEOUT_MS;
    const check = () => {
      const element = signal.aborted ? null : find();
      if (element || signal.aborted || Date.now() >= deadline) {
        resolve(element);
      } else {
        setTimeout(check, TARGET_POLL_MS);
      }
    };
    check();
  });
}

/** Dims the page around one control at a time and explains it in a card next to it. */
export function makeSpotlight({ closeLabel, onClose, onMissing }: SpotlightCallbacks): Spotlight {
  const overlay = driver({
    animate: false,
    // Escape is up to the tour: in a dialog it closes the dialog
    allowKeyboardControl: false,
    overlayClickBehavior: "none",
    overlayColor: "var(--ink)",
    overlayOpacity: 0.6,
    stagePadding: 6,
    stageRadius: 6,
    popoverClass: "tour-card",
    closeBtnLabel: closeLabel,
    onPopoverRender: ({ closeButton }) => {
      closeButton.title = closeLabel;
    },
  });
  let current = new AbortController();

  // Driver.js follows scrolling and a control that changes its size, but not one that is moved,
  // such as a button in a dialog that opens or below an image that loads
  function follow(target: () => Element | null, signal: AbortSignal) {
    let last = "";
    const check = () => {
      if (signal.aborted) return;
      const element = target();
      // A control that is gone would pull the card into the corner of the page
      const rect = element && isVisible(element) && JSON.stringify(element.getBoundingClientRect());
      if (rect && rect !== last) {
        last = rect;
        overlay.refresh();
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }

  function highlight(station: SpotlightStation, signal: AbortSignal) {
    const { target, next, isTargetUsable = false } = station;
    const unlessOver = (callback: () => void) => () => {
      if (!signal.aborted) callback();
    };
    overlay.highlight({
      ...(target && { element: target as () => Element }),
      disableActiveInteraction: !isTargetUsable,
      focus: isTargetUsable ? "element" : "popover",
      // The options of a select are not inside of it
      ...(isTargetUsable && { allowedElements: ".p-select-overlay" }),
      popover: {
        title: escapeHtml(station.title),
        description: escapeHtml(station.text),
        ...(station.side && { side: station.side }),
        showButtons: next ? ["next", "close"] : ["close"],
        ...(next && {
          nextBtnText: escapeHtml(next.label),
          doneBtnText: escapeHtml(next.label),
          onNextClick: unlessOver(next.onClick),
        }),
        // Also while the next station waits for its control, when this card is still shown
        onCloseClick: onClose,
      },
    });
  }

  async function show(station: SpotlightStation) {
    current.abort();
    const { signal } = (current = new AbortController());
    const { target, onTargetClick } = station;
    if (!target) {
      highlight(station, signal);
      return;
    }
    const element = await waitForTarget(target, signal);
    if (signal.aborted) return;
    if (!element) {
      onMissing();
      return;
    }
    highlight(station, signal);
    follow(target, signal);
    if (onTargetClick) {
      const onClick = (event: Event) => {
        if (event.target instanceof Node && target()?.contains(event.target)) onTargetClick();
      };
      document.addEventListener("click", onClick, { capture: true, signal });
    }
  }

  return {
    show: (station) => void show(station),
    clear: () => {
      current.abort();
      overlay.destroy();
    },
  };
}
