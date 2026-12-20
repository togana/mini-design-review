export declare const SOURCE_ATTR: "data-mdr-src";
export declare function annotateJsx(
  source: string,
  filename: string,
  options?: { sourcePath?: string },
): { code: string; map: import("magic-string").SourceMap } | null;
