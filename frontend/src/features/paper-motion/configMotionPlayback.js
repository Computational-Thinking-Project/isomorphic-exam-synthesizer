import { CONFIG_END_FRAME } from './configMotionLayout.js';

async function decodeBitmap(url, signal, { poster } = {}) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error('Config frame request failed');
  const bitmap = await createImageBitmap(
    await response.blob(),
    poster ? {} : { resizeWidth: 960, resizeHeight: 540, resizeQuality: 'high' },
  );
  if (signal.aborted) {
    bitmap.close();
    throw Error('Cancelled config decode');
  }
  return bitmap;
}

function releaseImage(image) {
  if (!image) return;
  if (typeof image.close === 'function') image.close();
  else {
    image.onload = image.onerror = null;
    image.src = '';
  }
}

export function createConfigCache(
  urls,
  {
    capacity = 2,
    concurrency = 2,
    Image: ImageType = globalThis.Image,
    decodeFrame = typeof globalThis.createImageBitmap === 'function' ? decodeBitmap : null,
    onChange = () => {},
    onStats = () => {},
  } = {},
) {
  const entries = new Map();
  let wanted = [];
  let stopped = false;
  let failed = false;
  let pending = 0;
  let peak = 0;

  const stats = () => {
    peak = Math.max(peak, entries.size);
    onStats({
      live: entries.size,
      pending,
      peak,
      capacity,
      failed,
      decoder: decodeFrame ? 'bitmap' : 'image',
    });
  };

  const release = (url, entry) => {
    if (entries.get(url) !== entry) return;
    entry.cancelled = true;
    if (entry.pending) { entry.pending = false; pending -= 1; }
    entry.cancel?.();
    releaseImage(entry.image);
    entries.delete(url);
  };

  const pump = () => {
    if (stopped) return;
    for (const [url, entry] of entries) {
      if (!wanted.includes(url)) release(url, entry);
    }
    if (failed) {
      stats();
      return;
    }
    for (const url of wanted) {
      if (entries.has(url)) continue;
      if (pending >= concurrency || entries.size >= capacity) break;
      if (!url) {
        failed = true;
        onChange();
        break;
      }
      const entry = { image: null, ready: false, pending: true, cancelled: false };
      entries.set(url, entry);
      pending += 1;

      let loaded;
      if (decodeFrame) {
        const abort = new AbortController();
        entry.cancel = () => abort.abort();
        loaded = Promise.resolve().then(() =>
          decodeFrame(url, abort.signal, { poster: url === urls[0] || url === urls[CONFIG_END_FRAME] }),
        );
      } else if (typeof ImageType === 'function') {
        const image = new ImageType();
        entry.image = image;
        image.decoding = 'async';
        loaded = typeof image.decode === 'function'
          ? ((image.src = url), Promise.resolve().then(() => image.decode()).then(() => image))
          : new Promise((resolve, reject) => {
              image.onload = () => resolve(image);
              image.onerror = reject;
              image.src = url;
            });
      } else {
        loaded = Promise.reject(Error('Image decoder unavailable'));
      }

      loaded.then(
        (image) => {
          if (stopped || entry.cancelled || entries.get(url) !== entry) {
            releaseImage(image);
            return;
          }
          if (entry.pending) { entry.pending = false; pending -= 1; }
          entry.image = image;
          entry.ready = true;
          if (!wanted.includes(url)) release(url, entry);
          stats();
          onChange();
          pump();
        },
        () => {
          if (stopped || entry.cancelled || entries.get(url) !== entry) return;
          if (entry.pending) { entry.pending = false; pending -= 1; }
          const required = wanted.includes(url);
          release(url, entry);
          if (required) failed = true;
          stats();
          onChange();
          pump();
        },
      );
    }
    stats();
  };

  return {
    retain(indices) {
      if (stopped) return;
      wanted = [...new Set(indices.map((i) => urls[i]).filter(Boolean))].slice(0, capacity);
      pump();
    },
    get(slot) {
      const entry = entries.get(urls[slot]);
      return entry?.ready ? entry.image : null;
    },
    get failed() {
      return failed;
    },
    get size() {
      return entries.size;
    },
    dispose() {
      if (stopped) return;
      stopped = true;
      wanted = [];
      for (const [url, entry] of entries) release(url, entry);
      stats();
    },
  };
}
