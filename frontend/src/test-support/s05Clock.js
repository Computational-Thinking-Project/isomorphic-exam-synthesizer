import { act } from 'react';

// A deterministic monotonic clock for the presentation/route regression tests.
export function installS05Clock() {
  const originals = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, performance: globalThis.performance };
  const jobs = new Map();
  let now = 0, sequence = 0;
  globalThis.performance = { now: () => now };
  globalThis.setTimeout = (callback, delay = 0) => {
    const id = ++sequence; jobs.set(id, { at: now + delay, callback }); return id;
  };
  globalThis.clearTimeout = id => jobs.delete(id);
  return {
    get pending() { return jobs.size; },
    async advance(duration) {
      const end = now + duration;
      for (;;) {
        const next = [...jobs].filter(([, value]) => value.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; jobs.delete(next[0]);
        await act(async () => next[1].callback());
      }
      now = end;
      await act(async () => {});
    },
    restore() { Object.assign(globalThis, originals); },
  };
}
