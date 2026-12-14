import gsap from 'gsap';

export function heroMotion(host) {
  const stage = host.querySelector('.entry-stage');
  const paper = host.querySelector('.entry-paper');
  if (!stage || !paper) return;
  const depth = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: stage, start: 'top 77px', end: 'bottom top', scrub: true },
  });
  depth.to(paper, { y: -10 }, 0)
    .to('.epa-back--far', { y: '+=36', rotation: '+=3' }, 0)
    .to('.epa-back--near', { y: '+=22', rotation: '-=2' }, 0)
    .to('.entry-ambient', { y: 20 }, 0)
    .to('.s00-scroll-cue', { opacity: 0, duration: 0.12 }, 0);
}
