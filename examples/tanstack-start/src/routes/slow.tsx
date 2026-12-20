import { createFileRoute } from "@tanstack/react-router";

// The loader takes a while, so navigating here from another page shows the
// pendingComponent first.
export const Route = createFileRoute("/slow")({
  loader: async () => {
    await new Promise((resolve) => setTimeout(resolve, 6000));
    return null;
  },
  pendingMs: 0,
  pendingComponent: SlowPending,
  component: SlowPage,
});

function SlowPending() {
  return (
    <main>
      <h1>読み込み中…</h1>
      <p className="lead">このルートの pendingComponent です。</p>
    </main>
  );
}

function SlowPage() {
  return (
    <main>
      <h1>読み込みが終わりました</h1>
      <p className="lead">このルートの component です。</p>
    </main>
  );
}
