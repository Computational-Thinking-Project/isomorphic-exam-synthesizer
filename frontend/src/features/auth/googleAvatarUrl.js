export function googleAvatarUrl(profileId, authUser) {
  if (!profileId || authUser?.id !== profileId) return '';
  const { avatar_url: avatar, picture } = authUser.user_metadata ?? {};

  for (const candidate of [avatar, picture]) {
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    try {
      const url = new URL(candidate);
      if (
        url.protocol === 'https:' &&
        /^(?:lh[0-9]+\.)?googleusercontent\.com$/.test(url.hostname) &&
        !url.username && !url.password && !url.port
      ) {
        return url.href;
      }
    } catch {
      // Try the next metadata field before falling back to initials.
    }
  }

  return '';
}
