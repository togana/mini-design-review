import { createFileRoute, notFound } from "@tanstack/react-router";

export const Route = createFileRoute("/missing")({
  loader: () => {
    throw notFound();
  },
  component: () => <p>never shown</p>,
  notFoundComponent: () => (
    <main>
      <h1>見つかりません</h1>
      <p className="lead">このルートの notFoundComponent です。</p>
    </main>
  ),
});
