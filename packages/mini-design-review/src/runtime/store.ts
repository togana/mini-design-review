// Comments live in this browser only: one localStorage entry per origin.
// Anything with the same three methods (load / save / subscribe) can replace
// it, for example a store backed by an API.
import type { ReviewStore } from "./types.js";

const DEFAULT_KEY = "mini-design-review:v1";

export function createLocalStore({
  key = DEFAULT_KEY,
  storage = globalThis.localStorage,
}: {
  key?: string;
  storage?: Pick<Storage, "getItem" | "setItem">;
} = {}): ReviewStore {
  // localStorage can throw (blocked storage, sandboxed frames); the UI then
  // keeps working for the lifetime of the page.
  const memory = new Map<string, string>();
  const get = (k: string) => {
    try {
      return storage.getItem(k);
    } catch {
      return memory.get(k) ?? null;
    }
  };
  const set = (k: string, v: string) => {
    memory.set(k, v);
    try {
      storage.setItem(k, v);
    } catch {}
  };

  return {
    load() {
      try {
        const list = JSON.parse(get(key) ?? "[]");
        return Array.isArray(list)
          ? list.filter(
              (t) => t && typeof t.id === "string" && Array.isArray(t.comments),
            )
          : [];
      } catch {
        return [];
      }
    },
    save(threads) {
      set(key, JSON.stringify(threads));
    },
    // Other tabs on the same origin.
    subscribe(callback) {
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) callback();
      };
      globalThis.addEventListener?.("storage", onStorage);
      return () => globalThis.removeEventListener?.("storage", onStorage);
    },
  };
}
