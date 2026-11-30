import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaperPlayback, loadPaperFrames, paintPaperFrame, fitPaperRect, fitLoginPaperRect, fitHeroPaperRect, mountPaperPlacement, paperPresentation, paperMoveKeyframes, paperFrameAt } from '../src/stage/paperPlayback.js';
import { SOURCE_PAPER_SEQUENCE, SOURCE_PAPER_INDICES, SOURCE_PAPER_TIMESTAMPS, SOURCE_PAPER_PLACEMENT, SOURCE_PAPER_EDGE_PLACEMENT, SOURCE_PAPER_OPENING_TIMESTAMPS, SOURCE_PAPER_ROLL_PROFILE, SOURCE_PAPER_ROLL_START_MS } from '../src/stage/sourcePaperTiming.js';
import { fitSourcePaperRect, fitLibraryPaperRect, readLibraryPaperLayout, fitEntryLandingRect, mountSourcePaperPlacement, sourcePlacementKeyframes } from '../src/stage/sourcePaperLayout.js';
import { sourcePaperPresentation, shouldPlaySource, sourceCanvasVisible } from '../src/stage/sourcePaperState.js';
import { PAPER_TRANSITION_MS, PAPER_HERO_MOVE_MS, PAPER_VIDEO_FRAMES, PAPER_HERO_MOTION, PAPER_FOLD_MOTION, paperMoveProgress } from '../src/stage/paperTiming.js';

const frames = Array.from({ length: PAPER_VIDEO_FRAMES }, (_, index) => ({ index }));
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
function setup({ ready = Promise.resolve(frames), draw, startedAt, sequence } = {}) {
  const doc = new EventTarget(); doc.hidden = false;
  let time = 0, id = 0;
  const timers = new Map(), rafs = new Map(), states = [], painted = [];
  const controller = createPaperPlayback({ framesReady: ready, document: doc, now: () => time, startedAt, sequence,
    onState: state => states.push(state), drawFrame: (frame, index) => { draw?.(frame,index); painted.push(index); },
    setTimer: (fn, delay) => { timers.set(++id, { fn, at: time + delay }); return id; }, clearTimer: n => timers.delete(n),
    requestFrame: fn => { rafs.set(++id, fn); return id; }, cancelFrame: n => rafs.delete(n) });
  const advance = delta => { const until = time + delta; while (true) {
    const next = [...timers].sort((a,b) => a[1].at-b[1].at)[0]; if (!next || next[1].at > until) break;
    time = next[1].at; timers.delete(next[0]); next[1].fn();
  } time = until; };
  const tickAt = at => { advance(at-time); const callbacks = [...rafs.values()]; rafs.clear(); callbacks.forEach(fn => fn(time)); };
  const hidden = value => { doc.hidden = value; doc.dispatchEvent(new Event('visibilitychange')); };
  return { controller, timers, rafs, states, painted, doc, advance, tickAt, hidden, jumpClock: delta => { time += delta; } };
}

test('paints all 33 alpha frames in order and stops at the 1100 ms navigation deadline', async () => {
  const c = setup(); c.controller.start(); await flush();
  for (let i = 1; i < 33; i++) c.tickAt(i * 1000 / 30 + .01);
  assert.deepEqual(c.painted, Array.from({length:33},(_,i)=>i));
  c.tickAt(PAPER_TRANSITION_MS); assert.equal(c.states.at(-1),'ended');
  assert.equal(c.rafs.size,0); assert.equal(c.timers.size,0); c.controller.dispose();
});
test('slow display callbacks skip to clock time instead of extending or replaying missed frames', async () => {
  const c=setup();c.controller.start();await flush();c.tickAt(500);c.tickAt(500);
  assert.deepEqual(c.painted,[0,15]);c.tickAt(1100);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
});
test('late decode joins the current navigation pose without restarting from frame zero', async () => {
  const d=deferred(),c=setup({ready:d.promise});c.controller.start();c.advance(400);d.resolve(frames);await flush();
  assert.deepEqual(c.painted,[12]);c.advance(700);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
});
test('decode completing after the transition cannot paint or schedule a late animation', async () => {
  const d=deferred(),c=setup({ready:d.promise});c.controller.start();c.advance(1100);
  assert.equal(c.states.at(-1),'fallback');d.resolve(frames);await flush();
  assert.deepEqual(c.painted,[]);assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);c.controller.dispose();
});
test('failed, incomplete or sparse decoded sets use the endpoint without painting', async () => {
  for(const ready of [null,[],new Array(33),frames.slice(1)]) {
    const c=setup({ready:Promise.resolve(ready)});c.controller.start();await flush();
    assert.equal(c.states.at(-1),'fallback');assert.deepEqual(c.painted,[]);assert.equal(c.timers.size,0);c.controller.dispose();
  }
  const c=setup({ready:Promise.reject(Error('decode'))});c.controller.start();await flush();assert.equal(c.states.at(-1),'fallback');c.controller.dispose();
});
test('canvas/context errors switch to the still and clean up animation work', async () => {
  const c=setup({draw:()=>{throw Error('context lost')}});c.controller.start();await flush();
  assert.equal(c.states.at(-1),'fallback');assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);c.controller.dispose();
});
test('a hidden tab pauses drawing, resumes at current pose, and does not renew the deadline', async () => {
  const c=setup();c.controller.start();await flush();c.hidden(true);c.advance(400);
  assert.equal(c.states.at(-1),'paused');assert.equal(c.rafs.size,0);assert.deepEqual(c.painted,[0]);
  c.hidden(false);assert.equal(c.states.at(-1),'playing');assert.deepEqual(c.painted,[0,12]);
  c.advance(700);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
});
test('starting hidden and becoming ready never paints until visible', async () => {
  const c=setup();c.doc.hidden=true;c.controller.start();await flush();assert.deepEqual(c.painted,[]);assert.equal(c.rafs.size,0);
  c.advance(200);c.hidden(false);assert.deepEqual(c.painted,[6]);c.controller.dispose();
});
test('a throttled hidden-tab timer cannot resume an expired transition', async () => {
  const c=setup();c.controller.start();await flush();c.hidden(true);c.jumpClock(60000);c.hidden(false);
  assert.deepEqual(c.painted,[0]);assert.equal(c.states.at(-1),'ended');assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);c.controller.dispose();
});
test('dispose suppresses pending decode completion and old document events after navigation', async () => {
  const d=deferred(),c=setup({ready:d.promise});c.controller.start();c.controller.dispose();
  const count=c.states.length;d.resolve(frames);await flush();c.hidden(true);c.hidden(false);c.advance(60000);
  assert.equal(c.states.length,count);assert.deepEqual(c.painted,[]);assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);
});
test('repeat start is idempotent and replay uses a fresh controller with frame zero', async () => {
  const c=setup();c.controller.start();await flush();c.advance(500);c.controller.start();c.advance(600);
  assert.equal(c.states.at(-1),'ended');c.controller.dispose();
  const d=setup();d.controller.start();await flush();assert.deepEqual(d.painted,[0]);d.controller.dispose();
});

