import "@testing-library/jest-dom";

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();

  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.has(String(key)) ? values.get(String(key)) ?? null : null;
    },
    key(index: number) {
      return Array.from(values.keys())[index] ?? null;
    },
    removeItem(key: string) {
      values.delete(String(key));
    },
    setItem(key: string, value: string) {
      values.set(String(key), String(value));
    },
  };
}

function installTestStorage(name: "localStorage" | "sessionStorage") {
  // Node 22+ exposes global Web Storage getters that resolve to `undefined`
  // unless --localstorage-file is provided. Those getters shadow jsdom's
  // implementations, so tests would otherwise see `localStorage` as undefined.
  // Always install a deterministic in-memory storage instead of reading the
  // getter (which also logs an ExperimentalWarning on every test worker).
  const storage = createMemoryStorage();
  Object.defineProperty(globalThis, name, {
    value: storage,
    configurable: true,
    writable: true,
  });

  if (typeof window !== "undefined" && (window as unknown) !== globalThis) {
    Object.defineProperty(window, name, {
      value: storage,
      configurable: true,
      writable: true,
    });
  }
}

installTestStorage("localStorage");
installTestStorage("sessionStorage");

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};
