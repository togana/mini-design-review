/**
 * Decides where in the document the UI's element goes. While a modal dialog is
 * open, the browser lets nothing outside of it be used, and a press outside of
 * a `popover=auto` closes it. Being drawn on top changes neither, so the UI
 * moves into the one opened last, and out again when that closes.
 */

const is = (el: Element, selector: string) => {
  try {
    return el.matches(selector);
  } catch {
    return false; // A browser that does not know the selector.
  }
};

const isOpenPopover = (el: Element) => is(el, ":popover-open");

const shutsOut = (el: Element) =>
  el.isConnected &&
  (is(el, "dialog:modal") ||
    (isOpenPopover(el) && (el as HTMLElement).popover !== "manual"));

export interface Place {
  /** Puts the UI where it can be used now. Cheap when nothing has changed. */
  settle(): void;
  /** Call when an element may have opened or closed. */
  opened(el: Element): void;
}

export function keepInPlace(host: HTMLElement): Place {
  let open: Element[] = [];

  function drawOnTop() {
    if (!host.showPopover) return;
    host.popover = "manual";
    // What was shown last is on top.
    if (isOpenPopover(host)) host.hidePopover();
    host.showPopover();
  }

  function settle() {
    open = open.filter(shutsOut);
    const parent = open.at(-1) ?? document.documentElement;
    if (host.parentNode === parent) return;
    const focused = host.shadowRoot?.activeElement;
    parent.append(host);
    if (open.length) drawOnTop();
    else host.removeAttribute("popover");
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }

  function opened(el: Element) {
    if (el === host) return;
    if (shutsOut(el) && !open.includes(el)) open.push(el);
    settle();
    // `popover=manual` can be used from outside, but would cover the UI.
    if (isOpenPopover(el) && !shutsOut(el)) drawOnTop();
  }

  document
    .querySelectorAll("dialog[open], [popover]")
    .forEach((el) => opened(el));
  settle();
  return { settle, opened };
}