class DeferredImage {
  static created=[];
  gate=deferred();src='';
  constructor(){DeferredImage.created.push(this)}
  decode(){return this.gate.promise}
}
test('preloading bounds concurrent decode to three and preserves ordered image mapping', async () => {
  DeferredImage.created=[];const urls=Array.from({length:7},(_,i)=>'frame'+i);
  const pack=loadPaperFrames(urls,{Image:DeferredImage});assert.equal(DeferredImage.created.length,3);
  for(let i=0;i<7;i++){DeferredImage.created[i].gate.resolve();await flush();assert.ok(DeferredImage.created.length<=i+4)}
  const loaded=await pack.ready;assert.deepEqual(loaded.map(im=>im.src),urls);pack.dispose();assert.ok(DeferredImage.created.every(im=>im.src===''));
});
test('leaving S01/S02 cancels queued decodes and resolves readiness without waiting for them', async () => {
  DeferredImage.created=[];const pack=loadPaperFrames(Array(33).fill('frame'),{Image:DeferredImage});pack.dispose();
  assert.equal(await pack.ready,null);DeferredImage.created.forEach(im=>im.gate.resolve());await flush();
  assert.equal(DeferredImage.created.length,3);assert.ok(DeferredImage.created.every(im=>im.src===''));
});
test('one failed frame releases the set and cannot start more queued decodes', async () => {
  DeferredImage.created=[];const pack=loadPaperFrames(Array(33).fill('frame'),{Image:DeferredImage});
  DeferredImage.created[0].gate.reject(Error('broken WebP'));assert.equal(await pack.ready,null);
  assert.equal(DeferredImage.created.length,3);assert.ok(DeferredImage.created.every(im=>im.src===''));pack.dispose();
});
test('browsers without Image.decode still use load/error readiness and cancellation', async () => {
  class LegacyImage {static created=[];src='';constructor(){LegacyImage.created.push(this)}}
  const pack=loadPaperFrames(['a','b'],{Image:LegacyImage});LegacyImage.created.forEach(im=>im.onload());
  assert.equal((await pack.ready).length,2);pack.dispose();
  const cancelled=loadPaperFrames(['c','d','e'],{Image:LegacyImage});cancelled.dispose();assert.equal(await cancelled.ready,null);
});
test('transparent canvas clears every preceding pose before drawing the next one', () => {
  const calls=[],ctx={clearRect:(...a)=>calls.push(['clear',...a]),drawImage:(...a)=>calls.push(['draw',...a])};
  const canvas={width:960,height:540,getContext:(type,opts)=>{assert.equal(type,'2d');assert.equal(opts.alpha,true);return ctx}};
  paintPaperFrame(canvas,frames[0]);paintPaperFrame(canvas,frames[1]);
  assert.deepEqual(calls.map(c=>c[0]),['clear','draw','clear','draw']);assert.deepEqual(calls[0],['clear',0,0,960,540]);
  assert.equal(calls[3][1],frames[1]);assert.throws(()=>paintPaperFrame({getContext:()=>null},frames[0]));
});

test('paper rectangles contain full 16:9 artwork in 16 small and large anchors',()=>{
  for(const width of [180,320,540,1440])for(const height of [100,180,400,900]){
    const b={x:72,y:124,width,height},r=fitPaperRect(b);
    assert.ok(r.x>=b.x&&r.y>=b.y&&r.x+r.width<=b.x+width+.001&&r.y+r.height<=b.y+height+.001);
    assert.ok(Math.abs(r.width/r.height-16/9)<1e-8);
  }
});
test('reduced motion and keyboard toggles during playback immediately select the endpoint still',()=>{
  const p=paperPresentation({screen:'S02',screenKey:'S02-1',from:'S01',instant:true,playback:{key:'S02-1',phase:'playing'}});
  assert.equal(p.requested,false);assert.equal(p.showMotion,false);assert.equal(p.start,false);assert.equal(p.phase,'still');
});
test('only login arrival plays; replay ignores stale phase; direct and returning S02 stay static',()=>{
  const base={screen:'S02',screenKey:'S02-2',from:'S01',instant:false,playback:{key:'S02-1',phase:'ended'}};
  assert.equal(paperPresentation(base).phase,'loading');assert.equal(paperPresentation(base).start,true);
  assert.equal(paperPresentation({...base,from:'S03'}).requested,false);assert.equal(paperPresentation({...base,from:null}).start,false);
  assert.equal(paperPresentation({...base,screen:'S01'}).start,true);
  assert.equal(paperPresentation({...base,playback:{key:'S02-2',phase:'fallback'}}).start,false);
  assert.equal(paperPresentation({...base,playback:{key:'S02-2',phase:'playing'}}).showMotion,true);
});
test('initial ResizeObserver delivery does not cancel FLIP; resize and disposal clean up',()=>{
  const stage={},anchor={offsetLeft:72,offsetTop:400,clientWidth:320,clientHeight:180,offsetParent:stage};
  let callback,cancelled=0,animated=0,disconnected=false,duration,rect;
  class Observer{constructor(fn){callback=fn}observe(){}disconnect(){disconnected=true}}
  const element={style:{},animate(_frames,opts){animated++;duration=opts.duration;return{cancel(){cancelled++}}}};
  const stop=mountPaperPlacement({stage,anchor,element,requested:true,previousRect:{x:84,y:300,width:480,height:270},onRect:r=>{rect=r},Observer,window:new EventTarget()});
  assert.equal(animated,1);assert.equal(duration,PAPER_TRANSITION_MS);callback();assert.equal(cancelled,0);assert.equal(rect.x,72);
  anchor.clientWidth=300;callback();assert.equal(cancelled,1);assert.equal(animated,1);stop();assert.equal(disconnected,true);
});
test('direct entry places the still without a prior paper rectangle',()=>{
  const stage={},anchor={offsetLeft:20,offsetTop:30,clientWidth:320,clientHeight:180,offsetParent:stage},element={style:{}};
  const stop=mountPaperPlacement({stage,anchor,element,requested:false,previousRect:null,onRect(){},Observer:null,window:new EventTarget()});
  assert.equal(element.style.visibility,'visible');assert.equal(element.style.left,'20px');stop();
});

