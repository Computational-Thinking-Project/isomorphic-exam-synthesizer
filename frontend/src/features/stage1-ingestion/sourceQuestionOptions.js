export const SOURCE_OPTION_KEYS = ['A', 'B', 'C', 'D'];

// Adapt historical rows for display/editing without changing their stored shape.
export function sourceQuestionOptions(options) {
  return Object.fromEntries(SOURCE_OPTION_KEYS.map((key, index) => {
    const value = Array.isArray(options) ? options[index] : options?.[key];
    return [key, typeof value === 'string' ? value : ''];
  }));
}
