import { SOURCE_ATTR } from "../source-attr.js";
import { attributeOf, parentOf, read, rectOf } from "./dom.js";
import type { ReviewAnchor } from "./types.js";

export interface Target {
  el: Element;
  /** False when only the annotated ancestor was found, not the element itself. */
  exact: boolean;
  /** "moved": found away from the saved position. "unsure": at the saved position, but it may be another element. */
  fit: "same" | "moved" | "unsure";
}

export interface PinPoint {
  x: number;
  y: number;
  detached: boolean;
  clipped: boolean;
}

const cssString = (value: string) => value.replace(/["\\]/g, "\\$&");
const clamp01 = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

const stableId = (id: string) =>
  !/[:«»]/.test(id) && !/^_?r_?[0-9a-z]+_?$/i.test(id);

export function findSource(
  el: Element,
): { loc: string; depth: number; el: Element } | null {
  let depth = 0;
  for (let cur: Element | null = el; cur; cur = parentOf(cur), depth++) {
    const loc = attributeOf(cur, SOURCE_ATTR);
    if (loc) return { loc, depth, el: cur };
  }
  return null;
}

export function selectorOf(el: Element): string {
  const parts: string[] = [];
  for (
    let cur: Element | null = el;
    cur && cur !== document.documentElement;
    cur = parentOf(cur)
  ) {
    if (cur === document.body) {
      parts.unshift("body");
      break;
    }
    const tag = read(cur, "localName");
    const id = read(cur, "id");
    if (id && stableId(id)) {
      parts.unshift(`${tag}#${CSS.escape(id)}`);
      break;
    }
    const parent = parentOf(cur);
    const same = parent
      ? [...read(parent, "children")].filter(
          (n) => read(n, "localName") === tag,
        )
      : [];
    parts.unshift(
      same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(cur) + 1})` : tag,
    );
  }
  return parts.join(" > ");
}

const elementsAt = (loc: string) =>
  document.querySelectorAll(`[${SOURCE_ATTR}="${cssString(loc)}"]`);

const indexAt = (source: { loc: string; el: Element }) =>
  Math.max(0, [...elementsAt(source.loc)].indexOf(source.el));

const fileOf = (loc: string) => loc.replace(/:\d+:\d+$/, "");

const INSIDE_MAX = 3;

/**
 * Where the elements around this one are written. A shared component is drawn
 * inside what uses it, so this leads from its own file to the ones that do.
 */
function insideOf(source: { loc: string; el: Element }): string[] {
  const inside: string[] = [];
  let file = fileOf(source.loc);
  for (
    let outer = parentOf(source.el);
    outer && inside.length < INSIDE_MAX;
    outer = parentOf(outer)
  ) {
    const loc = attributeOf(outer, SOURCE_ATTR);
    if (!loc || fileOf(loc) === file) continue;
    inside.push(loc);
    file = fileOf(loc);
  }
  return inside;
}

function sourceOf(
  el: Element,
): Pick<
  ReviewAnchor,
  "source" | "sourceDepth" | "sourceTag" | "sourceIndex" | "inside"
> {
  const source = findSource(el);
  return {
    source: source?.loc ?? null,
    sourceDepth: source?.depth ?? 0,
    sourceTag: source ? read(source.el, "localName") : null,
    sourceIndex: source ? indexAt(source) : 0,
    inside: source ? insideOf(source) : [],
  };
}

const textOf = (el: Element) =>
  (read(el, "textContent") || "").trim().replace(/\s+/g, " ").slice(0, 120);

const labelOf = (el: Element) =>
  attributeOf(el, "aria-label") ||
  attributeOf(el, "title") ||
  attributeOf(el, "alt");

export function describe(
  el: Element,
  point: { x: number; y: number },
): ReviewAnchor {
  const rect = rectOf(el);
  return {
    ...sourceOf(el),
    selector: selectorOf(el),
    tag: read(el, "localName"),
    id: read(el, "id") || null,
    text: textOf(el),
    role: attributeOf(el, "role"),
    label: labelOf(el),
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

/** Whether the element is the one the comment was written on. Null when nothing was saved that could tell. */
function isSame(anchor: ReviewAnchor, el: Element): boolean | null {
  if (anchor.id && stableId(anchor.id) && read(el, "id") !== anchor.id)
    return false;
  if (anchor.text) return textOf(el) === anchor.text;
  if (anchor.label) return labelOf(el) === anchor.label;
  return anchor.id && stableId(anchor.id) ? true : null;
}

/**
 * Looks for the element elsewhere in its source file. Elements drawn from one
 * line look alike, so a match counts only when all matches come from one line.
 */
function findMoved(anchor: ReviewAnchor): Element | null {
  if (!anchor.source) return null;
  const file = fileOf(anchor.source);
  const found: { el: Element; loc: string; index: number }[] = [];
  for (const el of document.querySelectorAll(CSS.escape(anchor.tag))) {
    const source = findSource(el);
    if (
      source &&
      source.depth === (anchor.sourceDepth ?? 0) &&
      fileOf(source.loc) === file &&
      isSame(anchor, el)
    )
      found.push({ el, loc: source.loc, index: indexAt(source) });
  }
  const here = found.filter((x) => x.loc === anchor.source);
  const matches = here.length ? here : found;
  if (matches.some((x) => x.loc !== matches[0].loc)) return null;
  const match =
    matches.length === 1
      ? matches[0]
      : matches.find((x) => x.index === (anchor.sourceIndex ?? 0));
  return match?.el ?? null;
}

/**
 * Finds the element a comment was written on. The source may have changed
 * since, and then both the saved position and the saved selector can lead to
 * another element, so what they lead to is checked against the saved text.
 */
export function resolve(anchor: ReviewAnchor): Target | null {
  const atSource = anchor.source ? elementsAt(anchor.source) : [];
  let bySelector: Element | null = null;
  try {
    const el = anchor.selector ? document.querySelector(anchor.selector) : null;
    if (el && read(el, "localName") === anchor.tag) bySelector = el;
  } catch {}

  const annotated = !!anchor.source && !anchor.sourceDepth;
  const saved = annotated
    ? (atSource[anchor.sourceIndex ?? 0] ?? null)
    : bySelector;
  const same = saved ? isSame(anchor, saved) : false;
  if (
    saved &&
    read(saved, "localName") === anchor.tag &&
    (same !== false || anchor.tag === "body")
  )
    return { el: saved, exact: true, fit: "same" };
  const moved =
    findMoved(anchor) ??
    (bySelector && isSame(anchor, bySelector) ? bySelector : null);
  if (moved) return { el: moved, exact: true, fit: "moved" };
  // Only the tag was changed. Looked at after findMoved(), as an element that
  // was given a wrapper leaves the wrapper at its old position.
  if (saved && same) return { el: saved, exact: true, fit: "same" };

  const el = saved ?? (annotated ? (atSource[0] ?? bySelector) : null);
  if (el) return { el, exact: true, fit: "unsure" };
  const owner = atSource[anchor.sourceIndex ?? 0] ?? atSource[0];
  return owner ? { el: owner, exact: false, fit: "unsure" } : null;
}

/** The anchor with the element's position in the source as it is now. The saved one is left as it was. */
export function refresh(
  anchor: ReviewAnchor,
  target: Target | null,
): ReviewAnchor {
  if (!target || target.fit === "unsure") return anchor;
  return {
    ...anchor,
    ...sourceOf(target.el),
    selector: selectorOf(target.el),
  };
}

function isClipped(el: Element, x: number, y: number): boolean {
  for (
    let node = parentOf(el);
    node && node !== document.body && node !== document.documentElement;
    node = parentOf(node)
  ) {
    const style = getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible")
      continue;
    const rect = rectOf(node);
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
    const rect = rectOf(target.el);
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