test('shared hero fits visible paper bounds of the old hero at nine desktop sizes without stretching',()=>{
  for(const vw of [1366,1440,1920])for(const vh of [650,900,1080]){
    const width=Math.min(.82*vw,1260),height=Math.min(.92*vh,860);
    const anchor={x:vw*1.04-width,y:vh*1.06-height,width,height};
    const r=fitHeroPaperRect(anchor),oldWidth=Math.min(width,height*1573/1000),s=oldWidth/1573;
    const oldTop=anchor.y+height-oldWidth*1000/1573;
    assert.ok(Math.abs(r.width/r.height-16/9)<1e-8);
    assert.ok(Math.abs(r.x+r.width-(anchor.x+width))<1e-7);
    assert.ok(Math.abs(r.y+r.height*5/540-(oldTop+68*s))<1e-7);
    assert.ok(Math.abs(r.height*535/540-901*s)<1e-7);
    assert.ok(r.width>540);
  }
});
test('S00 and S01 retain the same first pose and never request the fold',()=>{
  for(const screen of ['S00','S01']){
    const p=paperPresentation({screen,screenKey:'new',from:screen==='S01'?'S00':'S01',instant:false,playback:{key:'old',phase:'playing'}});
    assert.equal(p.visible,true);assert.equal(p.start,true);assert.equal(p.requested,false);assert.equal(p.showMotion,false);
  }
});
test('hero-to-login moves the same rectangle for 780 ms and retains the login target afterwards',()=>{
  const stage={},anchor={offsetLeft:79,offsetTop:380,clientWidth:540,clientHeight:304,offsetParent:stage};
  const previousRect=fitHeroPaperRect({x:317,y:126,width:1181,height:828});let options,keyframes,rect;
  const element={style:{},animate(frames,o){keyframes=frames;options=o;return{playState:'finished',cancel(){}}}};
  const stop=mountPaperPlacement({stage,element,anchor,requested:true,previousRect,duration:PAPER_HERO_MOVE_MS,onRect:r=>{rect=r},Observer:null,window:new EventTarget()});
  assert.equal(options.duration,780);assert.equal(keyframes.at(-1).transform,'none');
  assert.equal(element.style.width,'540px');assert.equal(rect.x,79);stop();assert.equal(element.style.left,'79px');
});
test('interrupted movement hands the current visible rectangle to the next navigation before cancelling',()=>{
  const stage={getBoundingClientRect:()=>({left:20,top:10}),scrollLeft:0,scrollTop:0};
  const anchor={offsetLeft:80,offsetTop:380,clientWidth:540,clientHeight:304,offsetParent:stage};let snapshot,cancelled=false;
  const element={style:{},getBoundingClientRect:()=>({left:620,top:340,width:800,height:450}),
    animate(){return{playState:'running',cancel(){cancelled=true}}}};
  const stop=mountPaperPlacement({stage,element,anchor,requested:true,previousRect:{x:300,y:200,width:1200,height:675},
    duration:PAPER_HERO_MOVE_MS,onRect:r=>{snapshot=r},Observer:null,window:new EventTarget()});stop();
  assert.equal(cancelled,true);assert.deepEqual(snapshot,{x:600,y:330,width:800,height:450});
});
test('instant navigation places the same shared paper immediately without starting WAAPI',()=>{
  const stage={},anchor={offsetLeft:80,offsetTop:380,clientWidth:540,clientHeight:304,offsetParent:stage};let animated=false;
  const element={style:{},animate(){animated=true}};
  const stop=mountPaperPlacement({stage,element,anchor,requested:false,previousRect:{x:300,y:200,width:1200,height:675},
    onRect(){},Observer:null,window:new EventTarget()});assert.equal(animated,false);assert.equal(element.style.width,'540px');stop();
});
test('viewport paper coordinates include the centered desktop stage offset on wide screens',()=>{
  const stage={},center={offsetLeft:240,offsetTop:0,offsetParent:stage},panel={offsetLeft:79,offsetTop:100,offsetParent:center};
  const anchor={offsetLeft:0,offsetTop:280,clientWidth:540,clientHeight:304,offsetParent:panel},element={style:{}};
  const stop=mountPaperPlacement({stage,element,anchor,requested:false,previousRect:null,onRect(){},Observer:null,window:new EventTarget()});
  assert.equal(element.style.left,'319px');assert.ok(Math.abs(parseFloat(element.style.top)-380)<1);stop();
});

test('hero movement reaches the approved milestones with a slower start and a gentle stop',()=>{
  for (const [ms, expected] of [[0,0],[120,.05],[420,.7],[660,.96],[780,1]]) {
    assert.ok(Math.abs(paperMoveProgress(ms,PAPER_HERO_MOTION)-expected)<1e-10);
  }
  assert.ok(paperMoveProgress(390,PAPER_HERO_MOTION)<.7, 'must not finish 96% in half the duration');
  assert.ok(paperMoveProgress(20,PAPER_HERO_MOTION)<.003);
  assert.ok(1-paperMoveProgress(760,PAPER_HERO_MOTION)<.003);
});

