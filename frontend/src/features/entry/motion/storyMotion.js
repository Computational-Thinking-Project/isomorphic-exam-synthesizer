import gsap from 'gsap';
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
      backgroundSize: '0% 100%', borderBottomColor: 'transparent', duration: 0.24, stagger: timing.stagger,
    }, 0.56)
    .from(variant.lastElementChild, { opacity: 0, y: 6, duration: 0.2 }, 0.8);
}

export function storyMotion(root) {
  comparePapers(root);
}
