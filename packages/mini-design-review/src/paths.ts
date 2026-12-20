import { existsSync, realpathSync } from "node:fs";
import path from "node:path";

// `.git` is a directory in a normal checkout and a file in worktrees and
// submodules; either marks the repository root.
export function findRepoRoot(start: string): string | null {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, ".git"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// Vite's module ids are real paths, so the root has to be one too.
export function resolveRoot(
  explicit: string | undefined,
  viteRoot: string,
): string {
  const root = explicit
    ? path.resolve(process.cwd(), explicit)
    : (findRepoRoot(viteRoot) ?? path.resolve(viteRoot));
  try {
    return realpathSync.native(root);
  } catch {
    return root;
  }
}

// POSIX path relative to the root, or null for a file outside it. Files
// outside the root are left without an attribute rather than given an absolute
// path, which would put the build machine's layout into the page.
export function toSourcePath(
  file: string,
  root: string,
  p: path.PlatformPath = path,
): string | null {
  const rel = p.relative(root, file);
  if (
    rel === "" ||
    rel === ".." ||
    rel.startsWith(`..${p.sep}`) ||
    p.isAbsolute(rel)
  )
    return null;
  return rel.split(p.sep).join("/");
}
