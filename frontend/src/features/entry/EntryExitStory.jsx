import { useState } from 'react';
import EntryStory from './EntryStory.jsx';

export default function EntryExitStory({ transition }) {
  const [hidden, setHidden] = useState(false);
  if (hidden || !transition.story || performance.now() - transition.startedAt >= 320) return null;
  return (
    <div className="entry-exit-story" aria-hidden="true" inert="" onAnimationEnd={() => setHidden(true)}
      style={{ ...Object.fromEntries(Object.entries(transition.story).map(([key, value]) => [key, `${value}px`])), animationDelay: `${-Math.max(0, performance.now() - transition.startedAt)}ms` }}>
      <EntryStory mode={transition.from === '/login' ? 'login' : 'hero'} visualOnly />
    </div>
  );
}
