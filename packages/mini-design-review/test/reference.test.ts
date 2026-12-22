// The examples' reference page shows a sample of the copied prompt, written
// out by hand. This keeps it in step with what buildPrompt() really writes.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { buildPrompt } from "../src/runtime/prompt.js";
import { t } from "../src/runtime/text.js";
import type { ReviewThread } from "../src/runtime/types.js";

const page = readFileSync(
  new URL("../../../examples/shared/src/reference.tsx", import.meta.url),
  "utf8",
);

describe("the sample prompt on the reference page", () => {
  test("is what buildPrompt() writes, minus the note for the agent", () => {
    const [, template] = /const sample = \([^)]*\) => `([^`]*)`;/.exec(page)!;
    const url = "http://localhost:5173/demo/";
    const selector = "body > main > article:nth-of-type(1) > h3";
    const shown = template
      .replace("${new URL(url).pathname}", () => new URL(url).pathname)
      .replace("${url}", () => url)
      .replace("${JSON.stringify(selector)}", () => JSON.stringify(selector));
    expect(shown).not.toContain("${");

    const thread: ReviewThread = {
      id: "mjq2k0x7a1b2c3",
      path: "/demo/",
      createdAt: 1,
      resolvedAt: null,
      viewport: { w: 1024, h: 768 },
      env: {
        browser: "Chrome 143",
        os: "macOS",
        ua: "",
        dpr: 2,
        scheme: "light",
      },
      anchor: {
        source: "examples/shared/src/card.tsx:4:7",
        sourceDepth: 0,
        sourceTag: "h3",
        sourceIndex: 0,
        inside: ["examples/shared/src/guide.tsx:62:9"],
        selector,
        tag: "h3",
        id: null,
        text: "コンポーネントの中",
        role: null,
        label: null,
        offset: { x: 0, y: 0 },
        page: { x: 0, y: 0 },
        size: { w: 197, h: 24 },
      },
      comments: [
        { id: "c1", text: "見出しをもう少し大きくしたい", createdAt: 1 },
      ],
    };
    const real = buildPrompt([thread], { origin: "http://localhost:5173" });
    expect(shown).toBe(real.replace(`${t.promptIntro}\n\n`, "").trimEnd());
  });
});
