import {
  type ErrorComponentProps,
  createFileRoute,
} from "@tanstack/react-router";

export const Route = createFileRoute("/boom")({
  loader: () => {
    throw new Error("boom");
  },
  component: () => <p>never shown</p>,
  errorComponent: BoomError,
  pendingComponent: () => <p className="lead">読み込み中…</p>,
});

function BoomError({ error }: ErrorComponentProps) {
  const { message } = error as Error;
  return (
    <main>
      <h1>エラーが起きました</h1>
      <p className="lead">このルートの errorComponent です（{message}）。</p>
    </main>
  );
}
