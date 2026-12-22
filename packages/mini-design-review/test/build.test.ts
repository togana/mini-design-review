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

/** Every position the sources in these directories should get, as `file:line:column`. */
function sourcePositions(...dirs: string[]): string[] {
  return dirs
    .flatMap((dir) => globSync(`${dir}/**/*.{jsx,tsx}`, { cwd: repo }))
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
  const code = globSync("**/*.{js,mjs,html}", { cwd: dir })
    .map((file) => readFileSync(path.join(dir, file), "utf8"))
    .join("\n");
  const found = code.matchAll(/["'`]data-mdr-src["'`]:\s*(["'`])(.+?)\1/g);
  return {
    positions: [...new Set([...found].map((m) => m[2]))].sort(),
    mentionsAttribute: code.includes("data-mdr-src"),
    hasRuntime: code.includes("mini-design-review.runtime"),
  };
}

/** Runs the example's own `vite build`, in a process without Vitest's NODE_ENV. */
async function buildExample(name: string, outDir: string, enabled: boolean) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(NODE_ENV|MINI_DESIGN_REVIEW|VITEST.*)$/.test(key)) delete env[key];
  }
  if (enabled) env.MINI_DESIGN_REVIEW = "1";
  await run("node_modules/.bin/vite", ["build", "--outDir", outDir], {
    cwd: path.join(repo, "examples", name),
    env,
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
      `examples/${example}/src`,
      "examples/shared/src",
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
