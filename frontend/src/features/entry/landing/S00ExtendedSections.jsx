import { useRef } from 'react';
import { useLandingMotion } from '../motion/useLandingMotion.js';
import { storyMotion } from '../motion/storyMotion.js';
import S00PainPoints from './S00PainPoints.jsx';
import S00ProcessShowcase from './S00ProcessShowcase.jsx';
import S00FeatureBento from './S00FeatureBento.jsx';
import S00FaqAndCta from './S00FaqAndCta.jsx';

export default function S00ExtendedSections({ onLogin, authenticated = false, reducedMotion = false }) {
  const flowRef = useRef(null);
  useLandingMotion(flowRef, !reducedMotion, storyMotion);
  return (
    <div
      ref={flowRef}
      className="s00-story-flow"
      data-reduced-motion={reducedMotion ? 'true' : undefined}
    >
      <S00PainPoints />
      <S00ProcessShowcase />
      <S00FeatureBento />
      <S00FaqAndCta onLogin={onLogin} authenticated={authenticated} />
    </div>
  );
}
