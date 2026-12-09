import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

register('../test-loader.mjs', import.meta.url);
const { default: BrandLogoSvg } = await import('./vector/BrandLogoSvg.jsx');
const { default: AppFooter } = await import('./AppFooter.jsx');

test('BrandLogoSvg stacked warm layout places reflected EXAM MIRROR below the main emblem', () => {
  const html = renderToStaticMarkup(
    createElement(BrandLogoSvg, { layout: 'stacked', variant: 'warm' }),
  );
  assert.match(html, /viewBox="0 0 360 228"/);
  assert.match(html, /data-brand-layout="stacked"/);
  assert.match(html, /data-brand-variant="warm"/);
  assert.match(html, /<line[^>]*x1="56"[^>]*y1="126"[^>]*x2="304"[^>]*y2="126"/);
  assert.match(html, /transform="translate\(0, 344\) scale\(1, -1\)"/);
  const matches = html.match(/>EXAM MIRROR</g) || [];
  assert.equal(matches.length, 2);
});

test('AppFooter renders Warm Kraft 3-column layout and adapts navigation links to auth state', () => {
  const guestHtml = renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(AppFooter, { authenticated: false })),
  );
  assert.match(guestHtml, /^<footer\b/);
  assert.match(guestHtml, /bg-\[#E9DEC9\]/);
  assert.match(guestHtml, /bg-\[#DFD1B8\]/);
  assert.match(guestHtml, /data-brand-layout="stacked"/);
  assert.match(guestHtml, /data-brand-variant="warm"/);
  assert.match(guestHtml, /aria-label="Điều hướng chân trang"/);
  assert.match(guestHtml, /href="\/login"/);
  assert.match(guestHtml, /href="\/help"/);
  assert.equal(guestHtml.includes('href="/dashboard"'), false);
  assert.equal(guestHtml.includes(String.fromCharCode(183)), false);

  const authHtml = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(AppFooter, { authenticated: true, bankEnabled: true, gradingEnabled: true }),
    ),
  );
  assert.match(authHtml, /href="\/dashboard"/);
  assert.match(authHtml, /href="\/bank"/);
  assert.match(authHtml, /href="\/grading"/);
  assert.match(authHtml, /href="\/statistics"/);
  assert.match(authHtml, /href="\/help"/);
  assert.match(authHtml, /href="\/settings"/);
  assert.equal(authHtml.includes(String.fromCharCode(183)), false);
});
