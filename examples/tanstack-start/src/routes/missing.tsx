import { createFileRoute, notFound } from "@tanstack/react-router";

// The loader reports "not found", so this route shows its notFoundComponent.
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
