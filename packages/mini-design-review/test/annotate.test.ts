import { describe, expect, test } from "vitest";
import { SOURCE_ATTR, annotateJsx } from "../src/annotate.js";

const run = (
  source: string,
  filename = "/repo/src/App.tsx",
  sourcePath = "src/App.tsx",
) => annotateJsx(source, filename, { sourcePath });

describe("annotateJsx", () => {
  test("adds file:line:column right after the tag name", () => {
    const out = run(
      'export const A = () => (\n  <main className="a">\n    <h1>Hi</h1>\n  </main>\n);\n',
    );
    expect(out!.code).toMatch(
      /<main data-mdr-src="src\/App\.tsx:2:3" className="a">/,
    );
    expect(out!.code).toMatch(/<h1 data-mdr-src="src\/App\.tsx:3:5">Hi<\/h1>/);
  });

  test("leaves components, member expressions, namespaces and fragments alone", () => {
    const out = run(
      "const A = () => <><Foo /><UI.Card /><svg:rect /><this.x /><p>ok</p></>;",
    );
    expect(out!.code.match(new RegExp(SOURCE_ATTR, "g"))).toHaveLength(1);
    expect(out!.code).toMatch(/<p data-mdr-src=/);
  });

  test("skips elements without a box and keeps body", () => {
    const out = run(
      "const D = () => <html><head><title>t</title><meta /></head><body><script /><style /><div /></body></html>;",
    );
    const tagged = [...out!.code.matchAll(/<(\w+) data-mdr-src=/g)].map(
      (m) => m[1],
    );
    expect(tagged).toStrictEqual(["body", "div"]);
  });

  test("counts columns in UTF-16 units after non-ASCII text", () => {
    const out = run("const A = () => <p>日本語<b>太字</b></p>;");
    expect(out!.code).toMatch(/<b data-mdr-src="src\/App\.tsx:1:23">/);
  });

  test("does not annotate twice", () => {
    const once = run("const A = () => <p>a</p>;");
    expect(run(once!.code)).toBeNull();
  });

  test("handles TypeScript syntax in .tsx", () => {
    const out = run(
      "const id = <T,>(x: T): T => x;\nexport const A = ({ n }: { n: number }) => <p>{id(n) as number}</p>;",
    );
    expect(out!.code).toMatch(/<p data-mdr-src="src\/App\.tsx:2:44">/);
  });

  test("returns null when there is nothing to do", () => {
    expect(run("export const n = 1;")).toBeNull();
    expect(run("export const lt = (a: number, b: number) => a < b;")).toBe(
      null,
    );
    expect(run("const A = () => <Foo />;")).toBeNull();
    expect(
      run("const A = () => <p>;"),
      "syntax errors are left to the real compiler",
    ).toBeNull();
  });

  test("returns a source map that points at the real file", () => {
    const out = run("const A = () => <p>a</p>;");
    expect(out!.map.sources).toStrictEqual(["/repo/src/App.tsx"]);
    expect(out!.map.mappings.length).toBeGreaterThan(0);
  });

  test("escapes characters that would end the attribute", () => {
    const out = run(
      "const A = () => <p>a</p>;",
      "/repo/a.tsx",
      'we"ird/{x}.tsx',
    );
    expect(out!.code).toMatch(
      /data-mdr-src="we&#34;ird\/&#123;x&#125;\.tsx:1:17"/,
    );
  });
});
