export function makeEntryIntent({ event, from, to, fromKey, host, paper, logo, story, cta, now }) {
  if (!['/', '/login'].includes(from) || !['/', '/login'].includes(to) || from === to || event.defaultPrevented
    || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  return { from, to, fromKey, startedAt: now(), instant: event.detail === 0, paper, logo, story, cta, host };
}

export function committedEntryIntent(intent, previousKey, location, navigationType, reduced) {
  if (!intent || intent.fromKey !== previousKey || location.key === previousKey || location.pathname !== intent.to || navigationType !== 'PUSH') return null;
  return { ...intent, key: location.key, instant: intent.instant || reduced };
}
