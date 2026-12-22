import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextConfig } from "next";
import { describe, expect, test } from "vitest";
import loader from "../src/next-loader.js";
import { withDesignReview } from "../src/next.js";

type Rules = NonNullable<NonNullable<NextConfig["turbopack"]>["rules"]>;

interface WebpackConfigLike {
  module: { rules: unknown[] };
}

const on = (config: NextConfig = {}, options = {}) =>
  withDesignReview(config, { enabled: true, ...options });

const rulesOf = (config: NextConfig): Rules => config.turbopack?.rules ?? {};

/** The rules of one glob, always as a list. */
function ruleList(config: NextConfig, glob: string): unknown[] {
  const rule = rulesOf(config)[glob];
  return Array.isArray(rule) ? rule : [rule];
}

/** The rule the wrapper puts first. */
function ourRule(config: NextConfig, glob = "*.tsx") {
  return ruleList(config, glob)[0] as {
    condition: unknown;
    loaders: { loader: string; options: { root: string; version: string } }[];
  };
}

/** Runs the webpack function the wrapper built, as Next does. */
function webpackRun(app?: (config: WebpackConfigLike) => WebpackConfigLike) {
  const webpackConfig: WebpackConfigLike = { module: { rules: [] } };
  const result = on({ webpack: app }).webpack?.(webpackConfig, {} as never);
  return { given: webpackConfig, result: result as WebpackConfigLike };
}

function inTempRoot<T>(run: (root: string) => T): T {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "mdr-next-")));
  try {
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Runs the loader the way webpack and Turbopack do. */
function annotate(root: string, resourcePath: string, code: string) {
  let out: { code: string; map: unknown } | null = null;
  loader.call(
    {
      resourcePath,
      getOptions: () => ({ root }),
      callback: (_error, code, map) => {
        out = { code, map };
      },
    },
    code,
    "the app's own map",
  );
  return out as unknown as { code: string; map: unknown };
}

describe("withDesignReview()", () => {
  test("returns the very config it was given when disabled", () => {
    const config: NextConfig = { turbopack: { rules: {} } };
    expect(withDesignReview(config, { enabled: false })).toBe(config);
  });

  test("falls back to MINI_DESIGN_REVIEW=1", () => {
    const before = process.env.MINI_DESIGN_REVIEW;
    const config: NextConfig = {};
    try {
      process.env.MINI_DESIGN_REVIEW = "1";
      expect(withDesignReview(config)).not.toBe(config);
      delete process.env.MINI_DESIGN_REVIEW;
      expect(withDesignReview(config)).toBe(config);
    } finally {
      if (before === undefined) delete process.env.MINI_DESIGN_REVIEW;
      else process.env.MINI_DESIGN_REVIEW = before;
    }
  });

  test("annotates both sides with a loader that is really there", () => {
    inTempRoot((root) => {
      const rule = ourRule(on({}, { root }));
      // No `browser` condition: a client component annotated in one render and
      // not in the other would break hydration.
      expect(rule.condition).toStrictEqual({ not: "foreign" });
      const file = rule.loaders[0].loader;
      expect(file.endsWith("/next-loader.js"), file).toBeTruthy();
      expect(existsSync(file.replace(/\.js$/, ".ts")), file).toBeTruthy();
      expect(rule.loaders[0].options.root).toBe(root);
    });
  });

  test("changes the loader's options with every release", () => {
    // Turbopack would otherwise reuse what an older release wrote to its cache.
    const { version } = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    );
    expect(ourRule(on()).loaders[0].options.version).toBe(version);
  });

  test("takes the extensions it is given, and only those", () => {
    expect(
      Object.keys(rulesOf(on({}, { extensions: ["js", "tsx"] }))),
    ).toStrictEqual(["*.js", "*.tsx"]);
  });

  test("runs before the app's own rule for the same files", () => {
    const own = { loaders: ["own-loader"] };
    const config = on({
      turbopack: { rules: { "*.tsx": own, "*.svg": { loaders: ["svgr"] } } },
    });
    // Turbopack reads the globs in order, and the rules of a glob in order.
    expect(Object.keys(rulesOf(config))).toStrictEqual([
      "*.jsx",
      "*.tsx",
      "*.svg",
    ]);
    expect(ruleList(config, "*.tsx")[1]).toBe(own);
    expect(ruleList(config, "*.svg")).toStrictEqual([{ loaders: ["svgr"] }]);
  });

  test("keeps a list of the app's own loaders together", () => {
    const config = on({
      turbopack: { rules: { "*.tsx": ["first-loader", "second-loader"] } },
    });
    expect(ruleList(config, "*.tsx")[1]).toStrictEqual({
      loaders: ["first-loader", "second-loader"],
    });
  });

  test("keeps a list of the app's own rules as it is", () => {
    const own: Rules[string] = [
      { condition: "browser", loaders: ["in-the-browser"] },
      { condition: { not: "browser" }, loaders: ["on-the-server"] },
    ];
    const config = on({ turbopack: { rules: { "*.tsx": own } } });
    expect(ruleList(config, "*.tsx").slice(1)).toStrictEqual(own);
  });

  test("adds its webpack rule after the app's own, to read the file first", () => {
    // Webpack runs the loaders of a module from the last rule to the first.
    const { given } = webpackRun((config) => {
      config.module.rules.push("the app's own rule");
      return config;
    });
    expect(given.module.rules).toHaveLength(2);
    expect(given.module.rules[0]).toBe("the app's own rule");
    expect(given.module.rules[1]).toMatchObject({
      enforce: "pre",
      exclude: /node_modules/,
    });
  });

  test("adds its webpack rule to the config the app hands back", () => {
    const replaced: WebpackConfigLike = { module: { rules: [] } };
    const { given, result } = webpackRun(() => replaced);
    expect(result).toBe(replaced);
    expect(replaced.module.rules).toHaveLength(1);
    expect(given.module.rules).toHaveLength(0);
  });

  test("adds its webpack rule when the app has no webpack function", () => {
    const { result } = webpackRun();
    expect(result.module.rules).toHaveLength(1);
    expect(result.module.rules[0]).toMatchObject({ enforce: "pre" });
  });

  test("keeps the app's env and client instrumentation", () => {
    const config = on(
      {
        env: { OWN: "value" },
        instrumentationClientInject: ["the-app/client"],
      },
      { storageKey: "k", shortcuts: false },
    );
    expect(config.env).toStrictEqual({
      OWN: "value",
      MINI_DESIGN_REVIEW_OPTIONS: '{"storageKey":"k","shortcuts":false}',
    });
    expect(config.instrumentationClientInject).toStrictEqual([
      "the-app/client",
      "@togana/mini-design-review/next/client",
    ]);
  });
});

describe("the Next.js loader", () => {
  test("annotates with a path relative to the root", () => {
    inTempRoot((root) => {
      const out = annotate(
        root,
        path.join(root, "app/page.tsx"),
        "export default () => <p>a</p>;",
      );
      expect(out.code).toMatch(/<p data-mdr-src="app\/page\.tsx:1:22">/);
    });
  });

  test("passes files outside the root, and files without JSX, straight through", () => {
    inTempRoot((root) => {
      const code = "export default () => <p>a</p>;";
      const outside = annotate(root, "/somewhere/else/page.tsx", code);
      expect(outside.code).toBe(code);
      expect(outside.map).toBe("the app's own map");

      const plain = "export const a = 1;";
      expect(annotate(root, path.join(root, "app/a.ts"), plain).code).toBe(
        plain,
      );
    });
  });
});
