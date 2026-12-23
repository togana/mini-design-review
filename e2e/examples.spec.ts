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
});

// By keyboard in a tab of its own: only Chromium lets a test read and write the
// clipboard by script, and a field in the page would take the focus there.
async function inBlankField<T>(
  page: Page,
  use: (field: Locator) => Promise<T>,
): Promise<T> {
  const tab = await page.context().newPage();
  await tab.setContent("<textarea></textarea>");
  const field = tab.locator("textarea");
  await field.focus();
  const result = await use(field);
  await tab.close();
  await page.bringToFront();
  return result;
}

const readClipboard = (page: Page) =>
  inBlankField(page, async (field) => {
    await field.press("ControlOrMeta+V");
    await expect(field).not.toHaveValue("");
    return field.inputValue();
  });

const writeClipboard = (page: Page, text: string) =>
  inBlankField(page, async (field) => {
    await field.fill(text);
    await field.press("ControlOrMeta+A");
    await field.press("ControlOrMeta+C");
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
  const prompt = await readClipboard(page);
  expect(prompt).toContain("> 見出しを大きくしたい");
  expect(prompt).toContain(`- file: ${headingPosition()}\n`);
  // The card is a shared part, so this is where it is used.
  const cards = page.locator(".cards");
  expect(prompt).toContain(`\n- inside: ${await sourceOf(cards)}`);
  expect(prompt).toContain(`- text: "${title}"`);
});

async function comment(page: Page, target: Locator, text: string, n = 1) {
  await target.scrollIntoViewIfNeeded();
  await toolbar(page).getByRole("button", { name: "コメントを追加" }).click();
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole("textbox", { name: "コメントを追加…" }).fill(text);
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: `#${n} ${text}` }),
  ).toBeVisible();
}

const editSavedThread = (
  page: Page,
  { anchor, ...patch }: { anchor?: Record<string, unknown>; path?: string },
) =>
  page.evaluate(
    ([anchor, patch]) => {
      for (const key of Object.keys(localStorage)) {
        const saved = localStorage.getItem(key)!;
        if (!saved.includes('"anchor"')) continue;
        const threads = JSON.parse(saved);
        Object.assign(threads[0], patch);
        Object.assign(threads[0].anchor, anchor);
        localStorage.setItem(key, JSON.stringify(threads));
      }
    },
    [anchor, patch],
  );

/** Rewrites the saved comment, as if the source had changed since it was written. */
const editSavedAnchor = (page: Page, anchor: Record<string, unknown>) =>
  editSavedThread(page, { anchor });

