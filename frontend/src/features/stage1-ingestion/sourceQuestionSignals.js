import { SOURCE_OPTION_KEYS } from './sourceQuestionOptions.js';

/**
 * Classifies display signals for a single source question.
 * Only reflects backend-reported flags (missing answer, security/parsing warnings)
 * and verified local edits saved in this session — never fabricates mathematical accuracy.
 */
export function classifySourceQuestion(question, editedIdSet = null) {
  const validKey = SOURCE_OPTION_KEYS.includes(question?.correct_key);
  const missingAnswer = !validKey || question?.has_missing_answer === true;
  const hasSecurityWarning = question?.has_security_warning === true;
  const hasWarning = missingAnswer || hasSecurityWarning;
  const isEdited = Boolean(question?.id && editedIdSet?.has(question.id));
  return {
    missingAnswer,
    hasSecurityWarning,
    hasWarning,
    isEdited,
    needsAttention: hasWarning,
  };
}

export function summarizeSourceSignals(questions = [], editedQuestionIds = []) {
  const editedIdSet = new Set(Array.isArray(editedQuestionIds) ? editedQuestionIds : []);
  const signalsById = Object.create(null);
  let warningCount = 0;
  let missingCount = 0;
  let editedCount = 0;

  if (!Array.isArray(questions)) {
    return { signalsById, warningCount, missingCount, editedCount };
  }

  for (const question of questions) {
    if (!question?.id) continue;
    const signal = classifySourceQuestion(question, editedIdSet);
    signalsById[question.id] = signal;
    if (signal.hasWarning) warningCount += 1;
    if (signal.missingAnswer) missingCount += 1;
    if (signal.isEdited) editedCount += 1;
  }

  return { signalsById, warningCount, missingCount, editedCount };
}
