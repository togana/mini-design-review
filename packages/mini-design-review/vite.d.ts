import type { Plugin } from "vite";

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

export declare function designReview(options?: DesignReviewOptions): Plugin[];
export declare function isEnabled(options?: DesignReviewOptions): boolean;
export declare function sourceFileOf(
  id: string,
  options?: { extensions?: string[]; queries?: string[] },
): string | null;
