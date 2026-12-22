import { annotateJsx } from "./annotate.js";
import { toSourcePath } from "./paths.js";

/** The part of webpack's loader context this uses. Turbopack runs the same API. */
interface LoaderContext {
  resourcePath: string;
  getOptions(): { root: string };
  callback(error: null, code: string, map?: unknown): void;
}

/**
 * Adds the source attribute, as a webpack-style loader for both Turbopack and
 * webpack. Files outside the root, and files with no JSX, pass through.
 */
export default function designReviewLoader(
  this: LoaderContext,
  code: string,
  map?: unknown,
): void {
  const sourcePath = toSourcePath(this.resourcePath, this.getOptions().root);
  const out =
    sourcePath && annotateJsx(code, this.resourcePath, { sourcePath });
  if (!out) {
    this.callback(null, code, map);
    return;
  }
  // A plain object: the map has to survive Turbopack's loader boundary.
  this.callback(null, out.code, JSON.parse(out.map.toString()));
}
