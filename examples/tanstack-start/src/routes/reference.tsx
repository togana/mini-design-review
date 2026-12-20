import { Link, createFileRoute } from "@tanstack/react-router";
import { Reference } from "example-shared";

export const Route = createFileRoute("/reference")({
  component: ReferencePage,
});

function ReferencePage() {
  return (
    <Reference
      url="http://localhost:3000/"
      selector="body > main > section > div:nth-of-type(1) > article:nth-of-type(1) > h3"
    >
      <h2>TanStack Start での表示</h2>
      <p>ルートの状態ごとのコンポーネントにも位置が付き、コメントできます。</p>
      <ul className="states">
        <li>
          <Link to="/slow">読み込み中</Link>（pendingComponent）
        </li>
        <li>
          <Link to="/boom">エラー</Link>（errorComponent）
        </li>
        <li>
          <Link to="/missing">見つからない</Link>（notFoundComponent）
        </li>
      </ul>
    </Reference>
  );
}
