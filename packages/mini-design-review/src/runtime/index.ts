// The comment UI. Started by `import "mini-design-review/client"` when the
// Vite plugin is enabled, or by calling start() yourself.
import { createLocalStore } from "./store.js";
import type { ReviewApp, StartOptions } from "./types.js";
import { createApp } from "./ui.js";

export { describeUserAgent, readEnv } from "./env.js";
export type { EnvSource } from "./env.js";
export { buildPrompt } from "./prompt.js";
export { createLocalStore } from "./store.js";
export type * from "./types.js";

const RUNNING = Symbol.for("mini-design-review.runtime");
type RunningWindow = Window & { [RUNNING]?: ReviewApp };

/**
 * Starts the UI once per page; later calls return the running instance.
 * It mounts after the page has loaded and never touches the app's own
 * elements, so it does not disturb hydration.
 */
export function start(options: StartOptions = {}): ReviewApp | null {
  if (typeof window === "undefined") return null;
  if ((window as RunningWindow)[RUNNING])
    return (window as RunningWindow)[RUNNING]!;
  const {
    store = createLocalStore({ key: options.storageKey ?? undefined }),
    shortcuts,
  } = options;
  const app = createApp({ store, shortcuts });
  (window as RunningWindow)[RUNNING] = app;
  const mount = () => setTimeout(() => app.mount(), 0);
  if (document.readyState === "complete") mount();
  else window.addEventListener("load", mount, { once: true });
  return app;
}
