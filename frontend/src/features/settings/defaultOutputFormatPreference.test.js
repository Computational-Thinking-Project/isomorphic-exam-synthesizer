import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readDefaultOutputFormat,
  SYSTEM_DEFAULT_OUTPUT_FORMAT,
  writeDefaultOutputFormat,
} from './defaultOutputFormatPreference.js';

test('default output format round-trips supported values per account', (t) => {
  const values = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  };
  t.after(() => { delete globalThis.window; });

  assert.equal(SYSTEM_DEFAULT_OUTPUT_FORMAT, 'pdf');
  assert.equal(readDefaultOutputFormat('teacher-a'), null);
  assert.equal(writeDefaultOutputFormat('teacher-b', 'md'), true);

  for (const format of ['pdf', 'tex', 'md']) {
    assert.equal(writeDefaultOutputFormat('teacher-a', format), true);
    assert.equal(readDefaultOutputFormat('teacher-a'), format);
    assert.equal(readDefaultOutputFormat('teacher-b'), 'md');
  }

  for (const invalid of ['docx', 'zip', 'PDF', '', null, 123]) {
    assert.equal(writeDefaultOutputFormat('teacher-a', invalid), false);
  }
  assert.equal(readDefaultOutputFormat('teacher-a'), 'md');
  assert.equal(writeDefaultOutputFormat('', 'pdf'), false);
});

test('unavailable storage and invalid stored output format leave preference unset', (t) => {
  let value;
  const browser = {
    localStorage: {
      getItem: () => value,
      setItem: () => { throw new Error('Storage denied'); },
    },
  };
  globalThis.window = browser;
  t.after(() => { delete globalThis.window; });

  for (value of [null, '', 'docx', 'PDF', 'pdf\n', 'json']) {
    assert.equal(readDefaultOutputFormat('teacher'), null);
  }
  assert.equal(writeDefaultOutputFormat('teacher', 'tex'), false);

  Object.defineProperty(browser, 'localStorage', {
    get() { throw new Error('Storage blocked'); },
  });
  assert.equal(readDefaultOutputFormat('teacher'), null);
  assert.equal(writeDefaultOutputFormat('teacher', 'tex'), false);
});
