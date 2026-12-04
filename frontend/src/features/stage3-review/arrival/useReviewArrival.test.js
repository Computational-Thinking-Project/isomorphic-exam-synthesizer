import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewArrivalController } from './reviewArrivalAnimation.js';

function harness() {
  let time=0,id=0;
  const jobs=new Map(),finishers=[],chrome=[],strategies=[],ticks=[],ends=[];
  const doc=new EventTarget(),win=new EventTarget(); doc.hidden=false;win.innerWidth=1536;win.innerHeight=864;
  const surface=()=>({offsetWidth:596,offsetHeight:534,style:{setProperty(name,value){this[name]=value;},
    removeProperty(name){delete this[name.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())];}}});
  const paper=surface(),mirror=surface(),paperContent=surface(),mirrorContent=surface(),sweep=surface();
  win.getComputedStyle=()=>({transform:'rotateY(4deg)'});
  const selectors={ '[data-review-pose="paper"]':paper, '[data-review-pose="mirror"]':mirror,
    '[data-review-mirror-content]':mirrorContent,'[data-review-sweep]':sweep };
  for(const group of ['header','index','bottom']) selectors[`[data-review-chrome="${group}"]`]={
    animate:()=>({finished:new Promise(resolve=>finishers.push(resolve)),pause(){},play(){},cancel(){}}),
  };
  const root={dataset:{},removeAttribute(){},querySelector:selector=>selectors[selector]??null,querySelectorAll:()=>[paperContent]};
  const controller=createReviewArrivalController({root,document:doc,window:win,now:()=>time,
    requestFrame:fn=>{jobs.set(++id,fn);return id;},cancelFrame:key=>jobs.delete(key),
    onChrome:group=>chrome.push(group),onStrategy:kind=>strategies.push(kind),onTick:value=>ticks.push(value),onComplete:reason=>ends.push(reason)});
  return {controller,finishers,chrome,strategies,ticks,ends,jobs,doc,win,paperContent,mirrorContent,
    step(ms){time+=ms;const callbacks=[...jobs.values()];jobs.clear();callbacks.forEach(fn=>fn());}};
}
test('controller waits for every chrome group, runs DOM on ordinary viewport, reveals both cards and releases everything', async()=>{
  const h=harness();h.controller.start();h.finishers[0]();h.finishers[1]();await Promise.resolve();
  assert.deepEqual(h.strategies,[]);
  h.finishers[2]();await Promise.resolve();assert.deepEqual(h.strategies,['dom-rotation']);
  h.step(5180);assert.equal(h.paperContent.style.opacity,'0.5');assert.equal(h.mirrorContent.style.opacity,'0');
  h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));h.step(60000);
  assert.equal(h.ticks.at(-1),5180);
  h.doc.hidden=false;h.doc.dispatchEvent(new Event('visibilitychange'));h.step(2820);
  assert.equal(h.ticks.at(-1),8000);assert.match(h.mirrorContent.style.maskImage,/#000 49%/);
  h.step(2000);assert.deepEqual(h.ends,['ended']);assert.equal(h.jobs.size,0);
});
test('cancel and real resize settle without callbacks from the old visit',async()=>{
  for(const mode of ['cancel','resize']){
    const h=harness();h.controller.start();h.finishers.forEach(fn=>fn());await Promise.resolve();
    if(mode==='cancel')h.controller.settle('interaction');
    else {h.win.innerWidth=1600;h.win.dispatchEvent(new Event('resize'));}
    const count=h.ticks.length;h.step(20000);h.controller.dispose();
    assert.equal(h.ticks.length,count);assert.equal(h.ends.length,1);assert.equal(h.jobs.size,0);
  }
});
