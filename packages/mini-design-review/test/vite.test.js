import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { findRepoRoot, toSourcePath } from "../paths.js";
import { designReview, sourceFileOf } from "../vite.js";

const byName = (plugins, name) => plugins.find((p) => p.name === name);
const client = { environment: { config: { consumer: "client" } } };
const server = { environment: { config: { consumer: "server" } } };

describe("designReview()", () => {
  test("is inert when disabled", () => {
    const plugins = designReview({ enabled: false });
    // Vite also allows a string `apply`; the inert plugin uses a function.
    assert.ok(
      plugins.every((p) => /** @type {() => boolean} */ (p.apply)() === false),
    );
    assert.ok(
      plugins.every(
        (p) => !p.transform && !p.resolveId && !p.transformIndexHtml,
      ),
    );
  });

  test("falls back to MINI_DESIGN_REVIEW=1", () => {
    const before = process.env.MINI_DESIGN_REVIEW;
    try {
      process.env.MINI_DESIGN_REVIEW = "1";
      assert.equal(designReview().length, 2);
      delete process.env.MINI_DESIGN_REVIEW;
      assert.equal(designReview().length, 1);
    } finally {
      if (before === undefined) delete process.env.MINI_DESIGN_REVIEW;
      else process.env.MINI_DESIGN_REVIEW = before;
    }
  });

  test("source plugin runs ahead of every other transform", () => {
    const source = byName(
      designReview({ enabled: true }),
      "mini-design-review:source",
    );
    assert.equal(source.enforce, "pre");
    assert.equal(source.transform.order, "pre");
  });
});

describe("sourceFileOf()", () => {
  test("accepts plain source files", () => {
    assert.equal(sourceFileOf("/repo/src/App.tsx"), "/repo/src/App.tsx");
    assert.equal(sourceFileOf("/repo/src/App.jsx"), "/repo/src/App.jsx");
  });

  test("accepts TanStack Router's split modules and Vite's cache busters", () => {
    assert.equal(
      sourceFileOf("/repo/src/routes/about.tsx?tsr-split=component"),
      "/repo/src/routes/about.tsx",
    );
    assert.equal(
      sourceFileOf("/repo/src/routes/about.tsx?tsr-shared=1"),
      "/repo/src/routes/about.tsx",
    );
    assert.equal(
      sourceFileOf("/repo/src/routes/about.tsx?tsr-split=component&v=abc123"),
      "/repo/src/routes/about.tsx",
    );
    assert.equal(
      sourceFileOf("/repo/src/App.tsx?t=1700000000000"),
      "/repo/src/App.tsx",
    );
  });

  test("rejects everything that is not the file's own source", () => {
    for (const id of [
      "/repo/src/App.tsx?raw",
      "/repo/src/App.tsx?url",
      "/repo/src/App.tsx?worker",
      "/repo/src/App.tsx?tsr-split=component&raw",
      "\0virtual:thing.tsx",
      "/repo/node_modules/lib/index.jsx",
      "/repo/src/util.ts",
      "/repo/src/util.js",
      "/repo/src/App.tsx#hash",
    ]) {
      assert.equal(sourceFileOf(id), null, id);
    }
  });

  test("takes extra extensions and queries", () => {
    assert.equal(
      sourceFileOf("/repo/src/App.js", { extensions: ["js"] }),
      "/repo/src/App.js",
    );
    assert.equal(
      sourceFileOf("/repo/src/App.tsx?mine=1", { queries: ["mine"] }),
      "/repo/src/App.tsx",
    );
  });
});

