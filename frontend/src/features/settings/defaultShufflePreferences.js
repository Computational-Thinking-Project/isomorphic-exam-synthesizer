const KEY_PREFIX = 'exam-mirror.settings.default-shuffle.v1:';

export const SYSTEM_DEFAULT_SHUFFLE_PREFERENCES = {
  shuffle_questions: false,
  shuffle_options: false,
};

export function readDefaultShufflePreferences(userId) {
  if (!userId) return null;

  try {
    const raw = window.localStorage.getItem(KEY_PREFIX + userId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed
      || typeof parsed !== 'object'
      || typeof parsed.shuffle_questions !== 'boolean'
      || typeof parsed.shuffle_options !== 'boolean'
    ) {
      return null;
    }
    return {
      shuffle_questions: parsed.shuffle_questions,
      shuffle_options: parsed.shuffle_options,
    };
  } catch {
    return null;
  }
}

export function writeDefaultShufflePreferences(userId, value) {
  if (
    !userId
    || !value
    || typeof value !== 'object'
    || typeof value.shuffle_questions !== 'boolean'
    || typeof value.shuffle_options !== 'boolean'
  ) {
    return false;
  }

  try {
    window.localStorage.setItem(
      KEY_PREFIX + userId,
      JSON.stringify({
        shuffle_questions: value.shuffle_questions,
        shuffle_options: value.shuffle_options,
      }),
    );
    return true;
  } catch {
    return false;
  }
}
