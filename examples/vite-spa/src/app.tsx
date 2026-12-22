import { type ReactNode, useEffect, useState } from "react";
import { Guide, Reference } from "example-shared";

// デモはサイトの下の階層（/mini-design-review/）に置くので、パスはビルドの base から作る
const HOME = import.meta.env.BASE_URL;
const REFERENCE = `${HOME}reference`;

function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = (to: string) => {
    history.pushState(null, "", to);
    setPath(to);
    window.scrollTo(0, 0);
  };
  return [path, go] as const;
}

export function App() {
  const [path, go] = usePath();
  const link = (to: string, label: ReactNode) => (
    <a
      href={to}
      aria-current={path === to ? "page" : undefined}
      onClick={(event) => {
        event.preventDefault();
        go(to);
      }}
    >
      {label}
    </a>
  );
  return (
    <>
      <header className="header">
        <strong>mini-design-review</strong>
        {link(HOME, "使い方")}
        {link(REFERENCE, "早見表")}
        <span className="badge">Vite SPA</span>
      </header>
      {path === REFERENCE ? (
        <Reference
          url={location.origin + HOME}
          selector="body > div > main > section > div:nth-of-type(1) > article:nth-of-type(1) > h3"
        />
      ) : (
        <Guide />
      )}
    </>
  );
}
