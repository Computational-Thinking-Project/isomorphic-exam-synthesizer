const modes = ['ai_generation', 'shuffle_only'];

// Per-account, per-target-session intent survives source confirmation and F5 in this tab.
// It is only a form default: persisted server config and an explicit teacher choice win.
export function reuseModeIntent(scope, sessionId, storage) {
  const key = `ext04:reuse-mode:${scope}:${sessionId}`;
  const getStorage = () => storage ?? globalThis.sessionStorage;
  return {
    read() {
      if (!scope || !sessionId) return null;
      const raw = getStorage()?.getItem(key);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (!modes.includes(value.generation_mode)) throw new Error('Invalid saved reuse mode');
      return value.generation_mode;
    },
    write(mode) {
      if (!scope || !sessionId || !modes.includes(mode)) throw new Error('Invalid reuse mode scope');
      getStorage().setItem(key, JSON.stringify({ generation_mode: mode }));
    },
    clear() { getStorage()?.removeItem(key); },
  };
}
