// A lease is scoped to one run and transferred once. Pending product profiles do not fetch video.
export function prepareReviewArrivalMedia({ owner, variant, document: doc = globalThis.document, ImageClass = globalThis.Image }) {
  if (!variant || variant.productRegistration !== 'verified') return null;
  const video = doc.createElement('video');
  video.muted = true; video.playsInline = true; video.loop = false; video.preload = 'auto';
  video.setAttribute('aria-hidden', 'true'); video.tabIndex = -1;
  video.src = variant.video; video.load();
  let disposed = false, transferred = false, postersReady = false;
  const images = [variant.start, variant.end].map(src => { const image = new ImageClass(); image.src = src; return image; });
  Promise.all(images.map(image => image.decode())).then(() => { if (!disposed) postersReady = true; }, () => {});
  return {
    owner, variant, video,
    get ready() { return !disposed && postersReady && video.readyState >= 2; },
    transfer(nextOwner) { if (disposed || transferred || nextOwner !== owner) return null; transferred = true; return this; },
    releaseOwner() { if (!transferred) this.dispose(); },
    dispose() {
      if (disposed) return;
      disposed = true; postersReady = false;
      video.pause(); video.removeAttribute('src'); video.load(); video.remove();
      images.forEach(image => { image.src = ''; });
    },
  };
}
