/**
 * Reads which comments a coding agent says it has fixed. The prompt asks for
 * two lines, `直した: mdr-...` and `残した: mdr-...`. A report without them is
 * read by its words, and whatever is in doubt is not taken for fixed.
 */

/** "left": not fixed, or not checked. "unknown": named, but not said which. */
export type Verdict = "fixed" | "left" | "unknown";

const ID = /mdr-[\w-]*\w/g;
const LABEL = /(直した|残した)[*_`\s]*[:\uff1a]/g;
const STARTS_WITH_LABEL = /^[\s>*_`#・•-]*(直した|残した)[*_`\s]*[:\uff1a]/;
const BULLET = /^\s*(?:[-*・•]|\d+[.)])\s/;
/** The prompt's own field, for when that is pasted instead of a report. */
const PROMPT_FIELD = /^\s*- id: /;

const LEFT = new RegExp(
  [
    "残(?:した|った|り|す|して|る)",
    "未(?:対応|修正|確認|検証|解決|着手|完了)",
    "直(?:せ|ら|って|せて|りき)[^、。]{0,4}(?:ない|ません|なかった|ず)",
    "でき(?:て)?(?:い)?(?:ない|ません|なかった|ず)",
    "(?:確かめ|確認|対応|修正)[^、。]{0,4}(?:ない|ません|なかった|ず)",
    "保留|見送|スキップ|判断が|要(?:確認|判断|相談|検討)",
    "(?:\\bnot|n't)(?: \\w+)? (?:fixed|resolved|verified|checked|done)\\b",
    "\\b(?:unfixed|unresolved|unverified|skipped|pending|blocked)\\b",
    // Also words of CSS and of file names, so only as a heading.
    "^\\W*(?:left|remaining|to-?do)\\W*\\d*\\W*$",
    "❌|\\[ \\]",
  ].join("|"),
  "i",
);
const FIXED =
  /直した|直しました|直った|直りました|(?:修正|対応|解決)(?:済|した|しました)|完了|\b(?:fixed|resolved|done)\b|✅|\[x\]/i;

const verdictOf = (line: string): Verdict =>
  LEFT.test(line) ? "left" : FIXED.test(line) ? "fixed" : "unknown";

const idsIn = (line: string) => line.match(ID) ?? [];

type Note = (ids: string[], verdict: Verdict) => void;

/** Only the lines asked for, and the bullets right under them. */
function readLabels(lines: string[], note: Note) {
  let label: Verdict | null = null;
  for (const line of lines) {
    const start = STARTS_WITH_LABEL.exec(line);
    if (start) label = start[1] === "直した" ? "fixed" : "left";
    else if (line.trim() && !BULLET.test(line)) label = null;
    if (!label) continue;
    const ids = idsIn(line);
    const rest = start ? line.slice(start[0].length) : line;
    note(ids, LEFT.test(rest) ? "left" : label);
    if (start && ids.length) label = null;
  }
}

/** By the words on the line, or else on the last line that is like a heading. */
function readWords(lines: string[], note: Note) {
  let section: Verdict = "unknown";
  for (const line of lines) {
    if (/^\s*>/.test(line)) continue;
    const ids = idsIn(line);
    const own = verdictOf(line);
    if (ids.length) {
      if (/^#/.test(line)) section = "unknown";
      note(ids, own === "unknown" || section === "left" ? section : own);
    } else if (/^\S/.test(line) && !BULLET.test(line)) section = own;
  }
}

/** Every `mdr-...` in the text, in the order named, with what is said of it. */
export function readReport(text: string): Map<string, Verdict> {
  const lines = text
    .replace(LABEL, "\n$&")
    .split("\n")
    .filter((line) => !PROMPT_FIELD.test(line));
  const found = new Map<string, Verdict>();
  for (const id of idsIn(text)) found.set(id, "unknown");
  const note: Note = (ids, verdict) => {
    for (const id of ids)
      if (verdict !== "unknown" && found.get(id) !== "left")
        found.set(id, verdict);
  };
  readLabels(lines, note);
  if ([...found.values()].every((x) => x === "unknown")) readWords(lines, note);
  return found;
}
