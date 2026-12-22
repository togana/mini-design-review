import { execFile } from "node:child_process";
import {
  cpSync,
  globSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build, type Plugin, type Rolldown } from "vite";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { annotateJsx } from "../src/annotate.js";
import { designReview } from "../src/vite.js";

const packageDir = fileURLToPath(new URL("..", import.meta.url));
const repo = path.join(packageDir, "../..");
const run = promisify(execFile);

// The examples load the plugin from dist, so a stale one would hide a broken src.
beforeAll(async () => {
  await run("node_modules/.bin/tsc", ["-p", "tsconfig.build.json"], {
    cwd: packageDir,
  });
}, 60_000);

/** The JSX sources of these directories. */
function sourcesOf(...dirs: string[]): string[] {
  return dirs.flatMap((dir) =>
    globSync(`${dir}/**/*.{jsx,tsx}`, { cwd: repo }),
  );
}

/** Of those, the ones that render in the browser as well as on the server. */
function clientSources(files: string[]): string[] {
  return files.filter((file) =>
    /^\s*["']use client["']/.test(readFileSync(path.join(repo, file), "utf8")),
  );
}

/** Every position these sources should get, as `file:line:column`. */
function sourcePositions(files: string[]): string[] {
  return files
    .flatMap((file) => {
      const sourcePath = file.replaceAll(path.sep, "/");
      const code = readFileSync(path.join(repo, file), "utf8");
      const out = annotateJsx(code, file, { sourcePath });
      return [...(out?.code ?? "").matchAll(/ data-mdr-src="([^"]+)"/g)].map(
        (m) => m[1],
      );
    })
    .sort();
}

/** What the bundles in a build output directory contain. */
function inspect(dir: string) {
  const read = (pattern: string) =>
    globSync(pattern, { cwd: dir, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        readFileSync(path.join(entry.parentPath, entry.name), "utf8"),
      )
      .join("\n");
  // `.rsc` holds what Next.js prerendered, attributes and all.
  const code = read("**/*.{js,mjs,html,rsc}");
  const found = code.matchAll(/["'`]data-mdr-src["'`]:\s*(["'`])(.+?)\1/g);
  return {
    positions: [...new Set([...found].map((m) => m[2]))].sort(),
    mentionsAttribute: read("**/*").includes("data-mdr-src"),
    hasRuntime: code.includes("mini-design-review.runtime"),
  };
}

/** A build of an example, in a process without Vitest's NODE_ENV. */
function buildEnv(enabled: boolean): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(NODE_ENV|MINI_DESIGN_REVIEW|VITEST.*)$/.test(key)) delete env[key];
  }
  if (enabled) env.MINI_DESIGN_REVIEW = "1";
  return env;
}

async function buildExample(name: string, outDir: string, enabled: boolean) {
  await run("node_modules/.bin/vite", ["build", "--outDir", outDir], {
    cwd: path.join(repo, "examples", name),
    env: buildEnv(enabled),
  });
}

describe.each([
  { example: "vite-spa", client: ".", server: null },
  { example: "tanstack-start", client: "client", server: "server" },
])("vite build of examples/$example", ({ example, client, server }) => {
  let out: string;
  beforeAll(async () => {
    out = realpathSync(mkdtempSync(path.join(os.tmpdir(), "mdr-build-")));
    await buildExample(example, path.join(out, "on"), true);
    await buildExample(example, path.join(out, "off"), false);
  }, 60_000);
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  test("keeps every source position, in the browser and on the server", () => {
    const expected = sourcePositions(
      sourcesOf(`examples/${example}/src`, "examples/shared/src"),
    );
    expect(expected).not.toHaveLength(0);
    for (const side of [client, server]) {
      if (side === null) continue;
      const { positions } = inspect(path.join(out, "on", side));
      expect(positions, side).toStrictEqual(expected);
    }
  });

  test("ships the runtime to the browser only", () => {
    expect(inspect(path.join(out, "on", client)).hasRuntime).toBe(true);
    if (server !== null)
      expect(inspect(path.join(out, "on", server)).hasRuntime).toBe(false);
  });

  test("leaves no trace when disabled", () => {
    expect(inspect(path.join(out, "off"))).toStrictEqual({
      positions: [],
      mentionsAttribute: false,
      hasRuntime: false,
    });
  });
});

// Next.js always builds into the example's own `.next`, so the two bundlers run
// one after the other, and the disabled build has to clear what the enabled one
// left there.
describe.each([
  { bundler: "Turbopack", args: [] as string[] },
  { bundler: "webpack", args: ["--webpack"] },
])("next build of examples/nextjs with $bundler", ({ args }) => {
  const out = path.join(repo, "examples/nextjs/.next");
  const sides = (): Record<string, ReturnType<typeof inspect>> => ({
    server: inspect(path.join(out, "server")),
    browser: inspect(path.join(out, "static")),
  });
  let on: ReturnType<typeof sides>;
  let off: ReturnType<typeof sides>;
  beforeAll(async () => {
    const build = (enabled: boolean) =>
      run("node_modules/.bin/next", ["build", ...args], {
        cwd: path.join(repo, "examples/nextjs"),
        env: buildEnv(enabled),
      });
    rmSync(out, { recursive: true, force: true });
    await build(true);
    on = sides();
    await build(false);
    off = sides();
  }, 600_000);

  test("keeps every source position, in the browser and on the server", () => {
    const sources = sourcesOf("examples/nextjs/app", "examples/shared/src");
    expect(on.server.positions).toStrictEqual(sourcePositions(sources));
    expect(on.browser.positions).toStrictEqual(
      sourcePositions(clientSources(sources)),
    );
    expect(on.browser.positions).not.toHaveLength(0);
  });

  test("ships the runtime to the browser only", () => {
    expect(on.browser.hasRuntime).toBe(true);
    expect(on.server.hasRuntime).toBe(false);
  });

  test("leaves no trace when disabled", () => {
    const none = { positions: [], mentionsAttribute: false, hasRuntime: false };
    expect(off.server).toStrictEqual(none);
    expect(off.browser).toStrictEqual(none);
  });
});

// The examples link the package from the workspace, and Vite always bundles
// linked packages. Installed from npm it is a real directory in node_modules,
// which a server build leaves as an import. That import breaks a server
// deployed without its devDependencies.
describe("server build of an app that installed the package from npm", () => {
  let app: string;
  beforeAll(() => {
    app = realpathSync(mkdtempSync(path.join(os.tmpdir(), "mdr-npm-")));
    const installed = path.join(app, "node_modules/@togana/mini-design-review");
    for (const name of ["package.json", "dist"]) {
      cpSync(path.join(packageDir, name), path.join(installed, name), {
        recursive: true,
      });
    }
    writeFileSync(
      path.join(app, "entry.js"),
      'import "@togana/mini-design-review/client";\nexport const ok = true;\n',
    );
  });
  afterAll(() => rmSync(app, { recursive: true, force: true }));

  const serverImports = async (plugins: Plugin[]) => {
    const { output } = (await build({
      root: app,
      configFile: false,
      logLevel: "silent",
      plugins,
      build: { ssr: "entry.js", write: false },
    })) as Rolldown.RolldownOutput;
    return output.flatMap((file) =>
      file.type === "chunk" ? file.imports : [],
    );
  };

  test("keeps the client import without the plugin", async () => {
    expect(await serverImports([])).toStrictEqual([
      "@togana/mini-design-review/client",
    ]);
  });

  test.each([true, false])(
    "drops the client import with enabled: %s",
    async (enabled) => {
      expect(await serverImports(designReview({ enabled }))).toStrictEqual([]);
    },
  );
});
