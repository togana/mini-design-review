export interface ReviewComment {
  id: string;
  text: string;
  createdAt: number;
  editedAt?: number;
}

/** What the page was viewed with when the thread was started. */
export interface ReviewEnv {
  browser: string | null;
  os: string | null;
  ua: string;
  dpr: number;
  scheme: "dark" | "light";
}

export interface ReviewThread {
  id: string;
  path: string;
  search?: string;
  title?: string;
  createdAt: number;
  resolvedAt: number | null;
  anchor: {
    source: string | null;
    sourceDepth: number;
    sourceTag: string | null;
    sourceIndex: number;
    selector: string;
    tag: string;
    id: string | null;
    text: string;
    role: string | null;
    label: string | null;
    offset: { x: number; y: number };
    page: { x: number; y: number };
    size: { w: number; h: number };
  };
  viewport?: { w: number; h: number };
  env?: ReviewEnv;
  comments: ReviewComment[];
}

/** Where comments are kept. The default keeps them in localStorage. */
export interface ReviewStore {
  load(): ReviewThread[];
  save(threads: ReviewThread[]): void;
  subscribe(callback: () => void): () => void;
}

export interface ReviewApp {
  mount(): void;
  destroy(): void;
  setMode(mode: "idle" | "comment"): void;
  exportPrompt(scope?: "page" | "all"): { count: number; text: string };
  threads(): ReviewThread[];
}

export interface StartOptions {
  store?: ReviewStore;
  storageKey?: string;
  /** Single-key shortcuts (C, I, H, P, J, K). Defaults to true. Esc always works. */
  shortcuts?: boolean;
}

export declare function start(options?: StartOptions): ReviewApp | null;
export declare function createLocalStore(options?: {
  key?: string;
  storage?: Pick<Storage, "getItem" | "setItem">;
}): ReviewStore;
export declare function buildPrompt(
  threads: ReviewThread[],
  options?: { origin?: string },
): string;
export declare function describeUserAgent(ua: string | null | undefined): {
  browser: string | null;
  os: string | null;
};
export declare function readEnv(win: Window): ReviewEnv;
