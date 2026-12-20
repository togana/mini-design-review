// How a comment stays attached to an element: the source position the build
// put on it, a structural selector as a fallback, and where inside the
// element's box the pin was dropped.
import type { ReviewAnchor } from "./types.js";

export const SOURCE_ATTR = "data-mdr-src";

/** The element an anchor points at now; `exact: false` means its annotated ancestor. */
export interface Target {
  el: Element;
  exact: boolean;
}

/** Where a pin goes, in viewport coordinates. */
export interface PinPoint {
  x: number;
  y: number;
  detached: boolean;
  clipped: boolean;
}

const cssString = (value: string) => value.replace(/["\\]/g, "\\$&");
const clamp01 = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

// React's useId() values (":r1:", "_r_1_", "«r1»") change between renders.
const stableId = (id: string) =>
  !/[:«»]/.test(id) && !/^_?r_?[0-9a-z]+_?$/i.test(id);

/** Nearest source position: on the element itself, else on an ancestor. */
export function findSource(
  el: Element,
): { loc: string; depth: number; el: Element } | null {
  let depth = 0;
  for (
    let cur: Element | null = el;
    cur && cur.nodeType === 1;
    cur = cur.parentElement, depth++
  ) {
    const loc = cur.getAttribute(SOURCE_ATTR);
    if (loc) return { loc, depth, el: cur };
  }
  return null;
}

export function selectorOf(el: Element): string {
  const parts: string[] = [];
  for (
    let cur: Element | null = el;
    cur && cur.nodeType === 1 && cur !== document.documentElement;
    cur = cur.parentElement
  ) {
    if (cur === document.body) {
      parts.unshift("body");
      break;
    }
    const tag = cur.localName;
    if (cur.id && stableId(cur.id)) {
      parts.unshift(`${tag}#${CSS.escape(cur.id)}`);
      break;
    }
    const same = cur.parentElement
      ? [...cur.parentElement.children].filter((n) => n.localName === tag)
      : [];
    parts.unshift(
      same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(cur) + 1})` : tag,
    );
  }
  return parts.join(" > ");
}

/** Everything stored about the clicked element and the clicked point. */
export function describe(
  el: Element,
  point: { x: number; y: number },
): ReviewAnchor {
  const rect = el.getBoundingClientRect();
  const source = findSource(el);
  let sourceIndex = 0;
  if (source) {
    const same = document.querySelectorAll(
      `[${SOURCE_ATTR}="${cssString(source.loc)}"]`,
    );
    sourceIndex = Math.max(0, [...same].indexOf(source.el));
  }
  return {
    source: source?.loc ?? null,
    sourceDepth: source?.depth ?? 0,
    sourceTag: source?.el.localName ?? null,
    sourceIndex,
    selector: selectorOf(el),
    tag: el.localName,
    id: el.id || null,
    text: (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120),
    role: el.getAttribute("role"),
    label:
      el.getAttribute("aria-label") ||
      el.getAttribute("title") ||
      el.getAttribute("alt"),
    offset: {
      x: clamp01((point.x - rect.left) / rect.width),
      y: clamp01((point.y - rect.top) / rect.height),
    },
    page: {
      x: Math.round(point.x + window.scrollX),
      y: Math.round(point.y + window.scrollY),
    },
    size: { w: Math.round(rect.width), h: Math.round(rect.height) },
  };
}

/**
 * The element a stored anchor points at now. `exact: false` means only the
 * annotated ancestor could be found, not the element itself.
 */
export function resolve(anchor: ReviewAnchor): Target | null {
  const bySource = () => {
    if (!anchor.source) return null;
    const all = document.querySelectorAll(
      `[${SOURCE_ATTR}="${cssString(anchor.source)}"]`,
    );
    return all[anchor.sourceIndex ?? 0] ?? all[0] ?? null;
  };
  const bySelector = () => {
    try {
      const el = anchor.selector
        ? document.querySelector(anchor.selector)
        : null;
      return el && el.localName === anchor.tag ? el : null;
    } catch {
      return null;
    }
  };
  // The source position survives DOM reshuffles; the selector survives the
  // line numbers moving after an edit. Prefer whichever names the element
  // itself.
  if (anchor.source && !anchor.sourceDepth) {
    const el = bySource() ?? bySelector();
    return el ? { el, exact: true } : null;
  }
  const el = bySelector();
  if (el) return { el, exact: true };
  const owner = bySource();
  return owner ? { el: owner, exact: false } : null;
}

/** Viewport position of the pin for an anchor. */
// True when the point lies outside a scrolling or clipping ancestor, i.e. the
// spot the pin marks is scrolled out of view inside a panel.
function isClipped(el: Element, x: number, y: number): boolean {
  for (
    let node: Element | null = el.parentElement;
    node && node !== document.body && node !== document.documentElement;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible")
      continue;
    const rect = node.getBoundingClientRect();
    if (style.overflowX !== "visible" && (x < rect.left || x > rect.right))
      return true;
    if (style.overflowY !== "visible" && (y < rect.top || y > rect.bottom))
      return true;
  }
  return false;
}

export function pointFor(
  anchor: ReviewAnchor,
  target: Target | null,
): PinPoint {
  if (target) {
    const rect = target.el.getBoundingClientRect();
    if (rect.width || rect.height) {
      const x =
        rect.left + (target.exact ? (anchor.offset?.x ?? 0) * rect.width : 8);
      const y =
        rect.top + (target.exact ? (anchor.offset?.y ?? 0) * rect.height : 8);
      return { x, y, detached: false, clipped: isClipped(target.el, x, y) };
    }
  }
  return {
    x: (anchor.page?.x ?? 0) - window.scrollX,
    y: (anchor.page?.y ?? 0) - window.scrollY,
    detached: true,
    clipped: false,
  };
}