async function copyPrompt(page: Page): Promise<string> {
  await toolbar(page)
    .getByRole("button", { name: /^プロンプトをコピー/ })
    .click();
  await expect(
    page.getByText("1 件のコメントをプロンプトとしてコピーしました"),
  ).toBeVisible();
  return readClipboard(page);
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

test("tells the files around an element, nearest first", async ({ page }) => {
  await page.goto("/");
  const at = (file: string, inner: string) =>
    `<div data-mdr-src="${file}">${inner}</div>`;
  // A page passes the button to a card as its child, so its own file comes back.
  const box = await setFixture(
    page,
    at(
      "d.tsx:1:1",
      at(
        "page.tsx:9:3",
        at(
          "page.tsx:8:3",
          at(
            "card.tsx:2:5",
            at(
              "card.tsx:3:7",
              '<button data-mdr-src="button.tsx:5:5"><i>保存</i></button>',
            ),
          ),
        ),
      ),
    ),
  );
  await comment(page, box.locator("i"), "色を変える");
  expect(await copyPrompt(page)).toMatch(
    /- inside: card\.tsx:3:7, page\.tsx:8:3, d\.tsx:1:1\n/,
  );
});

// A form answers to the names of its fields before its own properties, so
// `form.id` can be an <input>, and `form.parentElement` one inside of it.
for (const name of [
  "parentElement",
  "children",
  "id",
  "localName",
  "textContent",
]) {
  test(`comments on a form that has a field named ${name}`, async ({
    page,
  }) => {
    await page.goto("/");
    const box = await setFixture(
      page,
      `<div data-mdr-src="page.tsx:1:1">
        <form id="order" data-mdr-src="form.tsx:2:3" style="height: 90px">
          <b>注文</b><input type="hidden" name="${name}">
        </form>
      </div>`,
    );
    await comment(page, box.locator("form"), "広げる");
    await comment(page, box.locator("b"), "太くする", 2);
    await expectPinOn(
      page.getByRole("button", { name: "#1 広げる" }),
      box.locator("form"),
    );

    await toolbar(page)
      .getByRole("button", { name: /^プロンプトをコピー/ })
      .click();
    const prompt = await readClipboard(page);
    expect(prompt).toContain("## 1. <form> on /\n");
    expect(prompt).toContain('- selector: "form#order"\n- text: "注文"\n');
    expect(prompt).toContain('- selector: "form#order > b"\n');
    expect(
      prompt.match(/- file: form\.tsx:2:3\n(- note: .+\n)?- inside: page\./g),
    ).toHaveLength(2);
  });
}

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

const commentBox = (page: Page) =>
  page.getByRole("textbox", { name: "コメントを追加…" });

/** Comments on something that is open, the way a person would: C, click, type. */
async function commentWithKeys(page: Page, target: Locator, text: string) {
  await page.keyboard.press("c");
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(commentBox(page)).toBeFocused();
  await page.keyboard.type(text);
  await expect(commentBox(page)).toHaveValue(text);
  await page.keyboard.press("ControlOrMeta+Enter");
  const pin = page.getByRole("button", { name: `#1 ${text}`, exact: true });
  await expectPinOn(pin, target);
}

// The ways UI libraries notice that something outside was used.
for (const [how, types, capture] of [
  ["pointerdown", ["pointerdown"], false],
  ["captured presses and clicks", ["pointerdown", "mousedown", "click"], true],
  ["releases", ["pointerup", "mouseup"], true],
  ["focus moving out", ["focusin"], true],
] as const) {
  test(`comments inside a menu that closes on ${how}`, async ({ page }) => {
    await page.goto("/");
    const box = await setFixture(page, "<ul id=menu><li>項目</li></ul>");
    await box.scrollIntoViewIfNeeded();
    await page.evaluate(
      ([types, capture]) => {
        const menu = document.querySelector<HTMLElement>("#menu")!;
        menu.tabIndex = -1;
        menu.focus();
        const close = (e: Event) => {
          if (!menu.contains(e.target as Node)) menu.hidden = true;
        };
        for (const type of types)
          document.addEventListener(type, close, capture);
        menu.addEventListener("focusout", (e) => {
          if (!menu.contains(e.relatedTarget as Node)) menu.hidden = true;
        });
      },
      [types, capture] as const,
    );
    const item = box.getByText("項目");

    await commentWithKeys(page, item, "余白");
    await expect(item).toBeVisible();
    // The app gets its focus back, so its own keys go on working.
    await expect(page.locator("#menu")).toBeFocused();

    await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
    await expect(
      page.getByRole("dialog", { name: "コメント一覧" }),
    ).toBeVisible();
    await expect(item).toBeVisible();
    // Everywhere else is still outside.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.getByRole("heading", { level: 1 }).click();
    await expect(item).toBeHidden();
  });
}

test("types into a comment on a dialog that keeps the focus inside", async ({
  page,
}) => {
  await page.goto("/");
  const box = await setFixture(
    page,
    "<section id=trap><p>本文</p><button>閉じる</button></section>",
  );
  await box.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const trap = document.querySelector("#trap")!;
    const button = trap.querySelector("button")!;
    button.focus();
    document.addEventListener("focusin", (e) => {
      if (!trap.contains(e.target as Node)) button.focus();
    });
    document.addEventListener("focusout", (e) => {
      if (e.relatedTarget && !trap.contains(e.relatedTarget as Node))
        button.focus();
    });
  });
  await commentWithKeys(page, box.getByText("本文"), "文を短く");
  await expect(box.getByRole("button")).toBeFocused();
});

