import { connection } from "next/server";

export default async function SlowPage() {
  // Rendered per request, so the build does not wait for it and the browser
  // gets the loading state.
  await connection();
  await new Promise((resolve) => setTimeout(resolve, 6000));
  return (
    <main>
      <h1>読み込みが終わりました</h1>
      <p className="lead">このルートの page.tsx です。</p>
    </main>
  );
}
