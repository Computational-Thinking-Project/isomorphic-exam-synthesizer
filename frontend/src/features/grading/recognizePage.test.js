import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import opencv from '@techstark/opencv-js';
import {
  recognizePage, classifyMarks, readShortAnswer, readStatements,
} from './recognizePage.js';

const template = JSON.parse(await readFile(new URL('./omrTemplate.v2.json', import.meta.url), 'utf8'));
template.extra_answers = template.answers.splice(3);
template.question_count = 3;
const cv = await opencv;
const ink = {
  student: '001027',
  exam: '102',
  answers: [['B'], [], ['A', 'D']],
};

function makeScan(rotation, {
  missingMarker = false, missingBar = false, omitLastRow = false, extraRow,
  student = ink.student, exam = ink.exam, skew = false, template: sheet = template, fills,
} = {}) {
  const scale = 6;
  const template = sheet;
  const [w, h] = template.page_mm.map((mm) => mm * scale);
  const width = rotation % 2 ? h : w;
  const height = rotation % 2 ? w : h;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function put(x, y) {
    if (skew) x += Math.round((y - h / 2) * 0.035);
    const [col, row] = [[x, y], [h - 1 - y, x], [w - 1 - x, h - 1 - y], [y, w - 1 - x]][rotation];
    data.fill(0, (row * width + col) * 4, (row * width + col) * 4 + 3);
  }
  function rect([x, y], dx, dy, outline = false) {
    for (let v = (y - dy / 2) * scale; v < (y + dy / 2) * scale; v++) {
      for (let u = (x - dx / 2) * scale; u < (x + dx / 2) * scale; u++) {
        if (!outline || Math.abs(u - x * scale) >= dx * scale / 2 - 2 ||
            Math.abs(v - y * scale) >= dy * scale / 2 - 2) put(u, v);
      }
    }
  }
  function bubble([x, y], filled) {
    const radius = template.bubble_radius_mm * scale;
    const cx = Math.round(x * scale);
    const cy = Math.round(y * scale);
    for (let v = cy - 16; v <= cy + 16; v++) {
      for (let u = cx - 16; u <= cx + 16; u++) {
        const distance = Math.hypot(u - cx, v - cy);
        if (distance <= radius && (filled || distance >= radius - 3)) put(u, v);
      }
    }
  }
  for (const [corner, center] of Object.entries(template.markers.centers_mm)) {
    if (!missingMarker || corner !== 'top_left') rect(center, 8, 8);
  }
  if (!missingBar) rect(template.orientation_marker.center_mm, 8, 12);
  for (const [field, input] of [[template.student_id, student], [template.exam_code, exam]]) {
    for (const [i, column] of field.columns.entries()) {
      rect([column[0].center_mm[0], column[0].center_mm[1] - 11.5], 6, 7, true);
      for (const item of column) bubble(item.center_mm, input[i]?.includes(item.value));
    }
  }
  const rows = fills ? [] : omitLastRow ? template.answers.slice(0, -1) : template.answers;
  for (const [i, row] of rows.entries()) {
    for (const [letter, center] of Object.entries(row.bubbles)) bubble(center, ink.answers[i].includes(letter));
  }
  if (fills) {
    for (const answer of template.answers) {
      const fill = fills[answer.question_no] ?? '';
      if (answer.bubbles) for (const [key, center] of Object.entries(answer.bubbles)) bubble(center, fill.includes(key));
      answer.rows?.forEach(({ bubbles }, i) => {
        for (const [key, center] of Object.entries(bubbles)) bubble(center, fill[i] === key);
      });
      answer.columns?.forEach((column, i) => {
        for (const { value, center_mm } of column) bubble(center_mm, fill[i] === value);
      });
    }
  }
  if (extraRow) for (const center of Object.values(extraRow.bubbles)) bubble(center, false);
  return { data, width, height };
}

for (const orient of [0, 1, 2, 3]) {
  test(`recognizes the same filled form at ${orient * 90} degrees`, () => {
    let reason;
    const result = recognizePage(cv, makeScan(orient), template, 1, code => { reason = code; });
    assert.ok(result, reason);
    assert.deepEqual(result, {
      page: 1,
      student_id: '001027',
      exam_code: '102',
      answers: [
        { question_no: 1, status: 'SINGLE_MARK', choice: 'B' },
        { question_no: 2, status: 'BLANK', choice: null },
        { question_no: 3, status: 'MULTIPLE_MARKS', choice: null },
      ],
    });
  });
}

test('rejects missing markers or answer rows and a later extra row', () => {
  for (const options of [
    { missingMarker: true }, { missingBar: true }, { omitLastRow: true },
    { extraRow: template.extra_answers[0] }, { extraRow: template.extra_answers[7] },
  ]) {
    assert.equal(recognizePage(cv, makeScan(1, options), template, 1), null);
  }
});

