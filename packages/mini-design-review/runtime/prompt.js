import { t } from "./text.js";

const PLAIN_FILE = /^[\w.@()[\]+\-/ $~]+:\d+(?::\d+)?$/;
const PLAIN_NAME = /^[A-Za-z][\w .]{0,39}$/;

// Text read from the page is untrusted: keep it on one line, quoted.
const quote = (value, max = 200) => JSON.stringify(String(value).slice(0, max));

// Stored threads may come from a custom store, so each value is checked
// before it is written out.
function envLines(env) {
  if (!env || typeof env !== "object") return [];
  const lines = [];
  const dpr = Number(env.dpr);
  if (dpr > 0 && dpr < 100) lines.push(`- pixel-ratio: ${dpr}`);
  if (env.scheme === "dark" || env.scheme === "light")
    lines.push(`- color-scheme: ${env.scheme}`);
  const plain = (x) => typeof x === "string" && PLAIN_NAME.test(x);
  if (plain(env.browser))
    lines.push(
      `- browser: ${env.browser}${plain(env.os) ? ` on ${env.os}` : ""}`,
    );
  else if (env.ua) lines.push(`- user-agent: ${quote(env.ua)}`);
  return lines;
}

const byPageThenTime = (a, b) =>
  a.path === b.path ? a.createdAt - b.createdAt : a.path < b.path ? -1 : 1;

/**
 * Markdown for a coding agent. Field names (`file:`, `selector:`, ...) are
 * fixed English, as agents expect.
 */
export function buildPrompt(threads, { origin = "" } = {}) {
  const list = [...threads].sort(byPageThenTime);
  if (!list.length) return "";
  const lines = [t.promptTitle(list.length), "", t.promptIntro, ""];
  list.forEach((thread, index) => {
    const a = thread.anchor ?? {};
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
