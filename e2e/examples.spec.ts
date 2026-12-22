import { readFileSync } from "node:fs";
import {
  expect,
  type Locator,
  type Page,
  test as base,
} from "@playwright/test";

const test = base.extend<{ errors: string[] }>({
  // Collected for every test: a page that throws fails, whatever it checks.
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
  // The UI lives in a closed shadow root, which locators cannot see into.
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      const attachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init) {
        return attachShadow.call(this, { ...init, mode: "open" });
      };
    });
    await use(page);
  },
});

const toolbar = (page: Page) =>
  page.locator("mini-design-review").getByRole("toolbar");

/** Where card.tsx writes its `<h3>`, as the prompt should report it. */
function headingPosition(): string {
  const file = "examples/shared/src/card.tsx";
  const lines = readFileSync(
    new URL(`../${file}`, import.meta.url),
    "utf8",
  ).split("\n");
  const line = lines.findIndex((text) => text.includes("<h3>"));
  return `${file}:${line + 1}:${lines[line].indexOf("<h3>") + 1}`;
}

test("shows one toolbar, also after moving between pages", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "mini-design-review の使い方" }),
  ).toBeVisible();
  await expect(toolbar(page)).toHaveCount(1);

  await page.getByRole("link", { name: "早見表" }).click();
  await expect(page).toHaveURL("/reference");
  await expect(
    page.getByRole("heading", { name: "早見表", exact: true }),
  ).toBeVisible();
  await expect(toolbar(page)).toHaveCount(1);

  await page.getByRole("link", { name: "使い方" }).click();
  await expect(page).toHaveURL("/");
  await expect(toolbar(page)).toHaveCount(1);
});

test("pins a comment to the clicked element and copies its source position", async ({
  page,
}) => {
  await page.goto("/");
  // The second of three cards drawn from the same line of source.
  const title = "同じ部品が並ぶとき";
  const heading = page.getByRole("heading", { name: title });
  await heading.scrollIntoViewIfNeeded();
  await toolbar(page).getByRole("button", { name: "コメントを追加" }).click();

  // In comment mode a layer over the page takes the click, so aim the mouse.
  const box = (await heading.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page
    .getByRole("textbox", { name: "コメントを追加…" })
    .fill("見出しを大きくしたい");
  await page.keyboard.press("ControlOrMeta+Enter");

  const pin = page.getByRole("button", { name: "#1 見出しを大きくしたい" });
  await expect(pin).toBeVisible();
  const at = (await pin.boundingBox())!;
  expect(at.x + at.width).toBeGreaterThan(box.x);
  expect(at.x).toBeLessThan(box.x + box.width);

  await toolbar(page)
    .getByRole("button", { name: /^プロンプトをコピー/ })
    .click();
  await expect(
    page.getByText("1 件のコメントをプロンプトとしてコピーしました"),
  ).toBeVisible();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("> 見出しを大きくしたい");
  expect(prompt).toContain(`- file: ${headingPosition()}\n`);
  expect(prompt).toContain(`- text: "${title}"`);
});

async function comment(page: Page, target: Locator, text: string) {
  await target.scrollIntoViewIfNeeded();
  await toolbar(page).getByRole("button", { name: "コメントを追加" }).click();
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole("textbox", { name: "コメントを追加…" }).fill(text);
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: `#1 ${text}` })).toBeVisible();
}

/** Rewrites the saved comment, as if the source had changed since it was written. */
const editSavedAnchor = (page: Page, patch: Record<string, unknown>) =>
  page.evaluate((patch) => {
    for (const key of Object.keys(localStorage)) {
      const saved = localStorage.getItem(key)!;
      if (!saved.includes('"anchor"')) continue;
      const threads = JSON.parse(saved);
      Object.assign(threads[0].anchor, patch);
      localStorage.setItem(key, JSON.stringify(threads));
    }
  }, patch);

