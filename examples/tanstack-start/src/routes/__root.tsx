/// <reference types="vite/client" />
import * as React from "react";
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";
import appCss from "example-shared/app.css?url";
import "@togana/mini-design-review/client";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "mini-design-review × TanStack Start" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
  notFoundComponent: () => (
    <main>
      <h1>ページがありません</h1>
      <p className="lead">ルート全体の notFoundComponent です。</p>
    </main>
  ),
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <HeadContent />
      </head>
      <body>
        <header className="header">
          <strong>mini-design-review</strong>
          <Link to="/" activeOptions={{ exact: true }}>
            使い方
          </Link>
          <Link to="/reference">早見表</Link>
          <span className="badge">TanStack Start</span>
        </header>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
