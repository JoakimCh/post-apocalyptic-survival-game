// Storage belongs to the origin, so this page gives reused game modules a namespace.
const prefix = 'wasteland-exp-webgpu:';

export function isolateStorage(name) {
  let source;
  try {
    source = window[name];
  } catch {
    // A browser can block storage entirely. Keep settings for this page session.
  }
  const memory = new Map();
  const storage = source ? {
    getItem: key => source.getItem(prefix + key),
    setItem: (key, value) => source.setItem(prefix + key, value),
    removeItem: key => source.removeItem(prefix + key),
  } : {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key),
  };
  Object.defineProperty(window, name, { configurable: true, value: storage });
}