test("comments inside modal dialogs, on the one opened last", async ({
  page,
}) => {
  await page.goto("/");
  // The second to open comes first in the page. `transform` and `overflow`
  // would move and cut off what is drawn inside.
  const style = "transform:translate(9px);overflow:hidden";
  const box = await setFixture(
    page,
    `<dialog id=confirm style="${style}"><p>消しますか</p></dialog>
     <dialog id=form style="${style};height:70vh"><p>名前を変える</p></dialog>`,
  );
  const show = (id: string) =>
    page.evaluate(
      (id) => document.querySelector<HTMLDialogElement>(id)!.showModal(),
      id,
    );
  await show("#form");
  await show("#confirm");
  await commentWithKeys(page, box.getByText("消しますか"), "言い回し");

  // Esc is for the review first, and for the dialog once that is put away.
  const confirm = page.locator("#confirm");
  await page.getByRole("button", { name: "#1 言い回し" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "#1" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(toolbar(page).getByRole("button").first()).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();

  // The first dialog is still open, and then none is.
  for (const close of ["#form", null]) {
    await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
    const list = page.getByRole("dialog", { name: "コメント一覧" });
    await expect(list).toBeVisible();
    await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
    await expect(list).toBeHidden();
    if (close)
      await page.evaluate(
        (id) => document.querySelector<HTMLDialogElement>(id)!.close(),
        close,
      );
  }
});

test("keeps the toolbar when the app removes an open dialog", async ({
  page,
}) => {
  await page.goto("/");
  await setFixture(page, "<dialog><p>本文</p></dialog>");
  await page.evaluate(() =>
    document.querySelector<HTMLDialogElement>("#fixture dialog")!.showModal(),
  );
  await setFixture(page, "");
  await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
  await expect(
    page.getByRole("dialog", { name: "コメント一覧" }),
  ).toBeVisible();
});

for (const kind of ["auto", "manual"]) {
  test(`comments inside an open popover=${kind}`, async ({ page }) => {
    await page.goto("/");
    const box = await setFixture(
      page,
      `<div id=pop popover=${kind} style="padding:40px"><p>項目</p></div>`,
    );
    await page.evaluate(() =>
      document.querySelector<HTMLElement>("#pop")!.showPopover(),
    );
    const item = box.getByText("項目");
    await commentWithKeys(page, item, "余白");
    await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
    await expect(item).toBeVisible();
  });
}

test("drags the toolbar to a corner", async ({ page }) => {
  await page.goto("/");
  const at = (await toolbar(page).boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + 2);
  await page.mouse.down();
  await page.mouse.move(60, 60, { steps: 4 });
  await page.mouse.up();
  await page.mouse.move(600, 300);
  await expect(async () => {
    const now = (await toolbar(page).boundingBox())!;
    expect(now.x).toBeLessThan(20);
    expect(now.y).toBeLessThan(20);
    expect(now.y).toBeGreaterThan(10);
  }).toPass({ timeout: 3000 });
});

test("lets the app see the end of a drag that is let go over the toolbar", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    for (const type of ["pointerup", "mouseup"])
      document.addEventListener(type, () => {
        document.body.dataset[type] = "seen";
      });
  });
  const at = (await toolbar(page).boundingBox())!;
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2, at.y + 5, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator("body")).toHaveAttribute("data-pointerup", "seen");
  await expect(page.locator("body")).toHaveAttribute("data-mouseup", "seen");
});

test("does not close a dialog when a selection in the comment ends on its backdrop", async ({
  page,
}) => {
  await page.goto("/");
  const box = await setFixture(page, "<dialog><p>本文</p></dialog>");
  await page.evaluate(() => {
    const dialog =
      document.querySelector<HTMLDialogElement>("#fixture dialog")!;
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
    dialog.showModal();
  });
  await commentWithKeys(page, box.getByText("本文"), "余白");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "#1 余白" }).click();
  const reply = page.getByRole("textbox", { name: "返信…" });
  await reply.fill("選ぶ文字");
  const field = (await reply.boundingBox())!;
  await page.mouse.move(field.x + 60, field.y + 15);
  await page.mouse.down();
  await page.mouse.move(20, 20, { steps: 3 });
  await page.mouse.up();
  await expect(box.getByText("本文")).toBeVisible();
  await expect(reply).toHaveValue("選ぶ文字");
});

