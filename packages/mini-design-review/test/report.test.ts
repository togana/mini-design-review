import { describe, expect, test } from "vitest";
import { buildPrompt } from "../src/runtime/prompt.js";
import { readReport } from "../src/runtime/report.js";
import type { ReviewThread } from "../src/runtime/types.js";

const read = (text: string) => Object.fromEntries(readReport(text));

describe("readReport()", () => {
  test("reads the two lines the prompt asks for", () => {
    expect(
      read(
        "終わりました。\n\n直した: mdr-a1, mdr-b2\n残した: mdr-c3 (色の案が 2 つある)",
      ),
    ).toEqual({ "mdr-a1": "fixed", "mdr-b2": "fixed", "mdr-c3": "left" });
  });

  test.each([
    [
      "bold and full-width colon",
      "**直した**：`mdr-a`、`mdr-b`\n**残した**：mdr-c",
    ],
    [
      "bold with the colon inside",
      "- **直した:** mdr-a mdr-b\n- **残した:** mdr-c",
    ],
    [
      "bullets below",
      "直した:\n\n- mdr-a 余白\n- mdr-b 色\n\n残した:\n- mdr-c 判断待ち",
    ],
    ["on one line", "直した: mdr-a, mdr-b。残した: mdr-c"],
    // What mini-stack's design-review skill asks for.
    [
      "two lists",
      "## 直した項目\n- mdr-a: 余白を広げた\n- mdr-b: 色を変えた\n\n## 残った項目\n- mdr-c: 直した後に崩れるため",
    ],
    [
      "headings that lost their marks",
      "直したもの\n- mdr-a 余白\n- mdr-b 色\n残ったもの\n- mdr-c 案が 2 つある",
    ],
    [
      "a table",
      "| id | 状態 |\n| --- | --- |\n| mdr-a | 直した |\n| mdr-b | 修正済み |\n| mdr-c | 未確認 |",
    ],
    ["English", "Fixed:\n- mdr-a\n- mdr-b\n\nNot fixed:\n- mdr-c"],
    ["check boxes", "- [x] mdr-a\n- [x] mdr-b\n- [ ] mdr-c"],
  ])("reads other ways to write it: %s", (_, text) => {
    expect(read(text)).toEqual({
      "mdr-a": "fixed",
      "mdr-b": "fixed",
      "mdr-c": "left",
    });
  });

  test.each([
    "直した: mdr-a\n残した: mdr-a",
    "直した項目\n- mdr-a 直したが、画面では確かめていない",
    "直した: mdr-a (画面では未確認)",
    "- mdr-a は直せませんでした",
    "- mdr-a は修正できていません",
    "- mdr-a isn't fixed yet",
    "Left:\n- mdr-a",
    "Remaining (1)\n- mdr-a",
    "直した: mdr-a (要確認)",
    "- mdr-a は修正済み (要相談)",
    "mdr-a は直した、mdr-b は残した",
  ])("does not take a doubtful one for fixed: %s", (text) => {
    expect(read(text)["mdr-a"]).toBe("left");
  });

  test.each([
    "直した: mdr-a (padding-left を 16px に)",
    "直したもの\n- mdr-a: left: 0 を消した",
    "Fixed:\n- mdr-a: todo.tsx の :not() を直した",
    "- mdr-a: fixed, it doesn't overflow any more",
    "- mdr-a: moved the icon to the left, done",
  ])("is not misled by CSS and file names: %s", (text) => {
    expect(read(text)).toEqual({ "mdr-a": "fixed" });
  });

  test("does not carry a line with ids of its own to the bullets below", () => {
    expect(read("直した: mdr-a\n- mdr-b は触っていません")).toEqual({
      "mdr-a": "fixed",
      "mdr-b": "unknown",
    });
  });

  test("says nothing of an id that is only named", () => {
    expect(read("mdr-a を見ました")).toEqual({ "mdr-a": "unknown" });
    expect(read("直したもの\n- mdr-a\n\n## 次に見るもの\n- mdr-b")).toEqual({
      "mdr-a": "fixed",
      "mdr-b": "unknown",
    });
    expect(read("id はありません")).toEqual({});
  });

  test("takes nothing for fixed when the prompt itself is pasted", () => {
    const thread = (id: string, text: string) =>
      ({
        id,
        path: "/",
        createdAt: 1,
        resolvedAt: null,
        anchor: { source: "a.tsx:1:1", tag: "p", text: "修正済み" },
        comments: [{ id: "c", text, createdAt: 1 }],
      }) as unknown as ReviewThread;
    const prompt = buildPrompt([
      thread("a", "前に直したはずの余白"),
      thread("b", "直した: ここも\n完了の色"),
      thread("c", "直した: ここも"),
    ]);
    expect(read(prompt)).toEqual({
      "mdr-a": "unknown",
      "mdr-b": "unknown",
      "mdr-c": "unknown",
    });
  });
});
