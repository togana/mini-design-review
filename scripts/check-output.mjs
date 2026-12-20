// Lists every source attribute found in the built chunks of an example.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const walk = (d) =>
  readdirSync(d).flatMap((f) =>
    statSync(path.join(d, f)).isDirectory()
      ? walk(path.join(d, f))
      : [path.join(d, f)],
  );
for (const file of walk(dir).filter((f) => /\.(js|mjs|html)$/.test(f))) {
  const text = readFileSync(file, "utf8");
  const found = [...text.matchAll(/"data-mdr-src":\s*[`"]([^`"]+)[`"]/g)].map(
    (m) => m[1],
  );
  const runtime = /mini-design-review\.runtime/.test(text);
  if (found.length || runtime)
    console.log(
      path.relative(dir, file),
      runtime ? "[runtime]" : "",
      JSON.stringify(found),
    );
}
