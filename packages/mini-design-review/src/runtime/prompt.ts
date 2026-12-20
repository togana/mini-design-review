import { t } from "./text.js";
import type { ReviewAnchor, ReviewEnv, ReviewThread } from "./types.js";

const PLAIN_FILE = /^[\w.@()[\]+\-/ $~]+:\d+(?::\d+)?$/;
const PLAIN_NAME = /^[A-Za-z][\w .]{0,39}$/;
const PLAIN_ID = /^[\w-]+$/;

// Text read from the page is untrusted: keep it on one line, quoted.
const quote = (value: unknown, max = 200) =>
  JSON.stringify(String(value).slice(0, max));

// Stored threads may come from a custom store, so each value is checked
// before it is written out.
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

/** How an item is named in the prompt, and in the thread UI to match it. */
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
  { origin = "" }: { origin?: string } = {},
): string {
  const list = [...threads].sort(byPageThenTime);
  if (!list.length) return "";
  const lines = [t.promptTitle(list.length), "", t.promptIntro, ""];
  list.forEach((thread, index) => {
    // Stored threads may come from a custom store, so any field may be missing.
    const a: Partial<ReviewAnchor> = thread.anchor ?? {};
    lines.push(
      `## ${index + 1}. <${a.tag ?? "element"}> on ${thread.path}`,
      "",
    );
    for (const c of thread.comments) {
      const [first, ...rest] = String(c.text).split("\n");
      for (const line of [first, ...rest]) lines.push(`> ${line}`);
      lines.push(">");
    }
    lines.pop();
    lines.push("");
    // A stable handle for the item, so the agent can refer to it in its
    // records and reports.
    const id = itemId(thread);
    lines.push(`- id: ${PLAIN_ID.test(id) ? id : quote(id)}`);
    if (a.source) {
      lines.push(
        `- file: ${PLAIN_FILE.test(a.source) ? a.source : quote(a.source)}`,
      );
      if (a.sourceDepth) {
        lines.push(
          `- note: the clicked element has no source position; file is its nearest annotated ancestor (<${a.sourceTag ?? "?"}>, ${a.sourceDepth} level${a.sourceDepth === 1 ? "" : "s"} up)`,
        );
      }
    } else {
      lines.push(
        "- note: no source position was found for this element; locate it with the selector and text",
      );
    }
    lines.push(`- url: ${origin}${thread.path}${thread.search ?? ""}`);
    if (a.selector) lines.push(`- selector: ${quote(a.selector, 400)}`);
    if (a.text) lines.push(`- text: ${quote(a.text)}`);
    if (a.label) lines.push(`- label: ${quote(a.label)}`);
    if (a.role) lines.push(`- role: ${quote(a.role, 60)}`);
    if (a.size) lines.push(`- size: ${a.size.w}x${a.size.h}`);
    if (thread.viewport)
      lines.push(`- viewport: ${thread.viewport.w}x${thread.viewport.h}`);
    lines.push(...envLines(thread.env));
    lines.push("");
  });
  return lines.join("\n");
}
