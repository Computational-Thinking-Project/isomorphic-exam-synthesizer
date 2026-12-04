import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareReviewArrivalMedia } from './reviewArrivalMedia.js';
test('pending profiles do not allocate or fetch media', () => {
  assert.equal(prepareReviewArrivalMedia({variant:{productRegistration:'pending'},document:{createElement(){throw Error('must not fetch');}}}),null);
});
test('one-run lease transfers once, ignores late decode and releases decoder on cancel', async () => {
  let loads=0,paused=0,removed=0,decode;
  const video={readyState:2,setAttribute(){},load(){loads++;},pause(){paused++;},removeAttribute(){delete this.src;},remove(){removed++;}};
  class Image { decode(){return new Promise(resolve=>{decode=resolve;});} }
  const lease=prepareReviewArrivalMedia({owner:'A:run1',variant:{productRegistration:'verified',video:'v',start:'s',end:'e'},
    document:{createElement:()=>video},ImageClass:Image});
  assert.equal(lease.transfer('B:run1'),null);
  assert.equal(lease.transfer('A:run1'),lease);
  assert.equal(lease.transfer('A:run1'),null);
  lease.releaseOwner(); assert.equal(loads,1);
  await Promise.resolve();
  lease.dispose(); lease.dispose(); decode(); await Promise.resolve();
  assert.equal(lease.ready,false); assert.equal(loads,2); assert.equal(paused,1); assert.equal(removed,1);
});

test('synchronous decoder errors release the source and fail open to DOM', () => {
  let removed=false,cleared=false;
  const video={setAttribute(){},load(){throw Error('decode unavailable');},pause(){},removeAttribute(){cleared=true;},remove(){removed=true;}};
  assert.equal(prepareReviewArrivalMedia({owner:'run',variant:{productRegistration:'verified',video:'bad'},document:{createElement:()=>video}}),null);
  assert.equal(removed,true);assert.equal(cleared,true);
});