test('both movement profiles are monotone without overshoot or a velocity break at phase joins',()=>{
  for(const profile of [PAPER_HERO_MOTION,PAPER_FOLD_MOTION]){
    let previous=0;
    for(let t=0;t<=profile.at(-1).at;t++){
      const p=paperMoveProgress(t,profile);assert.ok(p>=previous-1e-10&&p<=1);previous=p;
    }
    for(const {at} of profile.slice(1,-1)){
      const epsilon=.001,p=paperMoveProgress(at,profile);
      const before=(p-paperMoveProgress(at-epsilon,profile))/epsilon;
      const after=(paperMoveProgress(at+epsilon,profile)-p)/epsilon;
      assert.ok(Math.abs(before-after)<1e-7);
    }
  }
  for(const [ms,p] of [[150,.05],[650,.7],[950,.97],[1100,1]])
    assert.ok(Math.abs(paperMoveProgress(ms,PAPER_FOLD_MOTION)-p)<1e-10);
});

test('FLIP keyframes preserve the visible first-pose pivot, aspect and exact target at every milestone',()=>{
  const previous={x:850,y:200,width:1200,height:675},target={x:80,y:380,width:540,height:303.75};
  const keyframes=paperMoveKeyframes(previous,target,PAPER_HERO_MOTION);
  // Measured first-pose convergence estimate, not the center of the padded canvas.
  const u=552/960,v=241/540;
  keyframes.forEach((frame,i)=>{
    const p=PAPER_HERO_MOTION[i].progress;
    assert.equal(frame.offset,PAPER_HERO_MOTION[i].at/780);
    if(p===1){assert.equal(frame.transform,'none');return;}
    const [tx,ty,sx,sy]=frame.transform.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g).map(Number);
    assert.ok(Math.abs(sx-sy)<1e-10);
    const pivotX=target.x+tx+u*target.width*sx,pivotY=target.y+ty+v*target.height*sy;
    const expectedX=(previous.x+u*previous.width)*(1-p)+(target.x+u*target.width)*p;
    const expectedY=(previous.y+v*previous.height)*(1-p)+(target.y+v*target.height)*p;
    assert.ok(Math.abs(pivotX-expectedX)<1e-7&&Math.abs(pivotY-expectedY)<1e-7);
  });
});

test('a controller attached after layout joins its epoch and finishes at the shared deadline',async()=>{
  const c=setup({startedAt:-200});c.controller.start();await flush();
  assert.deepEqual(c.painted,[6]);assert.equal([...c.timers.values()][0].at,900);
  c.tickAt(450);assert.equal(c.painted.at(-1),19);
  c.tickAt(900);assert.equal(c.states.at(-1),'ended');assert.equal(c.rafs.size,0);c.controller.dispose();
});

test('decode latency is added to layout latency without restarting the pose or extending motion',async()=>{
  const d=deferred(),c=setup({ready:d.promise,startedAt:-100});c.controller.start();c.advance(400);
  d.resolve(frames);await flush();assert.deepEqual(c.painted,[15]);
  c.advance(600);assert.equal(c.states.at(-1),'ended');assert.equal(c.timers.size,0);c.controller.dispose();
});

test('an effect attaching after the navigation deadline stays static without timers or drawing',async()=>{
  const c=setup({startedAt:-1200});c.controller.start();await flush();
  assert.deepEqual(c.painted,[]);assert.deepEqual(c.states,['fallback']);
  assert.equal(c.rafs.size,0);assert.equal(c.timers.size,0);c.controller.dispose();
});

test('placement and canvas join the same epoch, and expired placement never starts a late FLIP',async()=>{
  const stage={},anchor={offsetLeft:80,offsetTop:300,clientWidth:320,clientHeight:180,offsetParent:stage};
  let animation,options,keys;
  const element={style:{},animate(frames,opts){keys=frames;options=opts;animation={cancel(){},playState:'running'};return animation}};
  const stop=mountPaperPlacement({stage,anchor,element,requested:true,previousRect:{x:80,y:380,width:540,height:303.75},
    startedAt:0,now:()=>200,onRect(){},Observer:null,window:new EventTarget()});
  assert.equal(animation.currentTime,200);assert.equal(options.duration,1100);
  assert.deepEqual(keys.map(k=>k.offset),[0,150/1100,650/1100,950/1100,1]);
  const c=setup({startedAt:-animation.currentTime});c.controller.start();await flush();
  assert.deepEqual(c.painted,[6]);stop();c.controller.dispose();
  let animated=false;element.animate=()=>{animated=true};
  const finish=mountPaperPlacement({stage,anchor,element,requested:true,previousRect:{x:80,y:380,width:540,height:303.75},
    startedAt:0,now:()=>1200,onRect(){},Observer:null,window:new EventTarget()});
  assert.equal(animated,false);assert.equal(element.style.left,'80px');finish();
});

test('login paper stays below copy, clear of the form, and within a bounded bottom bleed on low and tall desktops',()=>{
  for(const width of [400,540,680,725])for(const height of [160,240,360,480,620]){
    const anchor={x:104,y:320,width,height},viewportHeight=anchor.y+height,r=fitLoginPaperRect({...anchor,viewportHeight});
    const left=r.x+255*r.width/960,top=r.y+5*r.height/540;
    const right=r.x+r.width,bottom=r.y+r.height;
    assert.ok(Math.abs(r.width/r.height-16/9)<1e-9);
    assert.ok(left>=0&&left>=anchor.x-32-1e-7&&right<=anchor.x+width+1e-7);
    assert.ok(top>=anchor.y-1e-7&&bottom<=viewportHeight+Math.min(120,viewportHeight*.13)+1e-7);
    assert.ok(right-left<=720+1e-7);
    assert.ok(Math.abs(top-Math.max(anchor.y,viewportHeight*474/915))<1e-7);
  }
});

