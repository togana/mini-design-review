import type { ReactNode } from "react";

// Checked against buildPrompt() by packages/mini-design-review/test/reference.test.ts.
const sample = (
  url: string,
  selector: string,
) => `# デザインレビューのフィードバック (1 件)

## 1. <h3> on ${new URL(url).pathname}

> 見出しをもう少し大きくしたい

- id: mdr-mjq2k0x7a1b2c3
- file: examples/shared/src/card.tsx:4:7
- inside: examples/shared/src/guide.tsx:62:9
- url: ${url}
- selector: ${JSON.stringify(selector)}
- text: "コンポーネントの中"
- size: 197x24
- viewport: 1024x768
- pixel-ratio: 2
- color-scheme: light
- browser: Chrome 143 on macOS`;

export function Reference({
  url,
  selector,
  children,
}: {
  url: string;
  selector: string;
  children?: ReactNode;
}) {
  return (
    <main>
      <h1>早見表</h1>
      <p className="lead">
        キー操作と、コピーされる文章の形です。このページにもコメントを付けてから、一覧の「すべて」を開いてみてください。別のページのコメントへ移動できます。
      </p>

      <h2>キー操作</h2>
      <table className="keys">
        <tbody>
          <tr>
            <th scope="row">
              <kbd>C</kbd>
            </th>
            <td>コメントモードに入る、抜ける</td>
          </tr>
          <tr>
            <th scope="row">
              <kbd>I</kbd>
            </th>
            <td>一覧を開く、閉じる</td>
          </tr>
          <tr>
            <th scope="row">
              <kbd>J</kbd> <kbd>K</kbd>
            </th>
            <td>このページの未解決のコメントを、次、前へ順に開く</td>
          </tr>
          <tr>
            <th scope="row">
              <kbd>H</kbd>
            </th>
            <td>ピンを隠す、出す</td>
          </tr>
          <tr>
            <th scope="row">
              <kbd>P</kbd>
            </th>
            <td>未解決のコメントをプロンプトとしてコピーする</td>
          </tr>
          <tr>
            <th scope="row">
              <kbd>⌘</kbd> / <kbd>Ctrl</kbd> + <kbd>Enter</kbd>
            </th>
            <td>投稿、返信、編集の保存</td>
          </tr>
          <tr>
            <th scope="row">
              <kbd>Esc</kbd>
            </th>
            <td>
              開いているコメント、コメントモード、報告を貼る画面、一覧の順に閉じる
            </td>
          </tr>
        </tbody>
      </table>
      <p className="note">
        1 文字のキーは、入力欄で文字を打っている間は反応しません。
      </p>

      <h2>コピーされる文章</h2>
      <pre className="sample">{sample(url, selector)}</pre>
      <p className="note">
        <code>id</code>{" "}
        はコメントごとの名前で、エージェントとのやりとりで項目を指すのに使います。一覧の「報告を貼る」も、この名前でコメントを探します。
        <code>file</code>{" "}
        はビルドのときに付けたソースの位置で、リポジトリのルートからのパスです。
        <code>inside</code>{" "}
        はその外側の要素の位置で、共通の部品をどこで使っているかが分かります。
        <code>selector</code> や <code>text</code>{" "}
        はページから読み取った参考情報です。
        <code>viewport</code>{" "}
        から下は、コメントを書いたときの画面の大きさ、ピクセル比、配色、ブラウザです。
      </p>

      <h2>コメントの保存先</h2>
      <p>
        コメントはこのブラウザの中だけに保存されます。ほかの人には共有されません。
      </p>
      {children}
    </main>
  );
}
