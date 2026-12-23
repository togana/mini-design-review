import { t } from "./text.js";
import type { ReviewAnchor, ReviewEnv, ReviewThread } from "./types.js";

// Any of these can hold what somebody else wrote: a page may show their markup,
// and a store may be shared. What is not plain is quoted, so that it stays on
// its line and does not read as a part of the prompt.
const PLAIN_FILE = /^[\w.@()[\]+\-/$~]{1,200}\.\w{1,9}:\d+(?::\d+)?$/;
const PLAIN_TAG = /^[A-Za-z][A-Za-z0-9-]{0,39}$/;
const PLAIN_URL = /^[\w\-.~:/?#[\]@!$&'()*+,;=%]{1,2000}$/;
const PLAIN_NAME = /^[A-Za-z][\w .]{0,39}$/;
const PLAIN_ID = /^[\w-]+$/;

const quote = (value: unknown, max = 200) =>
  JSON.stringify(String(value).slice(0, max));

const unlessPlain = (plain: RegExp, max: number) => (value: unknown) =>
  plain.test(String(value)) ? String(value) : quote(value, max);

const position = unlessPlain(PLAIN_FILE, 300);
const tagName = unlessPlain(PLAIN_TAG, 60);
const address = unlessPlain(PLAIN_URL, 2000);

const sizeLine = (
  name: string,
  size: { w: unknown; h: unknown } | null | undefined,
): string[] =>
  Number.isFinite(size?.w) && Number.isFinite(size?.h)
    ? [`- ${name}: ${size!.w}x${size!.h}`]
    : [];

function envLines(
  env: { [K in keyof ReviewEnv]?: unknown } | null | undefined,
): string[] {
  if (!env || typeof env !== "object") return [];
  const lines: string[] = [];
  const dpr = Number(env.dpr);
  if (dpr > 0 && dpr < 100) lines.push(`- pixel-ratio: ${dpr}`);
  if (env.scheme === "dark" || env.scheme === "light")
    lines.push(`- color-scheme: ${env.scheme}`);
  const plain = (x: unknown): x is string =>
    typeof x === "string" && PLAIN_NAME.test(x);
  if (plain(env.browser))
    lines.push(
      `- browser: ${env.browser}${plain(env.os) ? ` on ${env.os}` : ""}`,
    );
  else if (env.ua) lines.push(`- user-agent: ${quote(env.ua)}`);
  return lines;
}

export const itemId = (thread: Pick<ReviewThread, "id">) =>
  `mdr-${String(thread.id)}`;

const byPageThenTime = (a: ReviewThread, b: ReviewThread) =>
  a.path === b.path ? a.createdAt - b.createdAt : a.path < b.path ? -1 : 1;

/**
 * Markdown for a coding agent. Field names (`file:`, `selector:`, ...) are
 * fixed English, as agents expect.
 */
export function buildPrompt(
  threads: ReviewThread[],
  {
    origin = "",
    unsure,
    movedFrom,
  }: {
    origin?: string;
    /** Ids of the threads whose element may no longer be the one at `file`. */
    unsure?: ReadonlySet<string>;
    /** The saved `file` of the threads whose element was found elsewhere, by thread id. */
    movedFrom?: ReadonlyMap<string, string>;
  } = {},
): string {
  const list = [...threads].sort(byPageThenTime);
  if (!list.length) return "";
  const lines = [t.promptTitle(list.length), "", t.promptIntro, ""];
  list.forEach((thread, index) => {
    const a: Partial<ReviewAnchor> = thread.anchor ?? {};
    lines.push(
      `## ${index + 1}. <${tagName(a.tag ?? "element")}> on ${address(thread.path)}`,
      "",
    );
    for (const c of thread.comments) {
      for (const line of String(c.text).split("\n")) lines.push(`> ${line}`);
      lines.push(">");
    }
    lines.pop();
    lines.push("");
    const id = itemId(thread);
    lines.push(`- id: ${PLAIN_ID.test(id) ? id : quote(id)}`);
    if (a.source) {
      lines.push(`- file: ${position(a.source)}`);
      const depth = Number(a.sourceDepth);
      if (depth > 0) {
        lines.push(
          `- note: the clicked element has no source position; file is its nearest annotated ancestor (<${tagName(a.sourceTag ?? "element")}>, ${depth} level${depth === 1 ? "" : "s"} up)`,
        );
      }
      if (Array.isArray(a.inside) && a.inside.length)
        lines.push(
          `- inside: ${a.inside.map((loc) => position(loc)).join(", ")}`,
        );
    } else {
      lines.push(
        "- note: no source position was found for this element; locate it with the selector and text",
      );
    }
    if (unsure?.has(thread.id))
      lines.push(
        "- note: the page has changed since this comment was written; file, inside and selector may point at another element, so check them against the text",
      );
    const from = movedFrom?.get(thread.id);
    if (from)
      lines.push(
        `- note: file was ${position(from)} when this comment was written; the element was found again by its text, so check that it is the right one`,
      );
    lines.push(
      `- url: ${address(origin + thread.path + (thread.search ?? ""))}`,
    );
    if (a.selector) lines.push(`- selector: ${quote(a.selector, 400)}`);
    if (a.text) lines.push(`- text: ${quote(a.text)}`);
    if (a.label) lines.push(`- label: ${quote(a.label)}`);
    if (a.role) lines.push(`- role: ${quote(a.role, 60)}`);
    lines.push(...sizeLine("size", a.size));
    lines.push(...sizeLine("viewport", thread.viewport));
    lines.push(...envLines(thread.env));
    lines.push("");
  });
  return lines.join("\n");
}