async function copyPrompt(page: Page): Promise<string> {
  await toolbar(page)
    .getByRole("button", { name: /^プロンプトをコピー/ })
    .click();
  await expect(
    page.getByText("1 件のコメントをプロンプトとしてコピーしました"),
  ).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

/** The pin's tip is its bottom left corner. */
async function expectPinOn(pin: Locator, target: Locator) {
  await expect(async () => {
    const at = (await pin.boundingBox())!;
    const box = (await target.boundingBox())!;
    expect(at.x).toBeGreaterThanOrEqual(box.x - 2);
    expect(at.x).toBeLessThanOrEqual(box.x + box.width + 2);
    expect(at.y + at.height).toBeGreaterThanOrEqual(box.y - 2);
    expect(at.y + at.height).toBeLessThanOrEqual(box.y + box.height + 2);
  }).toPass({ timeout: 3000 });
}

const sourceOf = async (target: Locator) =>
  (await target.getAttribute("data-mdr-src"))!;

test("follows the element when its source position now belongs to another", async ({
  page,
}) => {
  await page.goto("/");
  const other = page.getByRole("heading", { name: "コメントモードに入る" });
  const target = page.getByRole("heading", { name: "要素を選ぶ" });
  await comment(page, target, "ついていく");
  await editSavedAnchor(page, { source: await sourceOf(other) });
  await page.reload();

  const pin = page.getByRole("button", { name: "#1 ついていく" });
  await expectPinOn(pin, target);
  const prompt = await copyPrompt(page);
  expect(prompt).toContain(`- file: ${await sourceOf(target)}\n`);
  await pin.click();
  await expect(page.getByText("ピンを付け直しました")).toBeVisible();
});

test("stays put and says so when the element cannot be told", async ({
  page,
}) => {
  await page.goto("/");
  const target = page.getByRole("heading", { name: "要素を選ぶ" });
  await comment(page, target, "決められない");
  await expect(
    page.getByRole("button", { name: "#1 決められない" }),
  ).toHaveText("1");
  await editSavedAnchor(page, { text: "もう無い文字" });
  await page.reload();

  const pin = page.getByRole("button", {
    name: "#1 決められない (別の要素かもしれません)",
  });
  await expectPinOn(pin, target);
  expect(await copyPrompt(page)).toContain(
    "- note: the page has changed since this comment was written",
  );
  await pin.click();
  await expect(page.getByText("「もう無い文字」")).toBeVisible();
});

/** Elements of our own at the end of the page, to change the way hot reload would. */
async function setFixture(page: Page, html: string): Promise<Locator> {
  await page.evaluate((html) => {
    let box = document.querySelector<HTMLElement>("#fixture");
    if (!box) {
      box = document.createElement("div");
      box.id = "fixture";
      box.style.cssText = "display:grid;gap:40px;padding:80px";
      document.body.append(box);
    }
    box.innerHTML = html;
  }, html);
  return page.locator("#fixture");
}

test("keeps its place among elements drawn from one line when that line moves", async ({
  page,
}) => {
  await page.goto("/");
  const row = (line: number, text = "編集") =>
    `<button data-mdr-src="rows.tsx:${line}:5">${text}</button>`;
  const box = await setFixture(page, row(9).repeat(3));
  const rows = box.locator("button");
  await comment(page, rows.nth(1), "2 つ目");
  const pin = page.getByRole("button", { name: "#1 2 つ目" });
  await pin.click();
  const chip = page.getByRole("dialog", { name: "#1" }).getByTitle("rows.tsx");
  await expect(chip).toHaveAttribute("title", "rows.tsx:9:5");

  await setFixture(page, row(9, "追加") + row(10).repeat(3));
  await expectPinOn(pin, rows.nth(2));
  await expect(chip).toHaveAttribute("title", "rows.tsx:10:5");
  expect(await copyPrompt(page)).toContain("- file: rows.tsx:10:5\n");
});

test("tells both positions when the match may be another element with the same text", async ({
  page,
}) => {
  await page.goto("/");
  const tab = (line: number) =>
    `<button data-mdr-src="tabs.tsx:${line}:5">保存</button>`;
  const box = await setFixture(page, tab(5));
  await comment(page, box.locator("button"), "色を変える");
  await setFixture(page, tab(20));

  const prompt = await copyPrompt(page);
  expect(prompt).toContain("- file: tabs.tsx:20:5\n");
  expect(prompt).toMatch(/- note: .*tabs\.tsx:5:5/);
});

test("stays on the element when it gets a wrapper, and when its tag changes", async ({
  page,
}) => {
  await page.goto("/");
  const box = await setFixture(
    page,
    '<h2 data-mdr-src="wrap.tsx:5:5">包まれる</h2>',
  );
  await comment(page, box.locator("h2"), "余白");
  const pin = page.getByRole("button", { name: "#1 余白", exact: true });

  await setFixture(
    page,
    '<div data-mdr-src="wrap.tsx:5:5"><h2 data-mdr-src="wrap.tsx:6:7">包まれる</h2></div>',
  );
  expect(await copyPrompt(page)).toContain("- file: wrap.tsx:6:7\n");

  await setFixture(page, '<h3 data-mdr-src="wrap.tsx:5:5">包まれる</h3>');
  await expectPinOn(pin, box.locator("h3"));
  expect(await copyPrompt(page)).toContain("- file: wrap.tsx:5:5\n");
});

test("does not doubt a comment in the list after moving to its page", async ({
  page,
}) => {
  await page.goto("/reference");
  await comment(
    page,
    page.getByRole("heading", { name: "早見表", exact: true }),
    "見出し",
  );
  await page.goto("/");
  await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
  await page.getByRole("link", { name: "早見表" }).click();
  await expect(
    page.getByRole("button", { name: "#1 見出し", exact: true }),
  ).toBeVisible();
  const list = page.getByRole("dialog", { name: "コメント一覧" });
  await expect(list.getByText("見出し")).toBeVisible();
  await expect(list.getByText("別の要素かもしれません")).toHaveCount(0);
  await expect(list.getByText("要素が見つかりません")).toHaveCount(0);
});
