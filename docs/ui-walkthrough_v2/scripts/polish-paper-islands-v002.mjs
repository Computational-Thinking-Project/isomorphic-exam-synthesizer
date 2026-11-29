import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),ffmpeg=process.argv[2];
const review=path.join(root,'reviews/paper-video-watermark-20261129'),dir=path.join(root,'assets/motion/s01-s02/frames-clean-v002');
const backup=path.join(review,'pre-island-polish'),processed=new Map(),records=[];
if(process.argv.includes('--apply')&&fs.existsSync(path.join(review,'island-polish.json')))throw Error('Polish already applied; use the archived before-images for rollback.');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function run(args,input){const r=spawnSync(ffmpeg,['-hide_banner','-loglevel','error',...args],{input,maxBuffer:8*1024*1024,windowsHide:true});if(r.status!==0)throw Error(r.stderr?.toString());return r.stdout;}
const mask=run(['-i',path.join(review,'retouch-support.png'),'-vf','format=gray','-frames:v','1','-f','rawvideo','pipe:1']);
const raw=run(['-framerate','30','-start_number','0','-i',path.join(dir,'frame-%04d.webp'),'-vf','format=rgb24,crop=80:80:1265:635','-frames:v','300','-f','rawvideo','pipe:1']);
if(raw.length!==5760000)throw Error('Incomplete frames');
const source=JSON.parse(fs.readFileSync(path.join(root,'reviews/paper-video-curation-20261128/audit.json'),'utf8')).sourceFiles.map(f=>({...f,sourceSha256:f.sha256}));
// Visually confirmed isolated highlight under the upper fold, frames 176–189.
// Other bright paper-edge components are intentionally retained.
for(let frame=176;frame<=189;frame++){
 const file=path.join(dir,source[frame].name),sourceHash=source[frame].sourceSha256;
 if(processed.has(sourceHash)){const first=processed.get(sourceHash);if(first.changed){if(!process.argv.includes('--apply'))continue;fs.copyFileSync(file,path.join(backup,source[frame].name));fs.copyFileSync(first.file,file);records.push({frame,cachedFrom:first.frame,pixels:first.pixels});}continue;}
 const pixels=raw.subarray(frame*19200,(frame+1)*19200),lum=Float64Array.from({length:6400},(_,i)=>.2126*pixels[i*3]+.7152*pixels[i*3+1]+.0722*pixels[i*3+2]),bad=new Uint8Array(6400);
 for(let threshold=170;threshold<=250;threshold+=4){
  const seen=new Uint8Array(6400);
  for(let start=0;start<6400;start++)if(!seen[start]&&lum[start]>threshold){
   const queue=[start],component=[];seen[start]=1;let inside=true;
   for(let k=0;k<queue.length;k++){const p=queue[k],x=p%80,y=Math.floor(p/80);component.push(p);if(!mask[p]||x===0||y===0||x===79||y===79)inside=false;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy,n=ny*80+nx;if(nx<0||nx>=80||ny<0||ny>=80||seen[n]||lum[n]<=threshold)continue;seen[n]=1;queue.push(n);}
   }
   if(inside&&component.length<=60&&component.every(p=>Math.floor(p/80)<32))for(const p of component)bad[p]=1;
  }
 }
 const expanded=Uint8Array.from(bad);for(let p=0;p<6400;p++)if(bad[p])for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const q=p+dy*80+dx;if(mask[q])expanded[q]=1;}
 const ids=[];for(let p=0;p<6400;p++)if(expanded[p])ids.push(p);
 processed.set(sourceHash,{frame,file,changed:!!ids.length,pixels:ids.length});if(!ids.length)continue;
 records.push({frame,pixels:ids.length});
 const values=Float64Array.from(pixels);for(let iter=0;iter<180;iter++){let delta=0;for(const p of ids)for(let c=0;c<3;c++){const k=p*3+c,v=(values[k-3]+values[k+3]+values[k-240]+values[k+240])/4;delta=Math.max(delta,Math.abs(v-values[k]));values[k]=v;}if(delta<.003)break;}
 const patch=Buffer.alloc(values.length);
 for(let k=0;k<patch.length;k++)patch[k]=Math.max(0,Math.min(255,Math.round(values[k])));
 if(process.argv.includes('--apply')){
  fs.mkdirSync(backup,{recursive:true});fs.copyFileSync(file,path.join(backup,source[frame].name));
  const temp=path.join(backup,'polished-'+source[frame].name);
  run(['-n','-i',file,'-f','rawvideo','-pixel_format','rgb24','-video_size','80x80','-i','pipe:0','-filter_complex','[0:v]format=rgb24[base];[1:v]format=rgb24[patch];[base][patch]overlay=x=1265:y=635:format=rgb,format=rgba[out]','-map','[out]','-frames:v','1','-c:v','libwebp','-lossless','1','-quality','75','-compression_level','4','-pix_fmt','bgra',temp],patch);
  fs.copyFileSync(temp,file);
 }
}
if(process.argv.includes('--apply')){
 for(const name of ['candidate-clean-v002.mp4','full-clean-v002.mp4','pilot-v002-0120-0170.mp4','comparison-corners.mp4']){const p=path.join(review,name);if(fs.existsSync(p))fs.renameSync(p,path.join(backup,name));}
 fs.writeFileSync(path.join(review,'island-polish.json'),JSON.stringify({method:'Target visually confirmed isolated highlights in frames 176–189, in the top 32 rows of the repair region. Remove only small bright components wholly inside the repair mask. Harmonic RGB fill; outside mask unchanged; repeated source frames copied byte-for-byte.',records,backup:'pre-island-polish',approved:false},null,2)+'\n');
}
console.log(JSON.stringify({apply:process.argv.includes('--apply'),affected:records.length,records}));
