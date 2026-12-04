import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewRotation, reviewRotationAt } from './reviewArrivalRotation.js';
test('DOM fallback changes yaw and returns to the exact native endpoint including alternate breakpoints', () => {
  const make = () => ({style:{setProperty(name,value){this[name]=value;},removeProperty(name){delete this[name];}}});
  const paper=make(),mirror=make();
  const rotation=createReviewRotation({ root:{querySelector:selector=>selector.includes('paper')?paper:mirror},
    viewportWidth:1536,readStyle:()=>({transform:'rotateY(4deg)'}) });
  assert.ok(reviewRotationAt(500).paper>90);
  rotation.update(500); assert.match(paper.style.transform,/rotateY\(87deg\)/);
  rotation.update(3000); assert.equal(paper.style.transform,'rotateY(4deg)');
  rotation.update(5000); assert.equal(mirror.style.transform,'rotateY(4deg)');
  rotation.dispose(); rotation.update(0); assert.equal(paper.style.transform,undefined);
});
