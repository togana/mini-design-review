import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { annotateJsx } from "./annotate.js";
import { resolveRoot, toSourcePath } from "./paths.js";

export interface DesignReviewOptions {
  /** Defaults to `process.env.MINI_DESIGN_REVIEW === "1"`. Keep it to preview builds. */
  enabled?: boolean;
  /** Directory that source paths are relative to. Defaults to the repository root (nearest `.git`), else Vite's root. */
  root?: string;
  /** File extensions to annotate. Defaults to `["jsx", "tsx"]`. */
  extensions?: string[];
  /** Extra query parameters under which a module is still the file's own source. */
  sourceQueries?: string[];
  /** localStorage key for the comments. */
  storageKey?: string;
  /** Single-key shortcuts (C, I, H, P, J, K). Defaults to true; turn off if they clash with the app's own. */
  shortcuts?: boolean;
}

const CLIENT_ID = "@togana/mini-design-review/client";
const HTML_URL = "/@mini-design-review/client";
const VIRTUAL_CLIENT = "\0mini-design-review:client";
const VIRTUAL_NOOP = "\0mini-design-review:noop";
const RUNTIME_ENTRY = fileURLToPath(
  new URL("./runtime/index.js", import.meta.url),
);

// Query parameters that still mean "this module is the file's own source".
// `tsr-split` / `tsr-shared` are TanStack Router's code-split modules: the
// route component lives in `routes/foo.tsx?tsr-split=component`, not in
// `routes/foo.tsx`. `v` and `t` are Vite's cache-busting parameters.
const SOURCE_QUERIES = ["tsr-split", "tsr-shared", "v", "t"];

const DEFAULT_EXTENSIONS = ["jsx", "tsx"];

// The same extensions as sourceFileOf(), as a Vite hook filter: ids it rejects
// never reach the handler.
function extensionFilter(extensions: string[]): RegExp {
  const names = extensions.map((e) =>
    e.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&"),
  );
  return new RegExp(`\\.(?:${names.join("|")})(?:$|\\?)`);
}

export function isEnabled(options: DesignReviewOptions = {}): boolean {
  return options.enabled ?? process.env.MINI_DESIGN_REVIEW === "1";
}

/**
 * Source annotation plus the in-page comment UI.
 * - Apps with an index.html get the UI injected automatically.
 * - SSR frameworks (TanStack Start) add `import "@togana/mini-design-review/client"`
 *   to the root route or the client entry.
 * When disabled, all it does is resolve that import to an empty module.
 */
export function designReview(options: DesignReviewOptions = {}): Plugin[] {
  if (!isEnabled(options)) return [disabledPlugin()];
  return [sourcePlugin(options), runtimePlugin(options)];
}

// Without this, a server build leaves the client import in its output, and the
// server then fails to start where devDependencies are not installed.
function disabledPlugin(): Plugin {
  return {
    name: "mini-design-review:disabled",
    enforce: "pre",
    resolveId: (id) => (id === CLIENT_ID ? VIRTUAL_NOOP : null),
    load: (id) => (id === VIRTUAL_NOOP ? "export {};" : null),
  };
}

export function sourceFileOf(
  id: string,
  {
    extensions = DEFAULT_EXTENSIONS,
    queries = SOURCE_QUERIES,
  }: { extensions?: string[]; queries?: string[] } = {},
): string | null {
  if (id.startsWith("\0") || id.includes("#")) return null;
  const mark = id.indexOf("?");
  const file = mark === -1 ? id : id.slice(0, mark);
  const ext = file.slice(file.lastIndexOf(".") + 1);
  if (!extensions.includes(ext) || file.includes("/node_modules/")) return null;
  if (mark !== -1) {
    for (const key of new URLSearchParams(id.slice(mark + 1)).keys()) {
      if (!queries.includes(key)) return null;
    }
  }
  return file;
}

function sourcePlugin(options: DesignReviewOptions): Plugin {
  const match = {
    extensions: options.extensions ?? DEFAULT_EXTENSIONS,
    queries: [...SOURCE_QUERIES, ...(options.sourceQueries ?? [])],
  };
  let root: string | null = null;
  return {
    name: "mini-design-review:source",
    enforce: "pre",
    configResolved(config) {
      root = resolveRoot(options.root, config.root);
    },
    // `order: "pre"` puts this ahead of every other plugin's transform, so the
    // code here is still the file as written: before the route splitter, the
    // React plugin and Vite's own JSX transform. Working in `transform` (not
    // `load`) also keeps Vite's loader, and its dev-server file access checks,
    // in charge of reading files.
    transform: {
      order: "pre",
      filter: { id: extensionFilter(match.extensions) },
      handler(code, id) {
        const file = sourceFileOf(id, match);
        if (!file) return null;
        root ??= resolveRoot(options.root, process.cwd());
        const sourcePath = toSourcePath(file, root);
        if (!sourcePath) return null;
        return annotateJsx(code, file, { sourcePath });
      },
    },
  };
}

function runtimePlugin(options: DesignReviewOptions): Plugin {
  const runtimeOptions = JSON.stringify({
    storageKey: options.storageKey,
    shortcuts: options.shortcuts,
  });
  const isServer = (context: {
    environment: { config: { consumer: string } };
  }) => context.environment.config.consumer === "server";
  return {
    name: "mini-design-review:runtime",
    enforce: "pre",
    resolveId(id) {
      if (id !== CLIENT_ID && id !== HTML_URL) return null;
      return isServer(this) ? VIRTUAL_NOOP : VIRTUAL_CLIENT;
    },
    load(id) {
      if (id === VIRTUAL_NOOP) return "export {};";
      if (id !== VIRTUAL_CLIENT) return null;
      return `import(${JSON.stringify(RUNTIME_ENTRY)}).then((m) => m.start(${runtimeOptions}));\n`;
    },
    // Only fires for apps that have an index.html. "pre" so the build bundles
    // the script like any other module script in the page.
    transformIndexHtml: {
      order: "pre",
      handler: () => [
        {
          tag: "script",
          attrs: { type: "module", src: HTML_URL },
          injectTo: "body",
        },
      ],
    },
  };
}
