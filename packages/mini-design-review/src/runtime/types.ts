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

/** Where a thread is attached: the source position from the build, a structural selector as a fallback, and the clicked point inside the element. */
export interface ReviewAnchor {
  source: string | null;
  sourceDepth: number;
  sourceTag: string | null;
  sourceIndex: number;
  /** Source positions around `source`, nearest first: one for each change of file. */
  inside?: string[];
  selector: string;
  tag: string;
  id: string | null;
  text: string;
  role: string | null;
  label: string | null;
  offset: { x: number; y: number };
  page: { x: number; y: number };
  size: { w: number; h: number };
}

export interface ReviewThread {
  id: string;
  path: string;
  search?: string;
  title?: string;
  createdAt: number;
  resolvedAt: number | null;
  anchor: ReviewAnchor;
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
