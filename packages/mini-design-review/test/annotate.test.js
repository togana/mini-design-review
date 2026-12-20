import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SOURCE_ATTR, annotateJsx } from "../annotate.js";

const run = (
  source,
  filename = "/repo/src/App.tsx",
  sourcePath = "src/App.tsx",
) => annotateJsx(source, filename, { sourcePath });

describe("annotateJsx", () => {
  test("adds file:line:column right after the tag name", () => {
    const out = run(
      'export const A = () => (\n  <main className="a">\n    <h1>Hi</h1>\n  </main>\n);\n',
    );
    assert.match(
      out.code,
      /<main data-mdr-src="src\/App\.tsx:2:3" className="a">/,
    );
    assert.match(out.code, /<h1 data-mdr-src="src\/App\.tsx:3:5">Hi<\/h1>/);
  });

  test("leaves components, member expressions, namespaces and fragments alone", () => {
    const out = run(
      "const A = () => <><Foo /><UI.Card /><svg:rect /><this.x /><p>ok</p></>;",
    );
    assert.equal(out.code.match(new RegExp(SOURCE_ATTR, "g")).length, 1);
    assert.match(out.code, /<p data-mdr-src=/);
  });

  test("skips elements without a box and keeps body", () => {
    const out = run(
      "const D = () => <html><head><title>t</title><meta /></head><body><script /><style /><div /></body></html>;",
    );
    const tagged = [...out.code.matchAll(/<(\w+) data-mdr-src=/g)].map(
      (m) => m[1],
    );
    assert.deepEqual(tagged, ["body", "div"]);
  });

  test("counts columns in UTF-16 units after non-ASCII text", () => {
    const out = run("const A = () => <p>日本語<b>太字</b></p>;");
    assert.match(out.code, /<b data-mdr-src="src\/App\.tsx:1:23">/);
  });

  test("does not annotate twice", () => {
    const once = run("const A = () => <p>a</p>;");
    assert.equal(run(once.code), null);
  });

  test("handles TypeScript syntax in .tsx", () => {
    const out = run(
      "const id = <T,>(x: T): T => x;\nexport const A = ({ n }: { n: number }) => <p>{id(n) as number}</p>;",
    );
    assert.match(out.code, /<p data-mdr-src="src\/App\.tsx:2:44">/);
  });

  test("returns null when there is nothing to do", () => {
    assert.equal(run("export const n = 1;"), null);
    assert.equal(
      run("export const lt = (a: number, b: number) => a < b;"),
      null,
    );
    assert.equal(run("const A = () => <Foo />;"), null);
    assert.equal(
      run("const A = () => <p>;"),
      null,
      "syntax errors are left to the real compiler",
    );
  });

  test("returns a source map that points at the real file", () => {
    const out = run("const A = () => <p>a</p>;");
    assert.deepEqual(out.map.sources, ["/repo/src/App.tsx"]);
    assert.ok(out.map.mappings.length > 0);
  });

  test("escapes characters that would end the attribute", () => {
    const out = run(
      "const A = () => <p>a</p>;",
      "/repo/a.tsx",
      'we"ird/{x}.tsx',
    );
    assert.match(
      out.code,
      /data-mdr-src="we&#34;ird\/&#123;x&#125;\.tsx:1:17"/,
    );
  });
});
