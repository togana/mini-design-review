// Comments live in this browser only: one localStorage entry per origin.
// Anything with the same three methods (load / save / subscribe) can replace
// it, for example a store backed by an API.
const DEFAULT_KEY = "mini-design-review:v1";

/**
 * @param {{ key?: string, storage?: Pick<Storage, "getItem" | "setItem"> }} [options]
 */
export function createLocalStore({
  key = DEFAULT_KEY,
  storage = globalThis.localStorage,
} = {}) {
  // localStorage can throw (blocked storage, sandboxed frames); the UI then
  // keeps working for the lifetime of the page.
  const memory = new Map();
  const get = (k) => {
    try {
      return storage.getItem(k);
    } catch {
      return memory.get(k) ?? null;
    }
  };
  const set = (k, v) => {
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
      const onStorage = (e) => {
        if (e.key === key) callback();
      };
      globalThis.addEventListener?.("storage", onStorage);
      return () => globalThis.removeEventListener?.("storage", onStorage);
    },
  };
}