// How a menu is put away: taken out of the page, hidden, or by the browser.
for (const how of ["removed", "hidden", "class", "dialog", "popover"]) {
  test(`puts the pin away with what it is on, and back again (${how})`, async ({
    page,
  }) => {
    await page.goto("/");
    const box = await setFixture(
      page,
      "<div><button id=open>開く</button><div id=slot></div></div>",
    );
    await box.scrollIntoViewIfNeeded();
    await page.evaluate((how) => {
      const slot = document.querySelector("#slot")!;
      const tag = how === "dialog" ? "dialog" : "div";
      const menu = document.createElement(tag);
      menu.innerHTML = "<span>項目</span>";
      // Right under the pointer that opens it, as a select's list is.
      if (tag === "div" && how !== "popover")
        menu.style.cssText = "position:absolute;margin:0";
      const css = document.createElement("style");
      css.textContent = ".away{display:none}";
      document.head.append(css);
      const set: Record<string, (open: boolean) => void> = {
        removed: (open) => (open ? slot.append(menu) : menu.remove()),
        hidden: (open) => (menu.hidden = !open),
        class: (open) => menu.classList.toggle("away", !open),
        dialog: (open) => {
          const dialog = menu as HTMLDialogElement;
          if (open) dialog.showModal();
          else dialog.close();
        },
        popover: (open) => menu.togglePopover(open),
      };
      if (how === "popover") menu.popover = "manual";
      if (how !== "removed") slot.append(menu);
      if (how !== "dialog" && how !== "popover") set[how](false);
      document
        .querySelector("#open")!
        .addEventListener("click", () => set[how](true));
      document.addEventListener("keydown", (e) => {
        if (e.key === "x") set[how](false);
      });
    }, how);
    const open = box.getByRole("button", { name: "開く" });
    const item = box.getByText("項目");
    await open.click();
    await commentWithKeys(page, item, "余白");
    await page.keyboard.press("Escape");

    const pin = page.getByRole("button", { name: "#1 余白", exact: true });
    await page.keyboard.press("x");
    await expect(item).toBeHidden();
    await expect(pin).toBeHidden();
    await expect(
      toolbar(page).getByRole("button", { name: "コメント一覧" }),
    ).toHaveText("1");

    await open.click();
    await expect(item).toBeVisible();
    await expectPinOn(pin, item);
  });
}

const reportPanel = (page: Page) =>
  page.getByRole("dialog", { name: "報告から解決済みにする" });

/** Ids as the copied prompt gives them, by comment. */
async function idsByComment(page: Page): Promise<Record<string, string>> {
  await toolbar(page)
    .getByRole("button", { name: /^プロンプトをコピー/ })
    .click();
  await expect(page.getByText("プロンプトとしてコピーしました")).toBeVisible();
  const prompt = await readClipboard(page);
  return Object.fromEntries(
    [...prompt.matchAll(/^> (.+)\n\n- id: (mdr-\S+)$/gm)].map((x) => [
      x[1],
      x[2],
    ]),
  );
}

/** Pastes the way a person does, so that the app could hear of it too. */
async function pasteReport(page: Page, text: string) {
  await writeClipboard(page, text);
  await page.getByRole("button", { name: "報告を貼る" }).click();
  const field = page.getByRole("textbox", { name: /^エージェントの報告/ });
  await expect(field).toBeFocused();
  await page.keyboard.press("ControlOrMeta+V");
  await expect(field).toHaveValue(text);
}

/** Saves copies of the page's one comment, as `texts`, the last on another page. */
async function saveComments(page: Page, texts: string[]) {
  await page.evaluate((texts) => {
    const key = Object.keys(localStorage).find((key) =>
      localStorage.getItem(key)!.includes('"anchor"'),
    )!;
    const [thread] = JSON.parse(localStorage.getItem(key)!);
    const threads = texts.map((text, i) => ({
      ...thread,
      id: `t${i}`,
      createdAt: thread.createdAt + i,
      path: i === texts.length - 1 ? "/reference" : thread.path,
      comments: [{ ...thread.comments[0], id: `c${i}`, text }],
    }));
    localStorage.setItem(key, JSON.stringify(threads));
  }, texts);
  await page.reload();
  await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
}

