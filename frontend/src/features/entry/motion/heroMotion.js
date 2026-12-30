import gsap from 'gsap';

export function heroMotion(host) {
  const stage = host.querySelector('.entry-stage');
  const paper = host.querySelector('.entry-paper');
  if (!stage || !paper) return undefined;

  if (host.dataset.heroEntered !== 'true' && !host.hasAttribute('data-login-open')) {
    host.dataset.heroEntered = 'true';
    const entranceTargets = [
      host.querySelector('.entry-headline-top'),
      host.querySelector('.entry-headline-bottom'),
      host.querySelector('.entry-story p'),
      host.querySelector('.entry-actions'),
      paper,
    ].filter(Boolean);
    if (entranceTargets.length) {
      gsap.fromTo(
        entranceTargets,
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.44,
          stagger: 0.07,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        },
      );
    }
  }

  const depth = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: stage, start: 'top 77px', end: 'bottom top', scrub: true },
  });
  depth.to(paper, { y: -10 }, 0)
    .to('.epa-back--far', { y: '+=36', rotation: '+=3' }, 0)
    .to('.epa-back--near', { y: '+=22', rotation: '-=2' }, 0)
    .to('.entry-ambient', { y: 20 }, 0)
    .to('.s00-scroll-cue', { opacity: 0, duration: 0.12 }, 0);

  const epaStage = paper.querySelector('.epa-stage');
  if (!epaStage) return undefined;

  const parallax = { x: 0, y: 0 };
  const applyParallax = () => {
    epaStage.style.setProperty('--epa-px', parallax.x.toFixed(3));
    epaStage.style.setProperty('--epa-py', parallax.y.toFixed(3));
  };

  const tweenParallax = (tx, ty) => {
    gsap.to(parallax, {
      x: tx,
      y: ty,
      duration: 0.45,
      ease: 'power3.out',
      overwrite: true,
      onUpdate: applyParallax,
    });
  };

  const fineQuery = typeof window !== 'undefined' ? window.matchMedia?.('(pointer: fine)') : null;
  const handlePointerMove = (event) => {
    if (event.pointerType === 'touch' || (fineQuery && !fineQuery.matches)) return;
    if (host.hasAttribute('data-login-open')) {
      tweenParallax(0, 0);
      return;
    }
    const rect = stage.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    if (event.clientY > rect.bottom + 80) {
      tweenParallax(0, 0);
      return;
    }
    const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    tweenParallax(Math.max(-1, Math.min(1, nx)), Math.max(-1, Math.min(1, ny)));
  };

  const resetParallax = () => tweenParallax(0, 0);

  host.addEventListener('pointermove', handlePointerMove, { passive: true });
  host.addEventListener('pointerleave', resetParallax);

  return () => {
    host.removeEventListener('pointermove', handlePointerMove);
    host.removeEventListener('pointerleave', resetParallax);
    gsap.killTweensOf(parallax);
    epaStage.style.removeProperty('--epa-px');
    epaStage.style.removeProperty('--epa-py');
  };
}
