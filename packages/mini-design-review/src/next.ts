import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import {
  DEFAULT_EXTENSIONS,
  type DesignReviewOptionsBase,
  extensionPattern,
  isEnabled,
} from "./options.js";
import { resolveRoot } from "./paths.js";

export type NextDesignReviewOptions = DesignReviewOptionsBase;

type TurbopackRules = NonNullable<
  NonNullable<NextConfig["turbopack"]>["rules"]
>;
type RuleCollection = TurbopackRules[string];
type RuleItem = Extract<RuleCollection, readonly unknown[]>[number];
type LoaderItem = Extract<RuleItem, string | { loader: string }>;
type WebpackContext = Parameters<NonNullable<NextConfig["webpack"]>>[1];

/** The part of a webpack config this wrapper touches. */
interface WebpackConfigLike {
  module: { rules: unknown[] };
}

const LOADER = fileURLToPath(new URL("./next-loader.js", import.meta.url));
const CLIENT = "@togana/mini-design-review/next/client";
const { version }: { version: string } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

/**
 * Source annotation plus the in-page comment UI, as a wrapper around the app's
 * own `next.config`. The UI is injected automatically; the app's code stays as
 * it is. When disabled this returns the config untouched, so nothing of the
 * tool reaches the build.
 *
 * Both bundlers get the loader: server and client components alike have to be
 * annotated, or the two renders of a client component would disagree.
 */
export function withDesignReview(
  config: NextConfig = {},
  options: NextDesignReviewOptions = {},
): NextConfig {
  if (!isEnabled(options)) return config;
  const extensions = options.extensions ?? DEFAULT_EXTENSIONS;
  // One object for both bundlers: Turbopack takes webpack's loader shape.
  const use = {
    loader: LOADER,
    options: {
      root: resolveRoot(options.root, process.cwd()),
      // Unused by the loader. Turbopack keeps a loader's output in `.next/cache`
      // until its options change, even when the loader itself was updated.
      version,
    },
  };
  return {
    ...config,
    env: {
      ...config.env,
      // Next inlines this into the browser bundle, where next-client.ts reads it.
      MINI_DESIGN_REVIEW_OPTIONS: JSON.stringify({
        storageKey: options.storageKey,
        shortcuts: options.shortcuts,
      }),
    },
    instrumentationClientInject: [
      ...(config.instrumentationClientInject ?? []),
      CLIENT,
    ],
    turbopack: {
      ...config.turbopack,
      rules: turbopackRules(config.turbopack?.rules, extensions, use),
    },
    webpack: (webpackConfig: WebpackConfigLike, context: WebpackContext) => {
      // Webpack runs the loaders of a module from the last one to the first, so
      // ours is added after the app's own rules to be the one that reads the
      // file as written.
      const result: WebpackConfigLike = config.webpack
        ? config.webpack(webpackConfig, context)
        : webpackConfig;
      result.module.rules.push({
        test: extensionPattern(extensions, "$"),
        exclude: /node_modules/,
        enforce: "pre",
        use: [use],
      });
      return result;
    },
  };
}

// Turbopack reads the rules in the order they are written, so ours come first,
// both among the globs and within a glob the app already uses.
function turbopackRules(
  rules: TurbopackRules | undefined,
  extensions: string[],
  use: LoaderItem,
): TurbopackRules {
  const ours: TurbopackRules = {};
  for (const extension of extensions) {
    const glob = `*.${extension}`;
    ours[glob] = [
      { condition: { not: "foreign" }, loaders: [use] },
      ...appRules(rules?.[glob]),
    ];
  }
  // The first spread puts our globs in front, the last one keeps our merged
  // value for the globs the app also has a rule for.
  return { ...ours, ...rules, ...ours };
}

function appRules(rule: RuleCollection | undefined): RuleItem[] {
  if (rule == null) return [];
  if (!Array.isArray(rule)) return [rule];
  // A list of bare loaders is the shorthand for one rule. Keep it as one, so
  // that ours goes before the whole group instead of inside it.
  return rule.length > 0 && rule.every(isLoader) ? [{ loaders: rule }] : rule;
}

function isLoader(item: RuleItem): item is LoaderItem {
  return typeof item === "string" || "loader" in item;
}
