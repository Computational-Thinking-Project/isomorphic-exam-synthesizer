import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderWatermarkReview } from './paper-watermark-review.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ffmpeg=process.argv[2],ffprobe=path.join(path.dirname(ffmpeg),'ffprobe.exe');
const review=path.join(root,'reviews/paper-video-watermark-20261129');
const source=path.join(root,'assets/motion/s01-s02/frames-v001'),cleaned=path.join(root,'assets/motion/s01-s02/frames-clean-v002');
const oldReview=path.join(root,'reviews/paper-video-watermark-20261128');
const hasLegacyFrames=fs.existsSync(path.join(root,'assets/motion/s01-s02/frames-clean-v001'));
function run(exe,args){const r=spawnSync(exe,args,{maxBuffer:16*1024*1024,windowsHide:true});if(r.status!==0)throw Error(r.stderr?.toString()||r.error?.message);return r.stdout;}
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const audit=JSON.parse(fs.readFileSync(path.join(root,'reviews/paper-video-curation-20261128/audit.json'),'utf8'));
const old=JSON.parse(fs.readFileSync(path.join(oldReview,'manifest.json'),'utf8'));
const names=Array.from({length:300},(_,i)=>`frame-${String(i).padStart(4,'0')}.webp`);
if(JSON.stringify(fs.readdirSync(cleaned).sort())!==JSON.stringify(names))throw Error('Incomplete cleaned sequence');
const groups=new Map(),files=names.map((name,i)=>{
 const a=hash(path.join(source,name)),b=hash(path.join(cleaned,name));if(a!==audit.sourceFiles[i].sha256)throw Error('Original changed: '+name);
 if(hasLegacyFrames&&hash(path.join(root,'assets/motion/s01-s02/frames-clean-v001',name))!==old.files[i].cleanedSha256)throw Error('v001 changed: '+name);
 if(!groups.has(a))groups.set(a,[]);groups.get(a).push(b);
 return {name,sourceSha256:a,cleanedSha256:b,bytes:fs.statSync(path.join(cleaned,name)).size};
});
const repeated=[...groups.values()].filter(g=>g.length>1);
if(repeated.some(g=>new Set(g).size!==1))throw Error('Repeated inputs produced different outputs');
console.log(`Source hashes intact; legacy frames ${hasLegacyFrames?'verified':'retired'}; ${repeated.length}/${repeated.length} repeated-source groups identical.`);
const maskedHashes=dir=>run(ffmpeg,['-hide_banner','-loglevel','error','-framerate','30','-start_number','0','-i',path.join(dir,'frame-%04d.webp'),'-vf','format=rgb24,drawbox=x=1265:y=635:w=80:h=80:color=black:t=fill','-frames:v','300','-c:v','rawvideo','-f','framehash','-hash','sha256','pipe:1']).toString().split(/\r?\n/).filter(s=>s&&!s.startsWith('#')).map(s=>s.split(',').at(-1).trim());
const before=maskedHashes(source),after=maskedHashes(cleaned);
if(before.length!==300||after.length!==300||before.some((h,i)=>h!==after[i]))throw Error('Pixels outside ROI changed');
const crop=dir=>run(ffmpeg,['-hide_banner','-loglevel','error','-framerate','30','-start_number','0','-i',path.join(dir,'frame-%04d.webp'),'-vf','format=rgb24,crop=80:80:1265:635','-frames:v','300','-f','rawvideo','pipe:1']);
const support=run(ffmpeg,['-hide_banner','-loglevel','error','-i',path.join(review,'retouch-support.png'),'-vf','format=gray','-frames:v','1','-f','rawvideo','pipe:1']);
const a=crop(source),b=crop(cleaned);if(a.length!==5760000||b.length!==5760000||support.length!==6400)throw Error('Crop/mask size mismatch');
const changed=[],temporal=[];
for(let f=0;f<300;f++){
 let changes=0,sourceDelta=0,cleanDelta=0,n=0;
 for(let p=0;p<6400;p++){
  let different=false;for(let c=0;c<3;c++){
   const k=(f*6400+p)*3+c;if(!support[p]&&a[k]!==b[k])throw Error(`Outside support changed at ${f}/${p}`);
   if(a[k]!==b[k])different=true;
   if(f&&support[p]){sourceDelta+=Math.abs(a[k]-a[k-19200]);cleanDelta+=Math.abs(b[k]-b[k-19200]);n++;}
  }
  if(different)changes++;
 }
 changed.push(changes);if(f)temporal.push({frame:f,sourceRgbMad:sourceDelta/n,cleanRgbMad:cleanDelta/n});
}
console.log('300/300 RGB frames preserve all pixels outside the tight support mask.');
const movies=[{name:'candidate-clean-v002.mp4',count:211,rate:'211/8',seconds:8},{name:'full-clean-v002.mp4',count:300,rate:'30',seconds:10},{name:'pilot-v002-0120-0170.mp4',start:120,count:51,rate:'30',seconds:1.7}];
const probes=[];
for(const movie of movies){
 const dest=path.join(review,movie.name);if(!fs.existsSync(dest))run(ffmpeg,['-hide_banner','-loglevel','error','-n','-framerate',movie.rate,'-start_number',String(movie.start||0),'-i',path.join(cleaned,'frame-%04d.webp'),'-frames:v',String(movie.count),'-c:v','libx264','-crf','18','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart',dest]);
 const p=JSON.parse(run(ffprobe,['-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,nb_read_frames:format=duration','-of','json',dest]));
 if(p.streams[0].width!==1440||p.streams[0].height!==810||Number(p.streams[0].nb_read_frames)!==movie.count||Math.abs(Number(p.format.duration)-movie.seconds)>.002)throw Error('Video metadata mismatch: '+movie.name);
 probes.push({file:movie.name,sha256:hash(dest),...p});
}
const comparison=path.join(review,'comparison-corners.mp4');
if(!fs.existsSync(comparison)){
 const dirs=['frames-v001',...(hasLegacyFrames?['frames-clean-v001']:[]),'frames-clean-v002'];
 const filter=dirs.map((_,i)=>`[${i}:v]crop=120:120:1244:615,scale=360:360[p${i}]`).join(';')+';'+dirs.map((_,i)=>`[p${i}]`).join('')+`hstack=inputs=${dirs.length}[out]`;
 run(ffmpeg,['-hide_banner','-loglevel','error','-n',...dirs.flatMap(dir=>['-framerate','211/8','-start_number','0','-i',path.join(root,'assets/motion/s01-s02',dir,'frame-%04d.webp')]),'-filter_complex',filter,'-map','[out]','-frames:v','211','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',comparison]);
}
const comparisonProbe=JSON.parse(run(ffprobe,['-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,nb_read_frames:format=duration','-of','json',comparison]));
if(![720,1080].includes(comparisonProbe.streams[0].width)||comparisonProbe.streams[0].height!==360||Number(comparisonProbe.streams[0].nb_read_frames)!==211||Math.abs(Number(comparisonProbe.format.duration)-8)>.002)throw Error('Comparison video mismatch');
const polishFile=path.join(review,'island-polish.json');
const verification={frames:300,originalsUnchanged:300,previousVersionUnchanged:hasLegacyFrames?300:null,legacyFrameAssets:hasLegacyFrames?'verified':'removed-by-user',outsideRoiPixelIdenticalFrames:300,outsideSupportPixelIdenticalFrames:300,supportPixels:[...support].filter(Boolean).length,maxChangedPixels:Math.max(...changed),uniqueSourceImages:groups.size,repeatedSourceGroups:repeated.length,repeatedGroupsWithIdenticalOutputs:repeated.length,maskSha256:hash(path.join(review,'retouch-support.png')),alphaSha256:hash(path.join(review,'alpha-fitted.png')),polishedFrames:fs.existsSync(polishFile)?JSON.parse(fs.readFileSync(polishFile,'utf8')).records.length:0,previewSha256:hash(path.join(root,'PREVIEW.html')),movies:probes,comparisonVideo:comparisonProbe,browserPlayback:'not-tested',visualStatus:'improved-review-candidate',approved:false};
fs.writeFileSync(path.join(review,'verification.json'),JSON.stringify(verification,null,2)+'\n');
fs.writeFileSync(path.join(review,'manifest.json'),JSON.stringify({version:'clean-v002',approved:false,status:'pending-user-review',source:'assets/motion/s01-s02/frames-v001',output:'assets/motion/s01-s02/frames-clean-v002',size:[1440,810],sourceFps:30,frames:300,encoding:'lossless WebP',processingFile:'processing.json',polishFile:'island-polish.json',verificationFile:'verification.json',files},null,2)+'\n');
fs.writeFileSync(path.join(review,'temporal-metrics.json'),JSON.stringify({note:'RGB change inside the repair mask, not a perceptual quality score. Zero drift on repeated inputs is enforced separately.',frames:temporal},null,2)+'\n');
fs.copyFileSync(path.join(oldReview,'calibration/LICENSE.txt'),path.join(review,'MASK_LICENSE.txt'));
fs.copyFileSync(path.join(oldReview,'calibration/PROVENANCE.md'),path.join(review,'MASK_PROVENANCE.md'));
const html=renderWatermarkReview({verification,hasLegacyFrames,comparisonColumns:comparisonProbe.streams[0].width/360});
new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
fs.writeFileSync(path.join(review,'REVIEW.html'),html);
fs.writeFileSync(path.join(review,'README.md'),"# S01–S02 v002\n\nCurrent clean frames: assets/motion/s01-s02/frames-clean-v002. UI runtime: assets/motion/s01-s02/ui-alpha-v001 (33 RGBA frames / 1.1 seconds). Original inputs: frames-v001 (retained as source, not an old output). Legacy clean-v001 assets were deleted at the user's request.\n\nREVIEW.html compares original and v002 frames. The previously encoded comparison video retains its original/v001/v002 history. No old frame directory is required by this verifier; if the comparison video is regenerated without legacy frames, it compares original/v002. UI integration is in PREVIEW.html; visual approval remains pending.\n\nProcessing: refine-paper-alpha-v002.mjs, retouch-paper-watermark-v002.mjs, polish-paper-islands-v002.mjs --apply, verify-paper-watermark-v002.mjs. Each takes ffmpeg.exe as the first argument. Keep calibration/license resources in the old review; those are calibration inputs, not old motion assets.\n\nSee verification.json for current RGB/hash/metadata checks; browser playback is not tested. Crop, opaque background and minor repaired-edge/color defects remain.\n");
console.log(JSON.stringify({...verification,movies:probes.map(x=>({file:x.file,duration:x.format.duration,frames:x.streams[0].nb_read_frames})),cleanedBytes:files.reduce((s,f)=>s+f.bytes,0)}));
