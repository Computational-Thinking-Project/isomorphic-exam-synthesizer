// A lease is scoped to one run and transferred once. Pending product profiles do not fetch video.
export function prepareReviewArrivalMedia({ owner, variant, document: doc = globalThis.document, ImageClass = globalThis.Image }) {
  if (!variant || variant.productRegistration !== 'verified') return null;
  let video;
  try { video = doc.createElement('video'); } catch { return null; }
  let disposed = false, transferred = false, postersReady = false;
  const images = [];
  const lease = {
    owner, variant, video,
    get ready() { return !disposed && postersReady && video.readyState >= 2; },
    transfer(nextOwner) { if (disposed || transferred || nextOwner !== owner) return null; transferred = true; return this; },
    releaseOwner() { if (!transferred) this.dispose(); },
    dispose() {
      if (disposed) return;
      disposed = true; postersReady = false;
      for (const release of [() => video.pause(), () => video.removeAttribute('src'), () => video.load(), () => video.remove()]) {
        try { release(); } catch { /* Continue releasing after a decoder exception. */ }
      }
      images.forEach(image => { image.src = ''; });
    },
  };
  try {
    video.muted = true; video.playsInline = true; video.loop = false; video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true'); video.tabIndex = -1;
    video.src = variant.video; video.load();
    for (const src of [variant.start, variant.end]) { const image = new ImageClass(); images.push(image); image.src = src; }
    Promise.all(images.map(image => Promise.resolve().then(() => image.decode())))
      .then(() => { if (!disposed) postersReady = true; }, () => {});
    return lease;
  } catch { lease.dispose(); return null; }
}