describe("source plugin", () => {
  const setup = (options = {}) => {
    const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "mdr-")));
    const source = byName(
      designReview({ enabled: true, root, ...options }),
      "mini-design-review:source",
    );
    source.configResolved({ root: path.join(root, "apps/web") });
    return {
      root,
      transform: source.transform.handler,
      done: () => rmSync(root, { recursive: true, force: true }),
    };
  };

  test("annotates with a path relative to the root", () => {
    const { root, transform, done } = setup();
    try {
      const out = transform(
        "export const A = () => <p>a</p>;",
        path.join(root, "apps/web/src/App.tsx"),
      );
      assert.match(
        out.code,
        /<p data-mdr-src="apps\/web\/src\/App\.tsx:1:24">/,
      );
    } finally {
      done();
    }
  });

  test("annotates the split module with the original file's positions", () => {
    const { root, transform, done } = setup();
    try {
      const code =
        "export const Route = x({ component: C });\nfunction C() {\n  return <h1>About</h1>;\n}\n";
      const out = transform(
        code,
        path.join(root, "apps/web/src/routes/about.tsx") +
          "?tsr-split=component",
      );
      assert.match(
        out.code,
        /<h1 data-mdr-src="apps\/web\/src\/routes\/about\.tsx:3:10">/,
      );
    } finally {
      done();
    }
  });

  test("leaves files outside the root, ?raw modules and dependencies untouched", () => {
    const { root, transform, done } = setup();
    try {
      const code = "export const A = () => <p>a</p>;";
      assert.equal(transform(code, "/somewhere/else/App.tsx"), null);
      assert.equal(
        transform(code, path.join(root, "apps/web/src/App.tsx") + "?raw"),
        null,
      );
      assert.equal(
        transform(code, path.join(root, "node_modules/x/App.tsx")),
        null,
      );
    } finally {
      done();
    }
  });

  test("the default root is the repository root", () => {
    const repo = realpathSync(mkdtempSync(path.join(os.tmpdir(), "mdr-repo-")));
    try {
      mkdirSync(path.join(repo, ".git"));
      mkdirSync(path.join(repo, "apps/web"), { recursive: true });
      assert.equal(findRepoRoot(path.join(repo, "apps/web")), repo);
      const source = byName(
        designReview({ enabled: true }),
        "mini-design-review:source",
      );
      source.configResolved({ root: path.join(repo, "apps/web") });
      const out = source.transform.handler(
        "export const A = () => <p>a</p>;",
        path.join(repo, "apps/web/src/App.tsx"),
      );
      assert.match(out.code, /data-mdr-src="apps\/web\/src\/App\.tsx:1:24"/);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  test("toSourcePath uses forward slashes and refuses paths outside the root", () => {
    assert.equal(
      toSourcePath("C:\\repo\\src\\App.tsx", "C:\\repo", path.win32),
      "src/App.tsx",
    );
    assert.equal(toSourcePath("/other/App.tsx", "/repo", path.posix), null);
    assert.equal(toSourcePath("/repo", "/repo", path.posix), null);
  });
});

describe("runtime plugin", () => {
  const runtime = () =>
    byName(designReview({ enabled: true }), "mini-design-review:runtime");

  test("resolves the client import to the runtime in the browser and to nothing on the server", () => {
    const plugin = runtime();
    const inBrowser = plugin.resolveId.call(
      client,
      "mini-design-review/client",
    );
    const onServer = plugin.resolveId.call(server, "mini-design-review/client");
    assert.notEqual(inBrowser, onServer);
    assert.equal(plugin.load(onServer), "export {};");
    const code = plugin.load(inBrowser);
    const [, entry] = code.match(/^import\((".*?")\)/);
    assert.ok(existsSync(JSON.parse(entry)), entry);
    assert.match(code, /m\.start\(\{\}\)/);
    assert.equal(plugin.resolveId.call(client, "/src/main.tsx"), null);
  });

  test("passes the UI options on to the runtime", () => {
    const plugin = byName(
      designReview({ enabled: true, storageKey: "k", shortcuts: false }),
      "mini-design-review:runtime",
    );
    const code = plugin.load(
      plugin.resolveId.call(client, "mini-design-review/client"),
    );
    assert.match(code, /m\.start\(\{"storageKey":"k","shortcuts":false\}\)/);
  });

  test("injects a module script at the end of <body>", () => {
    const plugin = runtime();
    assert.equal(plugin.transformIndexHtml.order, "pre");
    const [tag] = plugin.transformIndexHtml.handler("<html></html>");
    assert.deepEqual(tag, {
      tag: "script",
      attrs: { type: "module", src: "/@mini-design-review/client" },
      injectTo: "body",
    });
    assert.ok(plugin.resolveId.call(client, tag.attrs.src));
  });
});
