/**
 * The options both entries take, and the helpers that read them. Kept apart
 * from vite.ts so that neither entry's types pull in the other's bundler.
 */
export interface DesignReviewOptionsBase {
  /** Defaults to `process.env.MINI_DESIGN_REVIEW === "1"`. Keep it to preview builds. */
  enabled?: boolean;
  /** Directory that source paths are relative to. Defaults to the repository root (nearest `.git`), else the directory the bundler runs in. */
  root?: string;
  /** File extensions to annotate. Defaults to `["jsx", "tsx"]`. */
  extensions?: string[];
  /** localStorage key for the comments. */
  storageKey?: string;
  /** Single-key shortcuts (C, I, H, P, J, K). Defaults to true; turn off if they clash with the app's own. */
  shortcuts?: boolean;
}

export const DEFAULT_EXTENSIONS = ["jsx", "tsx"];

export function isEnabled(options: DesignReviewOptionsBase = {}): boolean {
  return options.enabled ?? process.env.MINI_DESIGN_REVIEW === "1";
}

/** Matches a file name ending in one of the extensions, followed by `after`. */
export function extensionPattern(extensions: string[], after: string): RegExp {
  const names = extensions.map((e) =>
    e.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&"),
  );
  return new RegExp(`\\.(?:${names.join("|")})${after}`);
}
