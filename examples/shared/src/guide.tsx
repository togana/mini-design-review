import { Card } from "./card";

export function Guide() {
  return (
    <main>
      <h1>mini-design-review の使い方</h1>
      <p className="lead">
        このページは練習台を兼ねています。画面の下にあるツールバーが
        mini-design-review です。手順どおりに操作しながら読んでください。
      </p>

      <ol className="steps">
        <li>
          <h2>コメントモードに入る</h2>
          <p>
            <kbd>C</kbd>{" "}
            を押すか、ツールバーの左端のボタンを押します。もう一度押すか{" "}
            <kbd>Esc</kbd> で抜けます。
          </p>
        </li>
        <li>
          <h2>要素を選ぶ</h2>
          <p>
            マウスを動かすと要素に枠が付き、タグ名、大きさ、ソースの位置（
            <code>src/card.tsx:3</code>{" "}
            など）が出ます。コメントしたい要素をクリックします。
          </p>
        </li>
        <li>
          <h2>コメントを書く</h2>
          <p>
            入力して <kbd>⌘</kbd> または <kbd>Ctrl</kbd> + <kbd>Enter</kbd>{" "}
            で投稿します。要素に番号つきのピンが立ちます。
          </p>
        </li>
        <li>
          <h2>見直す</h2>
          <p>
            ピンをクリックすると、返信、編集、解決、削除ができます。<kbd>I</kbd>{" "}
            で一覧を開き、<kbd>J</kbd> と <kbd>K</kbd>{" "}
            で次と前のコメントへ移ります。
          </p>
        </li>
        <li>
          <h2>修正を頼む</h2>
          <p>
            <kbd>P</kbd>{" "}
            を押すと、未解決のコメントがソースの位置つきの文章としてコピーされます。そのままコーディングエージェントに貼り付けられます。
          </p>
        </li>
        <li>
          <h2>解決済みにする</h2>
          <p>
            直ったら、一覧の「報告を貼る」を押して、エージェントの報告を貼り付けます。直したと書かれたコメントに印が付くので、まとめて解決済みにできます。
          </p>
        </li>
      </ol>

      <section className="try">
        <h2>ここで試す</h2>
        <p className="note">下の部品は、コメントを付けるための見本です。</p>
        <div className="cards">
          <Card
            title="コンポーネントの中"
            body="この箱は card.tsx に書かれています。位置は、使う側ではなく書かれたファイルを指します。"
          />
          <Card
            title="同じ部品が並ぶとき"
            body="3 つの箱は同じ行から描かれます。ピンは、クリックしたその 1 つに付きます。"
          />
          <Card
            title="細かい要素"
            body="見出しだけ、本文だけ、のように小さな要素も選べます。"
          />
        </div>
        <div className="row">
          <button type="button" className="cta">
            見本のボタン
          </button>
          <p className="note">
            コメントモードの間は、クリックしてもボタンやリンクは反応しません。
          </p>
        </div>
        <div className="scroller">
          {Array.from({ length: 20 }, (_, i) => (
            <p key={i}>スクロールできる箱の {i + 1} 行目</p>
          ))}
        </div>
        <p className="note">
          スクロールできる箱の中にも付けられます。ピンは要素と一緒に動き、箱の外に出ると隠れます。
        </p>
      </section>
    </main>
  );
}
