import MagicString from "magic-string";
// The parser Vite 8 ships with, so the plugin adds no parser of its own.
import { parseSync } from "vite";

// One attribute per element: `<path>:<line>:<column>`, 1-based, pointing at
// the `<` of the opening tag. The runtime reads the same name.
export const SOURCE_ATTR = "data-mdr-src";

// Elements that have no box of their own, or that React hoists or dedupes.
const SKIPPED = new Set([
  "html",
  "head",
  "meta",
  "title",
  "link",
  "base",
  "script",
  "style",
  "noscript",
  "template",
]);

/**
 * Adds the source attribute to every intrinsic (lowercase) JSX element.
 * Pure: no file system, and Vite only for its parser. Returns null when nothing
 * changed.
 */
export function annotateJsx(source, filename, { sourcePath = filename } = {}) {
  if (!source.includes("<")) return null;
  const lang = /\.tsx$/.test(filename) ? "tsx" : "jsx";
  let parsed;
  try {
    parsed = parseSync(filename, source, { lang, sourceType: "module" });
  } catch {
    return null;
  }
  if (parsed.errors.some((e) => e.severity === "Error")) return null;

  const lineStarts = lineStartsOf(source);
  const file = escapeAttr(sourcePath);
  const s = new MagicString(source);
  let changed = false;

  walk(parsed.program, (element) => {
    const opening = element.openingElement;
    const name = opening.name;
    // Components, `<Foo.Bar>`, `<svg:rect>` and `<this>` are not host elements.
    if (
      name.type !== "JSXIdentifier" ||
      name.name === "this" ||
      !/^[a-z][A-Za-z0-9-]*$/.test(name.name)
    )
      return;
    if (SKIPPED.has(name.name)) return;
    if (
      opening.attributes.some(
        (a) => a.type === "JSXAttribute" && a.name?.name === SOURCE_ATTR,
      )
    )
      return;
    const { line, column } = lineColumn(lineStarts, opening.start);
    // Right after the tag name, so a later `{...props}` can still override it.
    s.appendLeft(name.end, ` ${SOURCE_ATTR}="${file}:${line}:${column}"`);
    changed = true;
  });

  if (!changed) return null;
  return {
    code: s.toString(),
    map: s.generateMap({ source: filename, includeContent: true, hires: true }),
  };
}

function walk(node, visit) {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (!node || typeof node !== "object") return;
  if (node.type === "JSXElement") visit(node);
  for (const key in node) {
    const value = node[key];
    if (value && typeof value === "object") walk(value, visit);
  }
}

function lineStartsOf(source) {
  const starts = [0];
  for (let i = source.indexOf("\n"); i !== -1; i = source.indexOf("\n", i + 1))
    starts.push(i + 1);
  return starts;
}

function lineColumn(starts, index) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: index - starts[lo] + 1 };
}

function escapeAttr(value) {
  return value.replace(/[&"<>{}\x00-\x1f]/g, (c) => `&#${c.charCodeAt(0)};`);
}
