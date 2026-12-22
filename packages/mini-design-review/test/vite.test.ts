import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import type { HtmlTagDescriptor, Plugin } from "vite";
import { describe, expect, test } from "vitest";
import { findRepoRoot, toSourcePath } from "../src/paths.js";
import {
  type DesignReviewOptions,
  designReview,
  sourceFileOf,
} from "../src/vite.js";

interface Hooks {
  enforce: string;
  configResolved(config: { root: string }): void;
  transform: {
    order: string;
    filter: { id: RegExp };
    handler(code: string, id: string): { code: string } | null;
  };
  resolveId(this: unknown, id: string): string | null;
  load(id: string | null): string;
  transformIndexHtml: {
    order: string;
    handler(html: string): HtmlTagDescriptor[];
  };
}

const byName = (plugins: Plugin[], name: string) =>
  plugins.find((p) => p.name === name) as unknown as Hooks;
const client = { environment: { config: { consumer: "client" } } };
const server = { environment: { config: { consumer: "server" } } };

describe("designReview()", () => {
  test("is inert when disabled", () => {
    const plugins = designReview({ enabled: false });
    expect(
      plugins.every((p) => (p.apply as () => boolean)() === false),
    ).toBeTruthy();
    expect(
      plugins.every(
        (p) => !p.transform && !p.resolveId && !p.transformIndexHtml,
      ),
    ).toBeTruthy();
  });

  test("falls back to MINI_DESIGN_REVIEW=1", () => {
    const before = process.env.MINI_DESIGN_REVIEW;
    try {
      process.env.MINI_DESIGN_REVIEW = "1";
      expect(designReview()).toHaveLength(2);
      delete process.env.MINI_DESIGN_REVIEW;
      expect(designReview()).toHaveLength(1);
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
    expect(source.enforce).toBe("pre");
    expect(source.transform.order).toBe("pre");
  });
});

describe("sourceFileOf()", () => {
  test("accepts plain source files", () => {
    expect(sourceFileOf("/repo/src/App.tsx")).toBe("/repo/src/App.tsx");
    expect(sourceFileOf("/repo/src/App.jsx")).toBe("/repo/src/App.jsx");
  });

  test("accepts TanStack Router's split modules and Vite's cache busters", () => {
    expect(sourceFileOf("/repo/src/routes/about.tsx?tsr-split=component")).toBe(
      "/repo/src/routes/about.tsx",
    );
    expect(sourceFileOf("/repo/src/routes/about.tsx?tsr-shared=1")).toBe(
      "/repo/src/routes/about.tsx",
    );
    expect(
      sourceFileOf("/repo/src/routes/about.tsx?tsr-split=component&v=abc123"),
    ).toBe("/repo/src/routes/about.tsx");
    expect(sourceFileOf("/repo/src/App.tsx?t=1700000000000")).toBe(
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
      expect(sourceFileOf(id), id).toBeNull();
    }
  });

  test("takes extra extensions and queries", () => {
    expect(sourceFileOf("/repo/src/App.js", { extensions: ["js"] })).toBe(
      "/repo/src/App.js",
    );
    expect(
      sourceFileOf("/repo/src/App.tsx?mine=1", { queries: ["mine"] }),
    ).toBe("/repo/src/App.tsx");
  });
});

describe("source plugin", () => {
  const setup = (options: DesignReviewOptions = {}) => {
    const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "mdr-")));
    const source = byName(
      designReview({ enabled: true, root, ...options }),
      "mini-design-review:source",
    );
    source.configResolved({ root: path.join(root, "apps/web") });
    // As Vite does: the handler only sees ids that pass the filter.
    const transform = (code: string, id: string) =>
      source.transform.filter.id.test(id)
        ? source.transform.handler(code, id)
        : null;
    return {
      root,
      transform,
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
      expect(out!.code).toMatch(
        /<p data-mdr-src="apps\/web\/src\/App\.tsx:1:24">/,
      );
    } finally {
      done();
    }
  });

  test("annotates the extensions it is given, and only those", () => {
    const code = "export const A = () => <p>a</p>;";
    const plain = setup();
    const withJs = setup({ extensions: ["js", "jsx", "tsx"] });
    try {
      expect(
        plain.transform(code, path.join(plain.root, "apps/web/src/App.js")),
      ).toBeNull();
      expect(
        withJs.transform(code, path.join(withJs.root, "apps/web/src/App.js"))!
          .code,
      ).toMatch(/<p data-mdr-src="apps\/web\/src\/App\.js:1:24">/);
      expect(
        withJs.transform(
          code,
          path.join(withJs.root, "apps/web/src/App.tsx") + "?v=1",
        ),
      ).not.toBeNull();
    } finally {
      plain.done();
      withJs.done();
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
      expect(out!.code).toMatch(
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
      expect(transform(code, "/somewhere/else/App.tsx")).toBeNull();
      expect(
        transform(code, path.join(root, "apps/web/src/App.tsx") + "?raw"),
      ).toBeNull();
      expect(transform(code, path.join(root, "node_modules/x/App.tsx"))).toBe(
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
      expect(findRepoRoot(path.join(repo, "apps/web"))).toBe(repo);
      const source = byName(
        designReview({ enabled: true }),
        "mini-design-review:source",
      );
      source.configResolved({ root: path.join(repo, "apps/web") });
      const out = source.transform.handler(
        "export const A = () => <p>a</p>;",
        path.join(repo, "apps/web/src/App.tsx"),
      );
      expect(out!.code).toMatch(/data-mdr-src="apps\/web\/src\/App\.tsx:1:24"/);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  test("toSourcePath uses forward slashes and refuses paths outside the root", () => {
    expect(toSourcePath("C:\\repo\\src\\App.tsx", "C:\\repo", path.win32)).toBe(
      "src/App.tsx",
    );
    expect(toSourcePath("/other/App.tsx", "/repo", path.posix)).toBeNull();
    expect(toSourcePath("/repo", "/repo", path.posix)).toBeNull();
  });
});

describe("runtime plugin", () => {
  const runtime = () =>
    byName(designReview({ enabled: true }), "mini-design-review:runtime");

  test("resolves the client import to the runtime in the browser and to nothing on the server", () => {
    const plugin = runtime();
    const inBrowser = plugin.resolveId.call(
      client,
      "@togana/mini-design-review/client",
    );
    const onServer = plugin.resolveId.call(
      server,
      "@togana/mini-design-review/client",
    );
    expect(inBrowser).not.toBe(onServer);
    expect(plugin.load(onServer)).toBe("export {};");
    const code = plugin.load(inBrowser);
    const [, entry] = code.match(/^import\((".*?")\)/)!;
    const file: string = JSON.parse(entry);
    expect(file.endsWith("/runtime/index.js"), file).toBeTruthy();
    expect(existsSync(file.replace(/\.js$/, ".ts")), file).toBeTruthy();
    expect(code).toMatch(/m\.start\(\{\}\)/);
    expect(plugin.resolveId.call(client, "/src/main.tsx")).toBeNull();
  });

  test("passes the UI options on to the runtime", () => {
    const plugin = byName(
      designReview({ enabled: true, storageKey: "k", shortcuts: false }),
      "mini-design-review:runtime",
    );
    const code = plugin.load(
      plugin.resolveId.call(client, "@togana/mini-design-review/client"),
    );
    expect(code).toMatch(/m\.start\(\{"storageKey":"k","shortcuts":false\}\)/);
  });

  test("injects a module script at the end of <body>", () => {
    const plugin = runtime();
    expect(plugin.transformIndexHtml.order).toBe("pre");
    const [tag] = plugin.transformIndexHtml.handler("<html></html>");
    expect(tag).toStrictEqual({
      tag: "script",
      attrs: { type: "module", src: "/@mini-design-review/client" },
      injectTo: "body",
    });
    expect(
      plugin.resolveId.call(client, tag.attrs!.src as string),
    ).toBeTruthy();
  });
});
