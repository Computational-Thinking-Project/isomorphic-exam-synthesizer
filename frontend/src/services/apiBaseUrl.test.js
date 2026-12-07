import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveApiBaseUrl } from './apiBaseUrl.js';

test('resolveApiBaseUrl defaults to /api when unset or blank', () => {
    assert.equal(resolveApiBaseUrl(undefined), '/api');
    assert.equal(resolveApiBaseUrl(''), '/api');
    assert.equal(resolveApiBaseUrl('   '), '/api');
    assert.equal(resolveApiBaseUrl('/'), '/api');
});

test('resolveApiBaseUrl trims whitespace and trailing slashes', () => {
    assert.equal(
        resolveApiBaseUrl(' https://exam-backend.example.com/api/ '),
        'https://exam-backend.example.com/api',
    );
    assert.equal(
        resolveApiBaseUrl('https://exam-backend.example.com/api///'),
        'https://exam-backend.example.com/api',
    );
});