test("resolves what a pasted report says is fixed, and only that", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() =>
    document.addEventListener(
      "paste",
      () => (document.body.dataset.paste = "seen"),
      true,
    ),
  );
  await comment(page, page.getByRole("heading", { level: 1 }), "見出し");
  await saveComments(page, ["余白", "色", "言い回し", "別のページ"]);
  // The list shows this page, but a report is about all of them.
  await page.getByRole("button", { name: "すべて", exact: true }).click();
  const id = await idsByComment(page);
  await page.getByRole("button", { name: "このページ" }).click();
  await pasteReport(
    page,
    `終わりました。\n\n直した: ${id["余白"]}, ${id["別のページ"]}, mdr-gone\n残した: ${id["色"]} (案が 2 つある)\n\n${id["言い回し"]} も見ました。`,
  );
  await expect(page.locator("body")).not.toHaveAttribute("data-paste");

  const panel = reportPanel(page);
  const row = (text: string) => panel.getByRole("checkbox", { name: text });
  await expect(panel.getByRole("checkbox")).toHaveCount(4);
  await expect(row("余白")).toBeChecked();
  await expect(row("別のページ")).toBeChecked();
  await expect(row("色")).not.toBeChecked();
  await expect(row("言い回し")).not.toBeChecked();
  await expect(panel.getByText("1 件はこのブラウザにありません")).toBeVisible();

  // By mouse and by keyboard.
  await row("言い回し").click();
  await expect(row("言い回し")).toBeChecked();
  await row("余白").focus();
  await page.keyboard.press("Space");
  await expect(row("余白")).not.toBeChecked();
  await expect(row("余白")).toBeFocused();

  await panel.getByRole("button", { name: "2 件を解決済みにする" }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole("button", { name: "すべて", exact: true }).click();
  const list = page.getByRole("dialog", { name: "コメント一覧" });
  await expect(list.getByRole("button", { name: "未解決 2" })).toBeVisible();
  await list.getByRole("button", { name: "解決済み 2" }).click();
  await expect(list.getByText("言い回し")).toBeVisible();
  await expect(list.getByText("別のページ", { exact: true })).toBeVisible();
});

test("keeps the pasted report while the page and the comments change", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await comment(page, page.getByRole("heading", { level: 1 }), "見出し");
  await saveComments(page, ["余白", "色", "別のページ"]);
  const text = "直した: mdr-t0\n残した: mdr-t1";
  await pasteReport(page, text);
  const panel = reportPanel(page);
  await panel.getByRole("checkbox", { name: "色" }).click();
  const field = panel.getByRole("textbox");
  await field.focus();

  await setFixture(page, '<p data-mdr-src="new.tsx:1:1">直した所</p>');
  // Another tab resolves the first one.
  const other = await context.newPage();
  await other.goto("/");
  // The copies' pins are on top of each other, so by keyboard.
  await toolbar(other).waitFor();
  await other.keyboard.press("j");
  await other.getByRole("button", { name: "解決済みにする" }).click();
  await expect(panel.getByRole("checkbox")).toHaveCount(1);
  await expect(panel.getByRole("checkbox", { name: "色" })).toBeChecked();
  await expect(panel.getByText("1 件はもう解決済みです")).toBeVisible();
  await expect(field).toHaveValue(text);
  await expect(field).toBeFocused();

  // Esc goes back to the list, and then closes that.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  const list = page.getByRole("dialog", { name: "コメント一覧" });
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
});

test("takes a report over an open dialog", async ({ page }) => {
  await page.goto("/");
  const box = await setFixture(page, "<dialog><p>本文</p></dialog>");
  await page.evaluate(() =>
    document.querySelector<HTMLDialogElement>("#fixture dialog")!.showModal(),
  );
  await commentWithKeys(page, box.getByText("本文"), "余白");
  const id = await idsByComment(page);
  await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
  await pasteReport(page, `直した: ${id["余白"]}`);
  await reportPanel(page)
    .getByRole("button", { name: "1 件を解決済みにする" })
    .click();
  await expect(page.getByText("1 件を解決済みにしました")).toBeVisible();
  await expect(box.getByText("本文")).toBeVisible();
});

/** A page that shows another tab for `?tab=b`, also after it is loaded again. */
async function openTabs(page: Page, search: string) {
  await page.addInitScript(() =>
    addEventListener("load", () => {
      const timer = setInterval(() => {
        if (!document.querySelector("mini-design-review")) return;
        clearInterval(timer);
        const tab = new URLSearchParams(location.search).get("tab");
        const box = document.createElement("div");
        box.style.cssText = "display:grid;gap:40px;padding:80px";
        box.innerHTML =
          '<p data-mdr-src="tabs.tsx:1:1">共通の文</p>' +
          (tab === "b" ? '<em data-mdr-src="tabs.tsx:2:1">b の文</em>' : "");
        document.body.append(box);
      }, 50);
    }),
  );
  await page.goto(`/${search}`);
}

