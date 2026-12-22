"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Header() {
  const path = usePathname();
  const current = (to: string) => (path === to ? "page" : undefined);
  return (
    <header className="header">
      <strong>mini-design-review</strong>
      <Link href="/" aria-current={current("/")}>
        使い方
      </Link>
      <Link href="/reference" aria-current={current("/reference")}>
        早見表
      </Link>
      <span className="badge">Next.js</span>
    </header>
  );
}
