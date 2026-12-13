import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { clearPdfSource, isPdfSource, markPdfSource } from './pdfSourceMarker.js';

const SESSION = '11111111-1111-4111-8111-111111111111';
const REV = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
let saved;

beforeEach(() => {
  saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) },
  });
});
afterEach(() => {
  if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
  else delete globalThis.localStorage;
});

test('nhắc PDF còn sau khi tải lại nếu nguồn chưa đổi phiên bản', () => {
  markPdfSource(SESSION, REV.toUpperCase());
  assert.equal(isPdfSource(SESSION, REV), true);
  assert.equal(isPdfSource(SESSION, OTHER), false, 'sửa nguồn đổi revision thì không nhắc nữa');
  assert.equal(isPdfSource('44444444-4444-4444-8444-444444444444', REV), false);
});

test('nạp nguồn không phải PDF xoá dấu PDF', () => {
  markPdfSource(SESSION, REV);
  clearPdfSource(SESSION);
  assert.equal(isPdfSource(SESSION, REV), false);
});

test('không có hoặc bị chặn localStorage thì không lỗi', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  markPdfSource(SESSION, REV);
  assert.equal(isPdfSource(SESSION, REV), false);
  clearPdfSource(SESSION);
});
