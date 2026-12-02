import { configFrameAt, CONFIG_DURATION_MS, CONFIG_END_FRAME, CONFIG_FRAME_COUNT } from './configMotionLayout.js';

async function decodeBitmap(url, signal, { poster }={}) {
  const response=await fetch(url,{signal});
  if(!response.ok)throw Error('Config frame request failed');
  // Moving artwork uploads at960x540; exact start/end posters keep1440x810.
  // Encoded source payloads remain untouched and typography stays native DOM.
  const bitmap=await createImageBitmap(await response.blob(),poster?{}:
    {resizeWidth:960,resizeHeight:540,resizeQuality:'high'});
  if(signal.aborted){bitmap.close();throw Error('Cancelled config decode');}
  return bitmap;
}
const releaseImage=image=>{
  if(!image)return;
  if(typeof image.close==='function')image.close();
  else {image.onload=image.onerror=null;image.src='';}
};

// Encoded URLs are shared across duplicate slots. Pending decoders remain in
// the capacity count until they settle, even after a seek makes them obsolete.
export function createConfigCache(urls, { capacity=11, concurrency=2,
  Image: ImageType=globalThis.Image, decodeFrame=globalThis.createImageBitmap?decodeBitmap:null,
  onChange=()=>{}, onStats=()=>{} }={}) {
  const entries=new Map(); let wanted=[], stopped=false, failed=false, pending=0, peak=0;
  const stats=()=>{ peak=Math.max(peak,entries.size);onStats({live:entries.size,pending,peak,capacity,failed,
    decoder:decodeFrame?'bitmap':'image'}); };
  const release=(url,entry)=>{entry.cancel?.();releaseImage(entry.image);entries.delete(url);};
  const pump=()=>{
    if(stopped)return;
    for(const [url,entry] of entries) if(entry.ready&&!wanted.includes(url))release(url,entry);
    if(failed){stats();return;}
    for(const url of wanted) {
      if(entries.has(url))continue;
      if(pending>=concurrency||entries.size>=capacity)break;
      if(!url){failed=true;onChange();break;}
      const entry={image:null,ready:false};entries.set(url,entry);pending++;
      let loaded;
      if(decodeFrame){
        const abort=new AbortController();entry.cancel=()=>abort.abort();
        loaded=Promise.resolve().then(()=>decodeFrame(url,abort.signal,{poster:url===urls[0]||url===urls[CONFIG_END_FRAME]}));
      }else{
        const image=new ImageType();entry.image=image;image.decoding='async';
        loaded=typeof image.decode==='function'
          ? (image.src=url,Promise.resolve().then(()=>image.decode()).then(()=>image))
          : new Promise((resolve,reject)=>{image.onload=()=>resolve(image);image.onerror=reject;image.src=url;});
      }
      loaded.then(image=>{
        pending--;
        if(stopped){releaseImage(image);return;}
        entry.image=image;
        entry.ready=true;
        if(!wanted.includes(url))release(url,entry);
        stats();onChange();pump();
      },()=>{
        pending--;if(stopped)return;
        // An obsolete decoder failing must not poison a later seek.
        const required=wanted.includes(url);release(url,entry);
        if(required)failed=true;
        stats();onChange();pump();
      });
    }
    stats();
  };
  return {
    retain(indices){if(stopped)return;wanted=[...new Set(indices.map(i=>urls[i]))].slice(0,capacity);pump();},
    window(slot){
      const indices=[slot,CONFIG_END_FRAME];
      for(let n=1;n<=8;n++)if(slot+n<CONFIG_FRAME_COUNT)indices.push(slot+n);
      for(let n=1;n<=2;n++)if(slot-n>=0)indices.push(slot-n);
      this.retain(indices);
    },
    get(slot){return entries.get(urls[slot])?.ready?entries.get(urls[slot]).image:null;},
    get failed(){return failed;},
    get size(){return entries.size;},
    dispose(){if(stopped)return;stopped=true;wanted=[];
      for(const [url,entry] of entries)release(url,entry);stats();},
  };
}

export function createConfigPlayback({ cache, draw, startedAt, onState=()=>{},
  now=()=>performance.now(), requestFrame=callback=>requestAnimationFrame(callback),
  cancelFrame=id=>cancelAnimationFrame(id), setTimer=setTimeout, clearTimer=clearTimeout,
  document:doc=globalThis.document, durationMs=CONFIG_DURATION_MS }={}) {
  let active=false, disposed=false, started=false, raf, timer, missedAt=null, lastSlot=-1, lastImage;
  const stop=()=>{if(raf!==undefined)cancelFrame(raf);if(timer!==undefined)clearTimer(timer);raf=timer=undefined;};
  const settle=(reason='ended',detail='')=>{
    if(disposed||!active)return;active=false;stop();
    doc?.removeEventListener('visibilitychange',visibility);
    try {const end=cache.get(CONFIG_END_FRAME);if(!end)throw Error('Endpoint not ready');draw(end,CONFIG_END_FRAME,durationMs);cache.retain([CONFIG_END_FRAME]);onState(reason,detail);}
    catch(error) {cache.dispose();onState('fallback',error.message);}
  };
  const tick=()=>{
    raf=undefined;if(!active||disposed)return;
    const elapsed=Math.max(0,now()-startedAt);
    if(elapsed>=durationMs){settle();return;}
    if(doc?.hidden){cache.retain([CONFIG_END_FRAME]);onState('paused');return;}
    const slot=configFrameAt(elapsed);cache.window(slot);
    if(cache.failed){settle('fallback','decode-error');return;}
    const frame=cache.get(slot);
    if(frame){
      missedAt=null;
      try {
        // After camera placement settles, repeated30fps slots and60Hz display
        // callbacks do not require another full-size canvas upload.
        if(frame!==lastImage||elapsed<=1250)draw(frame,slot,elapsed);
        lastImage=frame;lastSlot=slot;onState('playing');
      }
      catch(error) {settle('fallback','draw: '+error.message);return;}
    } else {
      missedAt??=now();
      if(now()-missedAt>500){settle('fallback','decode-gap');return;}
    }
    raf=requestFrame(tick);
  };
  const visibility=()=>{if(raf!==undefined)cancelFrame(raf);raf=undefined;tick();};
  return {
    start(){if(started||disposed)return;started=true;active=true;doc?.addEventListener('visibilitychange',visibility);
      timer=setTimer(()=>{if(doc?.hidden)onState('paused');else settle();},Math.max(0,startedAt+durationMs-now()));
      if(!doc?.hidden&&now()-startedAt<1250&&cache.get(0)) {
        try{draw(cache.get(0),0,Math.max(0,now()-startedAt));lastSlot=0;lastImage=cache.get(0);}catch{settle('fallback');return;}
      }
      tick();},
    settle,
    dispose(){disposed=true;active=false;stop();doc?.removeEventListener('visibilitychange',visibility);},
  };
}
