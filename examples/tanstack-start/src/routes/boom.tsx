import {
  type ErrorComponentProps,
  createFileRoute,
} from "@tanstack/react-router";

// The loader always fails, so this route shows its errorComponent.
export const Route = createFileRoute("/boom")({
  loader: () => {
    throw new Error("boom");
  },
  component: () => <p>never shown</p>,
  errorComponent: BoomError,
  pendingComponent: () => <p className="lead">読み込み中…</p>,
});

function BoomError({ error }: ErrorComponentProps) {
  // The router types `error` as unknown; this loader only throws an Error.
  const { message } = error as Error;
  return (
    <main>
      <h1>エラーが起きました</h1>
      <p className="lead">このルートの errorComponent です（{message}）。</p>
    </main>
  );
}
