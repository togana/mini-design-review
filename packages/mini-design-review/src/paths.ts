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

// The paths the bundlers hand us are real paths, so the root has to be one too.
// `fallback` is Vite's root, or the current directory under Next.js.
export function resolveRoot(
  explicit: string | undefined,
  fallback: string,
): string {
  const root = explicit
    ? path.resolve(process.cwd(), explicit)
    : (findRepoRoot(fallback) ?? path.resolve(fallback));
  try {
    return realpathSync.native(root);
  } catch {
    return root;
  }
}

export function toSourcePath(
  file: string,
  root: string,
  p: typeof path = path,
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