test('login placement retains the larger target for direct entry and starts fold from that exact rectangle',()=>{
  const stage={},anchor={offsetLeft:104,offsetTop:320,clientWidth:725,clientHeight:380,offsetParent:stage};
  const expected=fitLoginPaperRect({x:104,y:320,width:725,height:380});let rect,keys;
  const element={style:{},animate(frames){keys=frames;return{playState:'finished',cancel(){}}}};
  const stop=mountPaperPlacement({stage,anchor,element,kind:'login',requested:false,onRect:r=>{rect=r},Observer:null,window:new EventTarget()});
  assert.deepEqual(rect,expected);assert.ok(expected.width>680);assert.equal(keys,undefined);stop();
  const library={offsetLeft:72,offsetTop:650,clientWidth:380,clientHeight:213.75,offsetParent:stage};
  const end=mountPaperPlacement({stage,anchor:library,element,requested:true,previousRect:rect,onRect:r=>{rect=r},Observer:null,window:new EventTarget()});
  const target=fitPaperRect({x:72,y:650,width:380,height:213.75});
  assert.deepEqual(rect,target);assert.equal(keys[0].transform,paperMoveKeyframes(expected,target,PAPER_FOLD_MOTION)[0].transform);
  assert.equal(keys.at(-1).transform,'none');end();
});

test('reference desktop matches the Figma visible region rather than the padded raster dimensions',()=>{
  const r=fitLoginPaperRect({x:79.2,y:374,width:726.6,height:504.4,viewportHeight:915});
  const left=r.x+255*r.width/960,top=r.y+5*r.height/540,right=r.x+r.width,bottom=r.y+r.height;
  assert.ok(Math.abs(left-49)<3);assert.ok(Math.abs(top-474)<1e-7);
  assert.ok(Math.abs(right-765)<3);assert.ok(right-left>=680&&right-left<=720+1e-7);
  assert.ok(bottom>915&&bottom<1035, 'deliberate shallow crop at the screen bottom');
  assert.ok(848-right>75, 'separation from the Figma form start');
});

test('login placement reads the full viewport height while leaving hero and library fitting unchanged',()=>{
  const stage={clientHeight:915},anchor={offsetLeft:79.2,offsetTop:374,clientWidth:726.6,clientHeight:504.4,offsetParent:stage};
  const element={style:{}};let rect;
  const stop=mountPaperPlacement({stage,anchor,element,kind:'login',requested:false,onRect:r=>{rect=r},Observer:null,window:new EventTarget()});
  assert.deepEqual(rect,fitLoginPaperRect({x:79.2,y:374,width:726.6,height:504.4,viewportHeight:915}));stop();
  const normal=mountPaperPlacement({stage,anchor,element,requested:false,onRect:r=>{rect=r},Observer:null,window:new EventTarget()});
  assert.deepEqual(rect,fitPaperRect({x:79.2,y:374,width:726.6,height:504.4}));normal();
});

const sourceFrames = SOURCE_PAPER_INDICES.map(index => ({ index }));
function setupSource(options = {}) {
  return setup({ ready: Promise.resolve(sourceFrames), sequence: SOURCE_PAPER_SEQUENCE, ...options });
}

test('source sequence paints93timestamped poses through7000ms without assuming uniform30fps',async()=>{
  const c=setupSource();c.controller.start();await flush();
  for(const at of SOURCE_PAPER_TIMESTAMPS.slice(1))c.tickAt(at+.001);
  assert.deepEqual(c.painted,Array.from({length:93},(_,i)=>i));
  assert.equal(SOURCE_PAPER_TIMESTAMPS[1],185.81);
  assert.equal(SOURCE_PAPER_INDICES[c.painted.at(-1)],299);
  c.tickAt(6999);assert.equal(c.states.at(-1),'playing');assert.equal(c.painted.length,93);c.tickAt(7000);
  assert.equal(c.states.at(-1),'ended');assert.equal(c.timers.size,0);assert.equal(c.rafs.size,0);c.controller.dispose();
});
test('source timestamps preserve pose budgets, ordered frames and the explicit stable window',()=>{
  assert.equal(SOURCE_PAPER_TIMESTAMPS.length,93);assert.equal(new Set(SOURCE_PAPER_INDICES).size,93);
  SOURCE_PAPER_TIMESTAMPS.slice(1).forEach((at,i)=>assert.ok(at-SOURCE_PAPER_TIMESTAMPS[i]>=17-1e-6));
  assert.equal(paperFrameAt(185.809,SOURCE_PAPER_SEQUENCE),0);
  assert.equal(paperFrameAt(185.81,SOURCE_PAPER_SEQUENCE),1);
  assert.equal(paperFrameAt(1081.08,SOURCE_PAPER_SEQUENCE),SOURCE_PAPER_INDICES.indexOf(120));
  assert.equal(paperFrameAt(SOURCE_PAPER_ROLL_START_MS,SOURCE_PAPER_SEQUENCE),SOURCE_PAPER_INDICES.indexOf(150));
  assert.equal(paperFrameAt(6999,SOURCE_PAPER_SEQUENCE),92);
  assert.equal(7000-SOURCE_PAPER_TIMESTAMPS.at(-1),2400);
  assert.equal(SOURCE_PAPER_INDICES.filter(i=>i<150).length,16);
  assert.deepEqual(SOURCE_PAPER_INDICES.filter(i=>i>=150&&i<=225),Array.from({length:76},(_,i)=>150+i));
  assert.deepEqual(SOURCE_PAPER_TIMESTAMPS.slice(0,17),SOURCE_PAPER_OPENING_TIMESTAMPS);
});
test('dense rolling fills each source step within100ms and keeps stable-window paints unchanged',async()=>{
  const times=SOURCE_PAPER_TIMESTAMPS.slice(16,-1);
  assert.equal(times.length,76);
  times.slice(1).forEach((at,i)=>assert.ok(at-times[i]>17&&at-times[i]<100));
  const c=setupSource();c.controller.start();await flush();
  c.tickAt(4600);const paints=c.painted.length;
  for(const at of [4700,5000,6000,6999])c.tickAt(at);
  assert.equal(c.painted.length,paints);assert.equal(c.painted.at(-1),92);
  c.tickAt(7000);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
});
test('source decode latency and dropped display callbacks join the timestamp clock without replay',async()=>{
  const gate=deferred(),c=setupSource({ready:gate.promise,startedAt:-100});
  c.controller.start();c.advance(SOURCE_PAPER_ROLL_START_MS-100+.001);gate.resolve(sourceFrames);await flush();
  assert.deepEqual(c.painted,[SOURCE_PAPER_INDICES.indexOf(150)]);
  c.tickAt(SOURCE_PAPER_TIMESTAMPS[SOURCE_PAPER_INDICES.indexOf(200)]-100+.001);
  assert.equal(c.painted.at(-1),SOURCE_PAPER_INDICES.indexOf(200));
  c.tickAt(6900);assert.equal(c.states.at(-1),'ended');assert.equal(c.timers.size,0);c.controller.dispose();
});

