import type { ReviewStore } from "./types.js";

const DEFAULT_KEY = "mini-design-review:v1";

// The getter itself throws in a sandboxed frame without allow-same-origin.
function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createLocalStore({
  key = DEFAULT_KEY,
  storage: given,
}: {
  key?: string;
  storage?: Pick<Storage, "getItem" | "setItem">;
} = {}): ReviewStore {
  const storage = given ?? defaultStorage();
  const memory = new Map<string, string>();
  const get = (k: string) => {
    try {
      if (storage) return storage.getItem(k);
    } catch {}
    return memory.get(k) ?? null;
  };
  const set = (k: string, v: string) => {
    memory.set(k, v);
    try {
      storage?.setItem(k, v);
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
    subscribe(callback) {
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) callback();
      };
      globalThis.addEventListener?.("storage", onStorage);
      return () => globalThis.removeEventListener?.("storage", onStorage);
    },
  };
}
