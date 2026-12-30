// Mirrors backend/app/models/question_type.py: the type follows from the stored
// answer shape, so there is no separate field to keep in step.
//   single_choice  four options             key 'A'..'D'
//   true_false     four statements a) - d)  key of four T/F letters, 'TTFT'
//   short_answer   no options               number of at most four characters, '-1,5'
export const OPTION_KEYS = ['A', 'B', 'C', 'D'];
export const STATEMENT_LABELS = ['a', 'b', 'c', 'd'];
export const QUESTION_PARTS = [
  { type: 'single_choice', numeral: 'I', title: 'Trắc nghiệm nhiều phương án' },
  { type: 'true_false', numeral: 'II', title: 'Đúng sai' },
  { type: 'short_answer', numeral: 'III', title: 'Trả lời ngắn' },
];
export const SHORT_ANSWER_HINT = 'Số nguyên hoặc số thập phân, tối đa 4 ký tự kể cả dấu âm và dấu phẩy. Ví dụ: -1,5.';

const TRUE_FALSE = /^[TF]{4}$/;
const SHORT_ANSWER = /^-?(0|[1-9][0-9]*)(,[0-9]+)?$/;

export const isTrueFalseKey = (key) => typeof key === 'string' && TRUE_FALSE.test(key);
export const isShortAnswer = (key) => typeof key === 'string' && key.length <= 4
  && SHORT_ANSWER.test(key) && !/^-0(,0+)?$/.test(key);

/** Options as an array in display order: [] or four strings; null when malformed. */
export function optionValues(options) {
  const isMap = options !== null && typeof options === 'object' && !Array.isArray(options);
  if (!Array.isArray(options) && !isMap) return null;
  if (isMap && Object.keys(options).length === 0) return [];
  if (isMap && (Object.keys(options).length !== 4 || !OPTION_KEYS.every((key) => key in options))) return null;
  const values = isMap ? OPTION_KEYS.map((key) => options[key]) : options;
  return [0, 4].includes(values.length) && values.every((value) => typeof value === 'string') ? values : null;
}

/** null when the key does not fit the options. */
export function questionType(options, key) {
  const values = optionValues(options);
  if (!values) return null;
  if (values.length === 4 && OPTION_KEYS.includes(key)) return 'single_choice';
  if (values.length === 4 && isTrueFalseKey(key)) return 'true_false';
  if (values.length === 0 && isShortAnswer(key)) return 'short_answer';
  return null;
}
export const hasValidAnswer = (options, key) => questionType(options, key) !== null;

/** A letter key counts even when the options are damaged; that is reported separately. */
export const hasAnswer = (question) => OPTION_KEYS.includes(question?.correct_key)
  || hasValidAnswer(question?.options, question?.correct_key);

/** Accept the usual ways to type a number; '' when it cannot be a key. Never rounds. */
export function normalizeShortAnswer(text) {
  let value = String(text ?? '').trim().replace(/^\$|\$$/g, '').replaceAll('{,}', ',')
    .replace(/[−–]/g, '-').replace(/\s+/g, '').replace(/\.$/, '');
  if (!value.includes(',') && value.split('.').length === 2) value = value.replace('.', ',');
  return isShortAnswer(value) ? value : '';
}

export function displayKey(key) {
  if (!isTrueFalseKey(key)) return key;
  return STATEMENT_LABELS.map((label, index) => `${label}) ${key[index] === 'T' ? 'Đúng' : 'Sai'}`).join(', ');
}

/** Table cell: "Đ S Đ Đ" for statements a-d. */
export const compactKey = (key) => (isTrueFalseKey(key) ? [...key].map((c) => (c === 'T' ? 'Đ' : 'S')).join(' ') : key);

/** Map question number -> printed name: "Câu 7", or "Phần II, câu 1" in a multi-part exam. */
export function questionNames(questions) {
  const positions = questionPositions((questions ?? []).map((q) => questionType(q.options, q.correct_key)));
  return new Map((questions ?? []).map((q, index) => {
    const number = q.question_no ?? q.number;
    return [number, {
      name: positions[index].label ?? `Câu ${number}`,
      short: positions[index].short ?? String(number),
      part: positions[index].startsPart ? positions[index].part : null,
    }];
  }));
}

/**
 * Printed positions. An exam with only multiple choice keeps "Câu 7"; a multi-part
 * exam numbers every part from 1. `types` holds one question type per question.
 */
export function questionPositions(types) {
  const multiPart = types.some((type) => type === 'true_false' || type === 'short_answer');
  const counts = {};
  return types.map((type, index) => {
    const part = QUESTION_PARTS.find((item) => item.type === type) ?? QUESTION_PARTS[0];
    counts[part.type] = (counts[part.type] ?? 0) + 1;
    const number = counts[part.type];
    return multiPart
      ? { part, number, startsPart: number === 1, label: `Phần ${part.numeral}, câu ${number}`, short: `${part.numeral}.${number}` }
      : { part: null, number: index + 1, startsPart: false, label: null, short: null };
  });
}

export const questionTypesEnabled = import.meta.env?.VITE_QUESTION_TYPES_ENABLED === 'true';
// Room on the three-part answer sheet; the same numbers as PART_CAPACITY in question_type.py.
export const partCapacity = { single_choice: 24, true_false: 8, short_answer: 6 };
export const maxQuestions = 38;
export const maxSingleChoiceOnly = 20;
// The official mathematics exam.
export const officialStructure = { single_choice: 12, true_false: 4, short_answer: 6 };

/** Why these counts cannot make an exam, or '' when they can. */
export function structureError(counts) {
  const names = { single_choice: 'Phần I', true_false: 'Phần II', short_answer: 'Phần III' };
  for (const [type, room] of Object.entries(partCapacity)) {
    if (!Number.isInteger(counts[type]) || counts[type] < 0 || counts[type] > room) {
      return `${names[type]} nhận từ 0 đến ${room} câu.`;
    }
  }
  const { single_choice: choice, true_false: statements, short_answer: short } = counts;
  if (!choice && !statements && !short) return 'Đề cần ít nhất một câu.';
  if (!statements && !short && choice > maxSingleChoiceOnly) {
    return `Đề chỉ có trắc nghiệm nhận tối đa ${maxSingleChoiceOnly} câu.`;
  }
  return '';
}
