import gsap from 'gsap';

// Each duration is the distance travelled by the seam in viewport-height units.
// A direct scrub keeps the same light level at a given position in either direction.
export function sectionDepthMotion(root) {
  for (const edge of root.querySelectorAll('.s00-depth')) {
    gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: edge.parentElement,
        start: 'top 115%',
        end: 'top top',
        scrub: true,
      },
    })
      .fromTo(edge, { opacity: 0 }, { opacity: 0.35, duration: 15 })
      .to(edge, { opacity: 0.8, duration: 15 })
      .to(edge, { opacity: 1, duration: 15 })
      .to(edge, { opacity: 0.8, duration: 20 })
      .to(edge, { opacity: 0.5, duration: 25 })
      .to(edge, { opacity: 0.25, duration: 15 })
      .to(edge, { opacity: 0, duration: 10 });
  }
}
