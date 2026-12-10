/* global document, window, MutationObserver, getComputedStyle */
// Fixture-only observation of real product DOM. No clock, API or state mutation.
export function observeReviewArrival() {
  const output = document.createElement('script');
  output.type = 'application/json'; output.dataset.arrivalObservations = ''; output.textContent = '[]';
  document.body.appendChild(output);
  const records = [], seen = new Set(); let previousRoot;
  const observer = new MutationObserver(() => {
    const root = document.querySelector('[data-review-phase]');
    if (!root) return;
    if (root !== previousRoot) { previousRoot = root; seen.clear(); }
    const time = Number(root.dataset.reviewSceneTime || 0);
    const phase = root.dataset.reviewPhase;
    const milestone = phase === 'scene' ? [0, 1200, 2200, 2600, 2700, 3400, 4100].filter(value => time >= value).at(-1) : phase;
    const key = `${phase}:${milestone}`; if (seen.has(key)) return; seen.add(key);
    const surface = element => ({ opacity: getComputedStyle(element).opacity, inert: element.inert,
      mask: getComputedStyle(element).maskImage });
    records.push({ phase, time, milestone, strategy: root.dataset.reviewStrategy, reason: root.dataset.reviewReason,
      strategyReason: root.dataset.reviewStrategyReason,
      viewport: [window.innerWidth,window.innerHeight], dpr: window.devicePixelRatio,
      chrome: [...root.querySelectorAll('[data-review-chrome]')].map(element => ({ group: element.dataset.reviewChrome, ...surface(element) })),
      paper: [...root.querySelectorAll('[data-review-paper-content]')].map(surface),
      mirror: [...root.querySelectorAll('[data-review-mirror-content]')].map(surface),
      poses: [...root.querySelectorAll('[data-review-pose]')].map(element => ({ side: element.dataset.reviewPose,
        transform: getComputedStyle(element).transform, visibility: getComputedStyle(element).visibility })),
    });
    output.textContent = JSON.stringify(records.slice(-32));
  });
  observer.observe(document.getElementById('root'), { subtree:true, childList:true, attributes:true,
    attributeFilter:['data-review-phase','data-review-scene-time'] });
  window.addEventListener('pagehide', () => observer.disconnect(), { once:true });
}