test('reads a skewed form with a boundary exam code', () => {
  let reason = null;
  const result = recognizePage(
    cv,
    makeScan(1, { exam: '999', skew: true }),
    template,
    1,
    code => { reason = code; }
  );
  assert.ok(result, `OMR recognition failed: ${reason}`);
  assert.equal(result.student_id, ink.student);
  assert.equal(result.exam_code, '999');
  assert.deepEqual(result.answers.map(({ choice }) => choice), ['B', null, null]);
});

test('keeps missing and multiply marked digit columns unresolved', () => {
  const result = recognizePage(cv, makeScan(0, { student: ['0', '', '1', '0', '2', '7'], exam: ['1', '01', '1'] }),
    template, 1);
  assert.equal(result.student_id, null);
  assert.equal(result.exam_code, null);
});

test('separates borderline marks and unreadable regions', () => {
  const empty = { darkness: 0.02, fillRatio: 0.05 };
  const marked = { darkness: 0.48, fillRatio: 0.96 };
  assert.deepEqual(classifyMarks([empty, marked, empty, empty]), { status: 'SINGLE_MARK', choice: 1 });
  assert.deepEqual(classifyMarks([empty, empty, empty, empty]), { status: 'BLANK', choice: null });
  assert.deepEqual(classifyMarks([marked, empty, marked, empty]), { status: 'MULTIPLE_MARKS', choice: null });
  assert.equal(classifyMarks([empty, { darkness: 0.2, fillRatio: 0.5 }, empty, empty]).status, 'AMBIGUOUS');
  assert.equal(classifyMarks([null, marked, empty, empty]).status, 'INVALID');
  assert.equal(classifyMarks([{ darkness: NaN, fillRatio: 0.9 }, marked]).status, 'INVALID');
});

const partsSheet = JSON.parse(await readFile(new URL('./omrTemplate.v3.json', import.meta.url), 'utf8'));
const counts = { single_choice: 2, true_false: 2, short_answer: 3 };
const partsTemplate = {
  ...partsSheet,
  answers: partsSheet.answers.filter(({ type, number }) => number <= counts[type])
    .map((answer, index) => ({ ...answer, question_no: index + 1 })),
  extra_answers: partsSheet.answers.filter(({ type, number }) => number > counts[type]),
};

test('reads all three parts of the v3 sheet', () => {
  const fills = { 1: 'C', 3: 'TF-T', 5: '-1,5', 6: '12', 7: '1 2' };
  for (const options of [{}, { skew: true }]) {
    let reason;
    const result = recognizePage(cv, makeScan(1, { template: partsTemplate, fills, ...options }), partsTemplate, 1,
      (code) => { reason = code; });
    assert.ok(result, reason);
    assert.equal(result.student_id, '001027');
    assert.deepEqual(result.answers, [
      { question_no: 1, status: 'SINGLE_MARK', choice: 'C' },
      { question_no: 2, status: 'BLANK', choice: null },
      { question_no: 3, status: 'SINGLE_MARK', choice: null, statements: 'TF-T' },
      { question_no: 4, status: 'BLANK', choice: null },
      { question_no: 5, status: 'SINGLE_MARK', choice: null, value: '-1,5' },
      { question_no: 6, status: 'SINGLE_MARK', choice: null, value: '12' },
      { question_no: 7, status: 'INVALID', choice: null },
    ]);
  }
});

test('rejects a v3 sheet printed for more questions than the exam has', () => {
  const smaller = { ...partsTemplate, answers: partsTemplate.answers.slice(0, -1),
    extra_answers: [partsTemplate.answers.at(-1), ...partsTemplate.extra_answers] };
  assert.equal(recognizePage(cv, makeScan(0, { template: partsTemplate, fills: {} }), smaller, 1), null);
});

test('marks of Parts II and III become one answer', () => {
  const blank = { status: 'BLANK', choice: null }, both = { status: 'MULTIPLE_MARKS', choice: null };
  const mark = (choice) => ({ status: 'SINGLE_MARK', choice }), unclear = { status: 'AMBIGUOUS', choice: null };
  assert.equal(readStatements([mark(0), mark(1), both, blank]).statements, 'TF*-');
  assert.equal(readStatements([mark(0), unclear, blank, blank]).status, 'AMBIGUOUS');
  const short = (text) => readShortAnswer([...text].map((c) => (c === ' ' ? blank : mark(0))), [...text].map((c) => (c === ' ' ? null : c)));
  assert.equal(short('  12').value, '12');
  for (const text of ['1 2 ', '-   ', '1,  ', '-,5 ']) assert.equal(short(text).status, 'INVALID', text);
  assert.equal(readShortAnswer([both, blank, blank, blank], [null, null, null, null]).status, 'MULTIPLE_MARKS');
});
