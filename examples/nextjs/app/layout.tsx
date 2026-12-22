import type { Metadata } from "next";
import type { ReactNode } from "react";
import "example-shared/app.css";
import { Header } from "./header";

export const metadata: Metadata = {
  title: "mini-design-review × Next.js",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <Header />
        {children}
      </body>
    </html>
  );
}
