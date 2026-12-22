/**
 * Keeps what happens in the review UI from the app. Menus and dialogs close,
 * or pull the focus back, when they see a press or the focus outside of them,
 * and many listen on the document in the capture phase. So events are stopped
 * before that, on the window, and the ones the UI needs are handed to it as
 * copies that do not leave its shadow root.
 */

const HIDDEN = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "touchstart",
  "touchend",
  "click",
  "keydown",
  "keyup",
  "keypress",
  "paste",
  "copy",
  "cut",
] as const;
/** Of those, the ones the UI itself listens to. */
const PASSED_ON = new Set(["pointerdown", "pointerup", "click", "keydown"]);
const FOCUS = ["focusin", "focusout", "focus", "blur"] as const;

/** Where a press may move the focus: into a field, or to select text. */
const TAKES_FOCUS = "textarea, input, .body";

const byUser = new WeakSet<Event>();

/** `isTrusted` for the copies: whether the original came from the user. */
export const isByUser = (e: Event) => byUser.has(e);

/** What the UI reads of a key. `keyCode` is what tells an IME's keys. */
const KEY_FIELDS = [
  "key",
  "code",
  "keyCode",
  "altKey",
  "ctrlKey",
  "metaKey",
  "shiftKey",
  "repeat",
  "isComposing",
] as const;

function copyOf(e: Event): Event {
  let copy: Event;
  if (e instanceof KeyboardEvent) {
    // Not a KeyboardEvent: Firefox makes each of those composed, whatever it is
    // told, so the copy would come back here and be copied without end.
    const { bubbles, cancelable } = e;
    copy = new Event(e.type, { bubbles, cancelable });
    for (const key of KEY_FIELDS)
      Object.defineProperty(copy, key, { value: e[key] });
  } else {
    const Kind = e.constructor as new (type: string, init: EventInit) => Event;
    // An event has every field its own constructor reads.
    const init = new Proxy(e, {
      get: (from, key) =>
        key === "composed" ? false : from[key as keyof Event],
    });
    copy = new Kind(e.type, init);
  }
  if (e.isTrusted) byUser.add(copy);
  return copy;
}

export interface Guard {
  /** Puts the focus back where it was in the app before the UI took it. */
  returnFocus(): void;
  stop(): void;
}

export function guardEvents(host: HTMLElement): Guard {
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  let returnTo: HTMLElement | null = null;
  let returning = false;

  let pressed = false;

  // A press belongs to where it began. Let go elsewhere, its release would end
  // nothing there, and its click goes to an element around both ends.
  function isOurs(e: Event): boolean {
    const onHost = e.target === host;
    if (e.type === "pointerdown") {
      pressed = onHost;
      if (!onHost) returnTo = null;
    }
    if (e.type === "pointerup" || e.type === "mouseup") return pressed;
    // A click from the keyboard or from a script has no detail.
    if (e.type === "click" && (e as MouseEvent).detail > 0)
      return onHost || pressed;
    return onHost;
  }

  for (const type of HIDDEN)
    window.addEventListener(
      type,
      (e) => {
        if (!isOurs(e)) return;
        e.stopImmediatePropagation();
        const [at] = e.composedPath();
        const inner =
          e.target === host && at instanceof Element ? at : host.shadowRoot!;
        if (PASSED_ON.has(type) && !inner.dispatchEvent(copyOf(e)))
          e.preventDefault();
        // Otherwise the press takes the focus from the app, to nowhere.
        if (type === "mousedown" && !(inner as Element).closest(TAKES_FOCUS))
          e.preventDefault();
      },
      { ...options, passive: type.startsWith("touch") },
    );

  for (const type of FOCUS)
    window.addEventListener(
      type,
      (e) => {
        const from = (e as FocusEvent).relatedTarget;
        const leavesApp = type === "focusout" || type === "blur";
        if (e.target === host) {
          if (type === "focusin" && from instanceof HTMLElement)
            returnTo = from;
          e.stopImmediatePropagation();
        } else if (returning || (leavesApp && from === host)) {
          e.stopImmediatePropagation();
        } else if (type === "focusin") {
          returnTo = null;
        }
      },
      options,
    );

  return {
    returnFocus() {
      const to = returnTo;
      returnTo = null;
      if (!to?.isConnected) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== host) return;
      returning = true;
      to.focus({ preventScroll: true });
      returning = false;
    },
    stop: () => listening.abort(),
  };
}