test("goes to the query a comment was written on when it is not on this one", async ({
  page,
}) => {
  await openTabs(page, "?tab=b");
  await comment(page, page.getByText("共通の文"), "共通");
  await comment(page, page.getByText("b の文"), "b だけ", 2);

  await page.goto("/?tab=a");
  await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
  const list = page.getByRole("dialog", { name: "コメント一覧" });
  const item = (text: string) => list.getByRole("button", { name: text });
  await expect(item("b だけ")).toContainText("?tab=b");
  await expect(list.getByText("要素が見つかりません")).toHaveCount(0);

  // What this page has too is opened where it is.
  await expect(item("共通")).not.toContainText("?tab=b");
  await item("共通").click();
  await expect(page.getByRole("dialog", { name: "#1" })).toBeVisible();
  await expect(page).toHaveURL(/\?tab=a$/);

  await item("b だけ").click();
  await expect(page).toHaveURL(/\?tab=b$/);
  await expect(page.getByRole("dialog", { name: "#2" })).toBeVisible();
  await expectPinOn(
    page.getByRole("button", { name: "#2 b だけ", exact: true }),
    page.getByText("b の文"),
  );
});

// A store the app passes in may be shared, so the path is not the reader's own.
for (const path of [
  "//elsewhere.invalid/page",
  "javascript:document.title='ran'//elsewhere.invalid/page",
]) {
  test(`stays on this site when a comment was saved with the path ${path}`, async ({
    page,
  }) => {
    await page.route("**/elsewhere.invalid/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "" }),
    );
    await page.goto("/");
    const { host } = new URL(page.url());
    await comment(page, page.getByRole("heading", { level: 1 }), "見出し");
    await editSavedThread(page, { path });
    await page.reload();

    await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
    await page.getByRole("button", { name: "すべて", exact: true }).click();
    await page
      .getByRole("dialog", { name: "コメント一覧" })
      .getByRole("button", { name: "見出し" })
      .click();
    await expect(page).toHaveURL(
      (url) => url.host === host && url.pathname.includes("elsewhere.invalid"),
    );
  });
}

test("moves only once when the page drops the query", async ({ page }) => {
  await openTabs(page, "?tab=b");
  await comment(page, page.getByText("b の文"), "b だけ");
  let loads = 0;
  page.on("load", () => loads++);
  await page.addInitScript(() =>
    history.replaceState(history.state, "", location.pathname),
  );
  await page.goto("/");
  await toolbar(page).getByRole("button", { name: "コメント一覧" }).click();
  await page
    .getByRole("dialog", { name: "コメント一覧" })
    .getByRole("button", { name: "b だけ" })
    .click();
  const thread = page.getByRole("dialog", { name: "#1" });
  await expect(thread).toBeVisible();
  // Longer than it takes to open a comment after a move.
  await page.waitForTimeout(800);
  await expect(thread).toBeVisible();
  expect(loads).toBe(2);
});

test.describe("by touch", () => {
  test.skip(
    ({ browserName }) => browserName === "firefox",
    "Playwright cannot make Firefox a phone",
  );
  test.use({
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    isMobile: ({ browserName }, use) => use(browserName !== "firefox"),
  });

  test("comments, edits and deletes without a pointer to hover with", async ({
    page,
  }) => {
    await page.goto("/");
    await toolbar(page).getByRole("button", { name: "コメントを追加" }).tap();
    const box = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    await page.touchscreen.tap(box.x + 20, box.y + box.height / 2);
    const hint = page.getByText("要素をタップしてコメント");
    await expect(hint).toBeVisible();
    // Under 16px, iOS zooms the page in when the field takes the focus.
    await expect(commentBox(page)).toHaveCSS("font-size", "16px");
    await commentBox(page).fill("余白");
    await page.getByRole("button", { name: "コメント", exact: true }).tap();

    const pin = page.getByRole("button", { name: "#1 余白", exact: true });
    const thread = page.getByRole("dialog", { name: "#1" });
    await expect(pin).toBeVisible();
    if (!(await thread.isVisible())) await pin.tap();
    const edit = thread.getByRole("button", { name: "編集" });
    await expect(thread.locator(".actions")).toHaveCSS("opacity", "1");
    for (const button of [edit, thread.getByRole("button", { name: "閉じる" })])
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    await edit.tap();
    await thread.getByRole("textbox", { name: "編集" }).fill("余白を広く");
    await thread.getByRole("button", { name: "保存" }).tap();
    await expect(thread.getByText("余白を広く")).toBeVisible();
    // It all fits on the screen.
    const card = (await thread.boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(390);
    // The list takes the place of the hint.
    await toolbar(page).getByRole("button", { name: "コメント一覧" }).tap();
    await expect(
      page.getByRole("button", { name: "報告を貼る" }),
    ).toBeVisible();
    await expect(hint).toHaveCount(0);
  });
});
