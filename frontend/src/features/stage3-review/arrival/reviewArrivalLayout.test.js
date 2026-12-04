import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectReviewVariant, resolveReviewArrivalStrategy } from './reviewArrivalLayout.js';

test('viewport selection never stretches a near match or assumes high DPR is wrong geometry', () => {
  assert.equal(selectReviewVariant(1440, 915, 1, 2).id, '1440x915');
  for (const [width, height, scale] of [[1536,864,1],[1440,914,1],[1440,915,2]]) assert.equal(selectReviewVariant(width,height,scale), null);
});
test('video requires verified product profile, stable geometry, registration and decoded media', () => {
  const profile = { regions: [{ side:'paper', cornersCSSpx:[[1,2],[3,4]] }, { side:'mirror', cornersCSSpx:[[5,6],[7,8]] }] };
  const geometry = { signature:[1,2], regions: profile.regions };
  const options = { variant: { productRegistration:'verified' }, geometry, previousGeometry:geometry, profile, mediaReady:true };
  assert.equal(resolveReviewArrivalStrategy(options).kind, 'video');
  for (const change of [{variant:null},{variant:{productRegistration:'pending'}},{mediaReady:false},{previousGeometry:null},{profile:{regions:[]}}]) {
    assert.equal(resolveReviewArrivalStrategy({...options,...change}).kind, 'dom-rotation');
  }
});
