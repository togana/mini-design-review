import { readFileSync } from "node:fs";
import { expect, test as base, type Page } from "@playwright/test";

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
