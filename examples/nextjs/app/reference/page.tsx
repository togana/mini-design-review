import Link from "next/link";
import { Reference } from "example-shared";

export default function ReferencePage() {
  return (
    <Reference
      url="http://localhost:3001/"
      selector="body > main > section > div:nth-of-type(1) > article:nth-of-type(1) > h3"
    >
      <h2>Next.js での表示</h2>
      <p>
        Server Components と Client Components
        のどちらにも位置が付き、コメントできます。
      </p>
      <ul className="states">
        <li>
          <Link href="/slow">読み込み中</Link>（loading.tsx）
        </li>
        <li>
          <Link href="/boom">エラー</Link>（error.tsx）
        </li>
        <li>
          <Link href="/missing">見つからない</Link>（not-found.tsx）
        </li>
      </ul>
    </Reference>
  );
}
