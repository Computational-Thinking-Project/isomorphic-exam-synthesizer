import React, { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { configMotionFrames, configMotionVideo } from './configMotionAssets.js';
import { createConfigCache } from './configMotionPlayback.js';
import { createConfigVideoPlayback } from './configVideoPlayback.js';
import { CONFIG_DURATION_MS, CONFIG_END_FRAME, configCamera, createConfigPainter, sourceConfigRect } from './configMotionLayout.js';

export default forwardRef(function ConfigMotionLayer({ stageRef, screen, screenKey,
  sourceComplete, requested, instant, navigation }, apiRef) {
  const canvasRef=useRef(null), layerRef=useRef(null), cacheRef=useRef(null), controllerRef=useRef(null);
  const videoRef=useRef(null);
  const painterRef=useRef(null), lastPaint=useRef(null), current=useRef(null);
  current.current={screen,screenKey,sourceComplete,requested,instant,navigation};
  const canPrepare=screen==='S04'||screen==='S03'&&sourceComplete;
  const stage=()=>stageRef.current||layerRef.current?.closest('[data-stage-screen]');
  const readSource=()=>{
    const root=stage(),node=root?.querySelector('[data-source-paper]');
    if(!node)return null;
    const r=node.getBoundingClientRect(),base=root.getBoundingClientRect();
    return {...sourceConfigRect({x:r.x-base.x,y:r.y-base.y,width:r.width}),
      viewportWidth:root.clientWidth,viewportHeight:root.clientHeight};
  };
  const phase=value=>{if(layerRef.current)layerRef.current.dataset.configPhase=value;};
  const releaseVideo=()=>{const video=videoRef.current;if(video){video.pause();video.removeAttribute('src');video.load();}};
  const hide=()=>{
    if(canvasRef.current)canvasRef.current.style.opacity='0';
    const root=stage();if(root)delete root.dataset.configArtwork;
  };
  const draw=(frame,slot,elapsed)=>{
    const root=stage(),canvas=canvasRef.current;
    if(!root||!canvas)throw Error('Config stage detached');
    const state=current.current,width=root.clientWidth,height=root.clientHeight;
    const start=state.screen==='S03'?readSource():state.navigation.configStart;
    const rect=state.screen==='S03'?start:configCamera(width,height,elapsed,start);
    if(!rect)throw Error('Source placement not ready');
    painterRef.current??=createConfigPainter(canvas);
    painterRef.current(frame,rect,width,height);
    canvas.style.opacity='1';root.dataset.configArtwork='canvas';
    lastPaint.current={slot,elapsed};
    layerRef.current.dataset.configSlot=String(slot);
    layerRef.current.dataset.configRect=JSON.stringify(rect);
  };
  const still=()=>{
    const state=current.current,cache=cacheRef.current;
    if(!cache||controllerRef.current)return;
    const slot=state.screen==='S03'?0:CONFIG_END_FRAME,frame=cache.get(slot);
    if(!frame&&cache.failed){hide();phase('fallback');return;}
    if(frame)try{draw(frame,slot,state.screen==='S03'?0:CONFIG_DURATION_MS);phase('still');}catch{hide();phase('fallback');}
  };
  useImperativeHandle(apiRef,()=>({
    prepare(){return {intent:'confirm-source',startedAt:performance.now(),configStart:readSource(),
      configReady:current.current.sourceComplete&&Boolean(cacheRef.current?.get(0)&&cacheRef.current?.get(CONFIG_END_FRAME))&&videoRef.current?.readyState>=2};},
    settle(){if(controllerRef.current)controllerRef.current.settle();else still();},
  }));

  useLayoutEffect(()=>{
    if(!canPrepare){hide();return;}
    const cache=createConfigCache(configMotionFrames,{
      capacity:2,
      onChange:()=>{if(cacheRef.current===cache)still();},
      onStats:stats=>{
        const layer=layerRef.current;if(!layer)return;
        layer.dataset.configCache=String(stats.live);layer.dataset.configPending=String(stats.pending);
        layer.dataset.configCachePeak=String(stats.peak);
        layer.dataset.configDecoder=stats.decoder;
      },
    });
    cacheRef.current=cache;
    if(current.current.screen==='S04')stage().dataset.configArtwork='preparing';
    cache.retain(current.current.screen==='S03'?[0,CONFIG_END_FRAME]:[CONFIG_END_FRAME]);
    return ()=>{cache.dispose();cacheRef.current=null;painterRef.current=null;lastPaint.current=null;hide();};
  },[canPrepare]);

  useLayoutEffect(()=>{
    const cache=cacheRef.current;
    if(!cache)return;
    if(screen==='S04'&&requested&&!instant&&cache.get(0)&&cache.get(CONFIG_END_FRAME)) {
      const controller=createConfigVideoPlayback({video:videoRef.current,startedAt:navigation.startedAt,draw,
        onFinish:()=>{const quality=videoRef.current.getVideoPlaybackQuality?.();
          if(quality){layerRef.current.dataset.configVideoFrames=String(quality.totalVideoFrames);
            layerRef.current.dataset.configVideoDropped=String(quality.droppedVideoFrames);}
          try{const end=cache.get(CONFIG_END_FRAME);if(!end)throw Error('Missing endpoint');draw(end,CONFIG_END_FRAME,CONFIG_DURATION_MS);cache.retain([CONFIG_END_FRAME]);}
          catch{hide();cache.dispose();}finally{releaseVideo();}},
        onState:value=>phase(value)});
      controllerRef.current=controller;
      controller.start();
    } else {cache.retain(screen==='S03'?[0,CONFIG_END_FRAME]:[CONFIG_END_FRAME]);still();
      if(screen==='S03'&&!instant&&!videoRef.current.getAttribute('src')){videoRef.current.src=configMotionVideo;videoRef.current.load();}}
    return ()=>{controllerRef.current?.dispose();controllerRef.current=null;};
  },[screenKey,canPrepare,requested,instant]);

  useLayoutEffect(()=>{
    if(!canPrepare)return;
    const resize=()=>{
      const last=lastPaint.current;if(!last)return;
      const frame=cacheRef.current?.get(last.slot)||(controllerRef.current&&videoRef.current?.readyState>=2?videoRef.current:null);
      if(frame)try{draw(frame,last.slot,last.elapsed);}catch{hide();}
    };
    const observer=new ResizeObserver(resize);const root=stage();if(root)observer.observe(root);
    return ()=>observer.disconnect();
  },[canPrepare]);

  useLayoutEffect(()=>{
    const video=videoRef.current;if(!video)return;
    if(canPrepare&&!instant&&(current.current.screen==='S03'||current.current.requested)){video.src=configMotionVideo;video.load();}
    else {video.pause();video.removeAttribute('src');video.load();}
    return ()=>{video.pause();video.removeAttribute('src');video.load();};
  },[canPrepare,instant]);

  return <div ref={layerRef} className="config-motion-layer" data-config-motion
    data-config-phase="idle" data-config-playback="native-video" data-config-requested={requested?'true':'false'} aria-hidden="true">
    <canvas ref={canvasRef} className="config-motion-canvas" style={{opacity:0}} />
    <video ref={videoRef} muted playsInline preload="auto" width={1440} height={810} style={{display:'none'}} />
  </div>;
});
