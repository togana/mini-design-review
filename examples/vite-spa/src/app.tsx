import { type ReactNode, useEffect, useState } from "react";
import { Guide, Reference } from "example-shared";

// A two-page app on history.pushState, to exercise client-side navigation.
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
        {link("/", "使い方")}
        {link("/reference", "早見表")}
        <span className="badge">Vite SPA</span>
      </header>
      {path === "/reference" ? (
        <Reference
          url="http://localhost:5173/"
          selector="body > div > main > section > div:nth-of-type(1) > article:nth-of-type(1) > h3"
        />
      ) : (
        <Guide />
      )}
    </>
  );
}