test('rolling tail retains its moving poses before the explicit stable endpoint window',()=>{
  const at=index=>SOURCE_PAPER_TIMESTAMPS[SOURCE_PAPER_INDICES.indexOf(index)];
  assert.equal(at(188),2513.889);assert.equal(at(205),3127.778);assert.equal(at(225),4500);
  assert.ok((at(225)-at(188))/(at(225)-at(150))>=.60);
  assert.equal(at(299)-at(225),100);
  const tail=SOURCE_PAPER_INDICES.filter(index=>index>=188&&index<=225);
  assert.ok(tail.length>=14);assert.ok(tail.includes(218)&&tail.includes(222));
  let last=0;for(let t=0;t<=SOURCE_PAPER_ROLL_PROFILE.at(-1).at;t++){
    const p=paperMoveProgress(t,SOURCE_PAPER_ROLL_PROFILE);
    assert.ok(p>=last-1e-9&&p>=0&&p<=1);last=p;
  }
  assert.equal(SOURCE_PAPER_ROLL_PROFILE[0].velocity,0);
  assert.equal(SOURCE_PAPER_ROLL_PROFILE.at(-1).velocity,0);
});
test('expired source, malformed timestamps and failed or incomplete packs use a static endpoint',async()=>{
  for(const ready of [null,sourceFrames.slice(1),new Array(93),Promise.reject(Error('decode'))]){
    const c=setupSource({ready:Promise.resolve(ready)});c.controller.start();await flush();
    assert.equal(c.states.at(-1),'fallback');assert.equal(c.painted.length,0);c.controller.dispose();
  }
  const expired=setupSource({startedAt:-7100});expired.controller.start();await flush();
  assert.deepEqual(expired.states,['fallback']);assert.equal(expired.timers.size,0);expired.controller.dispose();
  for(const timestamps of [[0,0],[-1,100],[0,1400],[0,NaN]]){
    const c=setupSource({sequence:{durationMs:1400,frameCount:2,timestamps}});c.controller.start();await flush();
    assert.deepEqual(c.states,['fallback']);assert.equal(c.timers.size,0);c.controller.dispose();
  }
});
test('source hidden tab and disposal never extend the deadline or paint a late navigation',async()=>{
  const c=setupSource();c.controller.start();await flush();c.hidden(true);c.advance(900);c.hidden(false);
  assert.equal(c.painted.at(-1),paperFrameAt(900,SOURCE_PAPER_SEQUENCE));
  c.hidden(true);c.jumpClock(60000);c.hidden(false);assert.equal(c.states.at(-1),'ended');c.controller.dispose();
  const gate=deferred(),d=setupSource({ready:gate.promise});d.controller.start();d.controller.dispose();
  const count=d.states.length;gate.resolve(sourceFrames);await flush();d.tickAt(6000);
  assert.equal(d.states.length,count);assert.equal(d.painted.length,0);assert.equal(d.timers.size,0);
});
test('only a ready pointer arrival fromS02 plays source motion; direct/keyboard/rapid entry stays static',()=>{
  const base={screen:'S03',from:'S02',instant:false,libraryReady:true};
  assert.equal(shouldPlaySource(base),true);
  for(const patch of [{from:null},{from:'S03'},{instant:true},{libraryReady:false},{screen:'S04'}])
    assert.equal(shouldPlaySource({...base,...patch}),false);
});
test('source posters and cache ownership follow canonical endpoints and ignore stale playback keys',()=>{
  const base={screen:'S03',screenKey:'S03-2',enabled:true,requested:true,instant:false,playback:{key:'S03-1',phase:'ended'}};
  assert.equal(sourcePaperPresentation(base).phase,'loading');assert.equal(sourcePaperPresentation(base).start,true);
  const active=sourcePaperPresentation({...base,playback:{key:'S03-2',phase:'playing'}});
  assert.equal(active.playing,true);assert.equal(active.wantsFrames,true);
  for(const phase of ['ended','fallback']){
    const p=sourcePaperPresentation({...base,playback:{key:'S03-2',phase}});
    assert.equal(p.start,false);assert.equal(p.playing,false);assert.equal(p.wantsFrames,false);assert.equal(p.requested,false);
  }
  const library=sourcePaperPresentation({...base,screen:'S02',requested:false});
  assert.equal(library.start,true);assert.equal(library.wantsFrames,true);
  assert.equal(sourcePaperPresentation({...base,screen:'S02',enabled:false}).visible,false);
  assert.equal(sourcePaperPresentation({...base,instant:true}).start,false);
  assert.equal(sourcePaperPresentation({...base,instant:true}).wantsFrames,false);
  assert.equal(sourcePaperPresentation({...base,screen:'S04'}).visible,false);
});
test('a painted source canvas bridges poster decode without exposing a stale canvas on the next navigation',()=>{
  const p={playing:false,screenKey:'S03-2',paintedKey:'S03-2',posterReady:false};
  assert.equal(sourceCanvasVisible(p),true);
  assert.equal(sourceCanvasVisible({...p,posterReady:true}),false);
  assert.equal(sourceCanvasVisible({...p,screenKey:'S02-3'}),false);
  assert.equal(sourceCanvasVisible({...p,paintedKey:null}),false);
  assert.equal(sourceCanvasVisible({...p,playing:true,posterReady:true}),true);
});
test('larger source strip reaches the viewport edge and respects controls and screen limits',()=>{
  for(const [width,height]of[[1366,650],[1366,768],[1440,900],[1440,915],[1920,1080]]){
    const r=fitSourcePaperRect({width,height}),s=r.width/1440;
    assert.ok(Math.abs(r.height/s-350)<1e-7);assert.ok(r.y>=height*.60);
    assert.ok(r.y+r.height<=height-14+1e-7);assert.ok(r.x+r.width<=width+1e-7);
    assert.equal(r.x,0);
    assert.ok(Math.abs(r.height-height*.36)<1e-7);
    assert.ok(s<=1.15);
    const safe=fitSourcePaperRect({width,height,safeTop:height*.76});
    assert.ok(safe.y>=height*.76+12-1e-7);assert.ok(safe.width<=r.width);
  }
});
test('entry landing registers the paper left edge, visible height and foot to the canonicalS02 pose',()=>{
  for(const [width,height]of[[1366,650],[1440,915],[1920,1080]]){
    const r=fitLibraryPaperRect({width,height}),s=r.width/1440,p=fitEntryLandingRect({width,height}),old=p.width/960;
    assert.ok(Math.abs(p.x-(r.x+110*s))<1e-7);
    assert.ok(Math.abs(p.y+16*old-(r.y+60*s))<1e-7);
    assert.ok(Math.abs(p.y+507*old-(r.y+294*s))<1e-7);
  }
});

