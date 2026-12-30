import gsap from 'gsap';
import { sectionDepthMotion } from './sectionDepthMotion.js';
import { timing } from './useLandingMotion.js';

function comparePapers(root) {
  const pair = root.querySelector('.s00-example-pair');
  const original = pair.firstElementChild;
  const variant = pair.lastElementChild;
  const equation = variant.querySelector('.s00-example-equation');
  const reveal = gsap.timeline({
    defaults: { ease: 'power2.out' },
    scrollTrigger: {
      trigger: pair, start: 'top 96%', end: 'top 51%',
      scrub: true, invalidateOnRefresh: true,
    },
  });
  reveal.from(original, { xPercent: 40, rotation: 0, duration: 0.55 }, 0)
    .from(variant, { xPercent: -40, rotation: -4, duration: 0.55 }, 0)
    .from(equation, { clipPath: 'inset(0 100% 0 0)', duration: 0.32 }, 0.32)
    .from(equation.querySelectorAll('strong'), {
      backgroundSize: '0% 100%', borderBottomColor: 'transparent', y: 4, duration: 0.28, stagger: timing.stagger,
    }, 0.56)
    .from(variant.lastElementChild, { opacity: 0, y: 6, duration: 0.2 }, 0.8);
}

function revealOnce(trigger) {
  return gsap.timeline({
    defaults: { ease: 'power3.out', duration: timing.reveal },
    scrollTrigger: { trigger, start: 'top 87%', once: true, fastScrollEnd: true },
  });
}

function drawPath(timeline, path, at, duration) {
  const length = path.getTotalLength();
  timeline.fromTo(path, { strokeDasharray: length, strokeDashoffset: length },
    { strokeDashoffset: 0, duration, ease: 'none', clearProps: 'strokeDasharray,strokeDashoffset' }, at);
}

function showProcess(root) {
  const stage = root.querySelector('.s00-trajectory-stage');
  const timeline = revealOnce(stage);
  drawPath(timeline, stage.querySelector('.s00-bp-flow'), 0.12, 0.93);
  timeline.from('.s00-stagger-sculpture', { opacity: 0, y: 20, scale: 0.9, stagger: 0.31 }, 0)
    .from('.s00-prism-plate', { rotation: 0, x: 0, y: 0, stagger: 0.06 }, 0.36);
  drawPath(timeline, stage.querySelector('.s00-ring-svg path'), 0.66, 0.36);
  drawPath(timeline, stage.querySelector('.s00-bp-loop'), 1.12, 0.4);
  timeline.from('.s00-bp-arrow, .s00-bp-label', { opacity: 0 }, 1.24);
}

function showReview(root) {
  const sheet = root.querySelector('.s00-review-sample');
  const timeline = revealOnce(sheet);
  timeline.from(sheet, { y: 26, rotation: -1.5, opacity: 0.35 }, 0)
    .from('.s00-review-sample-columns > div', { opacity: 0, x: -12, stagger: 0.16 }, 0.1)
    .from('.s00-review-sample-columns > div + div .s00-example-equation',
      { color: '#342418', duration: 0.32 }, 0.42)
    .from('.s00-review-solution', { opacity: 0, y: 8 }, 0.5);
  drawPath(timeline, sheet.querySelector('.s00-review-sample-actions svg path'), 0.8, 0.26);
}

export function storyMotion(root, ScrollTrigger) {
  sectionDepthMotion(root);
  comparePapers(root);
  showProcess(root);
  showReview(root);
  const closing = root.querySelector('#s00-final-cta');
  revealOnce(closing)
    .from('.s00-finished-paper', {
      x: (index) => index ? 50 : -50, y: 90,
      rotation: (index) => index ? 26 : -26,
      stagger: timing.stagger, duration: 0.68,
    }, 0)
    .from('.s00-final-heading', { opacity: 0.3, y: 14 }, 0.14)
    .from('.s00-final-actions', { y: 8, duration: 0.32 }, 0.36);
  const faq = root.querySelector('.s00-faq-ledger');
  revealOnce(faq).from('.s00-faq-row', { y: 10, opacity: 0.5, stagger: 0.06 });
  if (!globalThis.ResizeObserver) return;
  let timer;
  const observer = new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => ScrollTrigger.refresh(), 90);
  });
  observer.observe(faq);
  return () => {
    clearTimeout(timer);
    observer.disconnect();
  };
}