test('larger library paper uses gutter space while keeping its shadow and list clear',()=>{
  for(const [width,height] of [[1366,650],[1366,768],[1440,900],[1920,1080]]) {
    const r=fitLibraryPaperRect({width,height}),s=r.width/1440;
    const padding=Math.min(72,Math.max(28,width*.05)),gap=Math.min(48,Math.max(24,width*.035));
    const column=(Math.min(width,1440)-2*padding-11*gap)*5/12+4*gap;
    const left=Math.max(0,(width-1440)/2)+padding;
    const listStart=left+column+gap,contentLeft=Math.max(0,(width-1440)/2);
    const visibleLeft=r.x+110*s,visibleRight=r.x+652*s;
    assert.ok(visibleLeft<left&&visibleLeft>=left-24-1e-7);
    assert.ok(visibleRight<=listStart-16+1e-7);
    // Measured alpha>=1 bbox[68,55,657,304] includes the soft shadow.
    assert.ok(r.x+68*s>=contentLeft-1e-7);
    assert.ok(r.x+657*s<=listStart-10);
    assert.ok(542*s>column);
    assert.ok(r.y+r.height<=height-14);assert.ok(Math.abs(r.width/r.height-1440/350)<1e-7);
    if(height===650) assert.ok(542*s>=540&&542*s<=545);
    if(width===1440) assert.ok(Math.abs(542*s-568)<1e-7);
    // The seven-track list still has space for its bounded search plus tabs.
    const listWidth=Math.min(width,1440)-2*padding-column-gap;
    assert.ok(listWidth>=690);
  }
  const custom={width:1366,height:650,columnLeft:72,columnWidth:330,safeTop:430};
  const limited=fitLibraryPaperRect(custom),s=limited.width/1440;
  assert.ok(limited.y+60*s>=custom.safeTop+24-1e-7);
  assert.ok(Math.abs(limited.x+110*s-48)<1e-7);
});

test('landing and still use the same measured column and controls, ignoring transient transforms',()=>{
  const stage={clientWidth:1366,clientHeight:650};
  const grid={offsetLeft:42,offsetTop:90,offsetParent:stage};
  const column={offsetLeft:28,offsetTop:2,clientWidth:345,offsetParent:grid};
  const controls={offsetLeft:0,offsetTop:12,offsetHeight:148,offsetParent:column};
  const list={offsetLeft:430,offsetTop:2,clientWidth:700,offsetParent:grid};
  stage.querySelector=selector=>selector.includes('column')?column:selector.includes('list')?list:controls;
  const layout=readLibraryPaperLayout(stage);
  assert.deepEqual(layout,{width:1366,height:650,columnLeft:70,columnWidth:345,safeTop:252,listLeft:472});
  let rect;const element={style:{}};
  const stop=mountSourcePaperPlacement({stage,element,screen:'S02',onRect:r=>rect=r,Observer:null,window:new EventTarget()});
  assert.deepEqual(rect,fitLibraryPaperRect(layout));
  assert.ok(rect.x+657*rect.width/1440<layout.listLeft-10);
  const landing=fitEntryLandingRect(layout),oldScale=landing.width/960,s=rect.width/1440;
  assert.ok(Math.abs(landing.x-(rect.x+110*s))<1e-7);
  assert.ok(Math.abs(landing.y+507*oldScale-(rect.y+294*s))<1e-7);stop();
});

test('source placement starts at the S02 rectangle and settles by the1250ms roll entry',()=>{
  const start=fitLibraryPaperRect({width:1366,height:650});
  const end=fitSourcePaperRect({width:1366,height:650,safeTop:380});
  const keys=sourcePlacementKeyframes(start,end);
  const values=keys[0].transform.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g).map(Number);
  assert.ok(Math.abs(end.x+values[0]-start.x)<1e-7);
  assert.ok(Math.abs(end.y+values[1]-start.y)<1e-7);
  assert.ok(Math.abs(end.width*values[2]-start.width)<1e-7);
  assert.ok(Math.abs(end.height*values[2]-start.height)<1e-7);
  assert.equal(keys.at(-1).transform,'none');assert.equal(SOURCE_PAPER_PLACEMENT.at(-1).at,1250);
  let last=0;for(let at=0;at<=1400;at++) {
    const p=paperMoveProgress(at,SOURCE_PAPER_PLACEMENT);
    assert.ok(p>=last-1e-9&&p>=0&&p<=1);last=p;
  }
  assert.equal(paperMoveProgress(1250,SOURCE_PAPER_PLACEMENT),1);
});

test('horizontal placement reaches the viewport before the source ribbon first touches its edge',()=>{
  const edgeAt=SOURCE_PAPER_EDGE_PLACEMENT.at(-1).at;
  const firstPaperAt=SOURCE_PAPER_TIMESTAMPS[SOURCE_PAPER_INDICES.indexOf(105)];
  assert.equal(edgeAt,912.5);assert.ok(edgeAt<firstPaperAt);
  const settleAt=SOURCE_PAPER_PLACEMENT.at(-1).at;
  for(const [width,height] of [[1366,650],[1440,900],[1920,1080]]) {
    const start=fitLibraryPaperRect({width,height}),end=fitSourcePaperRect({width,height});
    const keys=sourcePlacementKeyframes(start,end);
    let previousX=start.x;
    for(const key of keys.slice(0,-1)) {
      const values=key.transform.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g).map(Number);
      const x=end.x+values[0],at=key.offset*settleAt;
      assert.ok(Math.abs(x)<=Math.abs(previousX)+1e-7);previousX=x;
      if(at>=edgeAt-1e-7) assert.equal(x,0);
    }
    const edge=keys.find(key=>Math.abs(key.offset*settleAt-edgeAt)<1e-7);
    assert.ok(edge);assert.notEqual(edge.transform,'none');
  }
});

test('source FLIP joins the epoch; initial observer notification does not cancel it; resize settles once',()=>{
  let callback,animation,options,plays=0,cancels=0,disconnected=false;
  class Observer{constructor(fn){callback=fn}observe(){}disconnect(){disconnected=true}}
  const stage={clientWidth:1366,clientHeight:650,querySelector:()=>null};
  const element={style:{},animate(keys,opts){plays++;options=opts;animation={playState:'running',cancel(){cancels++}};return animation}};
  const win=new EventTarget();
  const stop=mountSourcePaperPlacement({stage,element,requested:true,
    previousRect:fitLibraryPaperRect({width:1366,height:650}),startedAt:100,now:()=>300,Observer,window:win});
  assert.equal(animation.currentTime,200);assert.equal(options.duration,1250);assert.equal(plays,1);
  callback();assert.equal(cancels,0);
  stage.clientHeight=768;callback();assert.equal(cancels,1);assert.equal(plays,1);
  const target=fitSourcePaperRect({width:1366,height:768});
  assert.equal(element.style.top,`${target.y}px`);stop();assert.equal(disconnected,true);
  const prior=cancels;win.dispatchEvent(new Event('resize'));assert.equal(cancels,prior);
});

test('expired, direct and reduced source placement never start a late camera motion',()=>{
  const stage={clientWidth:1440,clientHeight:900,querySelector:()=>null};
  const element={style:{},animate(){assert.fail('unexpected animation')}};
  for(const opts of [{requested:true,startedAt:0,now:()=>1500},{requested:false}]) {
    const stop=mountSourcePaperPlacement({stage,element,previousRect:fitLibraryPaperRect({width:1440,height:900}),
      ...opts,Observer:null,window:new EventTarget()});
    assert.equal(element.style.width,`${fitSourcePaperRect({width:1440,height:900}).width}px`);stop();
  }
});

test('entry keeps its endpoint until the canonical poster is ready without treating it as playing',()=>{
  const base={screen:'S02',screenKey:'S02-new',from:'S01',instant:false,landingReady:false,
    playback:{key:'S02-new',phase:'ended'}};
  assert.equal(paperPresentation(base).holdLanding,true);
  assert.equal(paperPresentation(base).showMotion,false);
  assert.equal(paperPresentation({...base,landingReady:true}).holdLanding,false);
  assert.equal(paperPresentation({...base,playback:{key:'S02-old',phase:'ended'}}).holdLanding,false);
  assert.equal(paperPresentation({...base,instant:true}).holdLanding,false);
  assert.equal(paperPresentation({...base,from:'S03'}).holdLanding,false);
  assert.equal(paperPresentation({...base,playback:{key:'S02-new',phase:'fallback'}}).holdLanding,true);
});

test('leaving an in-flight source placement records its visible rectangle and cancels animation',()=>{
  let snapshot,cancelled=false;
  const stage={clientWidth:1366,clientHeight:650,querySelector:()=>null,
    getBoundingClientRect:()=>({left:10,top:20}),scrollLeft:0,scrollTop:4};
  const element={style:{},getBoundingClientRect:()=>({left:40,top:430,width:800,height:800*350/1440}),
    animate(){return{playState:'running',cancel(){cancelled=true}}}};
  const stop=mountSourcePaperPlacement({stage,element,requested:true,previousRect:fitLibraryPaperRect({width:1366,height:650}),
    startedAt:0,now:()=>200,onRect:r=>snapshot=r,Observer:null,window:new EventTarget()});
  stop();assert.equal(cancelled,true);assert.deepEqual(snapshot,{x:30,y:414,width:800,height:800*350/1440});
});
test('source placement uses untransformed layout offsets and responds to controls resizing with cleanup',()=>{
  let callback,disconnected=false;
  class Observer{constructor(fn){callback=fn}observe(){}disconnect(){disconnected=true}}
  const stage={clientWidth:1366,clientHeight:650};
  const parent={offsetTop:80,offsetParent:stage};
  const controls={offsetTop:30,offsetHeight:350,offsetParent:parent};
  stage.querySelector=()=>controls;
  const element={style:{}},win=new EventTarget();
  const stop=mountSourcePaperPlacement({stage,element,Observer,window:win});
  let expected=fitSourcePaperRect({width:1366,height:650,safeTop:460});
  assert.equal(element.style.top,`${expected.y}px`);assert.equal(element.style.visibility,'visible');
  controls.offsetHeight=390;callback();expected=fitSourcePaperRect({width:1366,height:650,safeTop:500});
  assert.equal(element.style.height,`${expected.height}px`);stop();assert.equal(disconnected,true);
});
