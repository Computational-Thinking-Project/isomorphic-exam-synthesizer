import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ffmpeg=process.argv[2];
const review=path.join(root,'reviews/paper-video-watermark-20261129');
const source=path.join(root,'assets/motion/s01-s02/frames-v001');
const output=path.join(root,'assets/motion/s01-s02/frames-clean-v002');
fs.mkdirSync(path.join(review,'samples'),{recursive:true});
function run(args,input){const r=spawnSync(ffmpeg,['-hide_banner','-loglevel','error',...args],{input,maxBuffer:48*1024*1024,windowsHide:true});if(r.status!==0)throw Error(r.stderr?.toString()||r.error?.message);return r.stdout;}
const mask=run(['-i',path.join(review,'alpha-fitted.png'),'-vf','format=gray','-frames:v','1','-f','rawvideo','pipe:1']);
const raw=run(['-framerate','30','-start_number','0','-i',path.join(source,'frame-%04d.webp'),'-vf','format=rgb24,crop=200:200:1205:575','-frames:v','300','-f','rawvideo','pipe:1']);
if(raw.length!==36000000)throw Error('Incomplete source sequence');
const audit=JSON.parse(fs.readFileSync(path.join(root,'reviews/paper-video-curation-20261128/audit.json'),'utf8'));
const radius=Number(process.argv.find(s=>s.startsWith('--radius='))?.split('=')[1]||3);
const band=new Uint8Array(6400),support=new Uint8Array(6400);
for(let y=2;y<78;y++)for(let x=2;x<78;x++){
 const inside=mask[y*80+x]>=12;let min=99;
 for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
  if((mask[(y+dy)*80+x+dx]>=12)!==inside)min=Math.min(min,Math.hypot(dx,dy));
 }
 if(min<=radius)band[y*80+x]=1;
 support[y*80+x]=mask[y*80+x]>0||band[y*80+x]?255:0;
}
const neighbours=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
const directions=JSON.parse(fs.readFileSync(path.join(root,'reviews/paper-video-watermark-20261128/direction-plan.json'),'utf8')).plan;
function profileRepair(pixels,frame){
 const axis=directions[frame].axis,at=(along,normal,c)=>axis==='x'?pixels[((normal+60)*200+along+60)*3+c]:pixels[((along+60)*200+normal+60)*3+c];
 const left=Array.from({length:80},(_,n)=>[0,1,2].map(c=>at(0,n,c))),right=Array.from({length:80},(_,n)=>[0,1,2].map(c=>at(79,n,c)));
 const grad=(p,n,c)=>(p[Math.min(79,n+1)][c]-p[Math.max(0,n-1)][c])/2;
 const dp=new Float64Array(6400).fill(Infinity),prev=new Uint8Array(6400);
 for(let i=0;i<80;i++)for(let j=0;j<80;j++){
  let cost=0;for(let c=0;c<3;c++)cost+=.1*(left[i][c]-right[j][c])**2+3*(grad(left,i,c)-grad(right,j,c))**2;
  const k=i*80+j;if(i===0&&j===0){dp[k]=cost;continue;}
  const options=[i&&j?dp[k-81]:Infinity,i?dp[k-80]+6:Infinity,j?dp[k-1]+6:Infinity];let best=0;if(options[1]<options[best])best=1;if(options[2]<options[best])best=2;dp[k]=cost+options[best];prev[k]=best;
 }
 let i=79,j=79;const route=[];while(true){route.push([i,j]);if(!i&&!j)break;const p=prev[i*80+j];if(p===0){i--;j--;}else if(p===1)i--;else j--;}
 route.reverse();
 const predicted=new Float64Array(19200),target=Float64Array.from({length:19200},(_,i)=>pixels[((Math.floor(i/3/80)+60)*200+(Math.floor(i/3)%80)+60)*3+i%3]);
 for(let along=0;along<80;along++){
  const t=along/79,mapped=route.map(([a,b])=>({n:a*(1-t)+b*t,rgb:[0,1,2].map(c=>left[a][c]*(1-t)+right[b][c]*t)}));let k=0;
  for(let normal=0;normal<80;normal++){while(k<mapped.length-2&&mapped[k+1].n<normal)k++;const a=mapped[k],b=mapped[k+1],f=Math.max(0,Math.min(1,(normal-a.n)/Math.max(.0001,b.n-a.n))),idx=axis==='x'?normal*80+along:along*80+normal;
   for(let c=0;c<3;c++)predicted[idx*3+c]=a.rgb[c]*(1-f)+b.rgb[c]*f;
  }
 }
 const delta=Float64Array.from(target,(v,k)=>v-predicted[k]),ids=[];for(let p=0;p<6400;p++)if(support[p]){ids.push(p);for(let c=0;c<3;c++)delta[p*3+c]=0;}
 for(let iter=0;iter<350;iter++){let change=0;for(const p of ids)for(let c=0;c<3;c++){const k=p*3+c,mean=(delta[k-3]+delta[k+3]+delta[k-240]+delta[k+240])/4,v=delta[k]+1.6*(mean-delta[k]);change=Math.max(change,Math.abs(v-delta[k]));delta[k]=v;}if(change<.005)break;}
 const patch=Buffer.alloc(19200);for(let p=0;p<6400;p++)for(let c=0;c<3;c++){const k=p*3+c;patch[k]=Math.max(0,Math.min(255,Math.round(support[p]?predicted[k]+delta[k]:target[k])));}
 return patch;
}
function repair(pixels){
 const corrected=Float64Array.from(pixels),filled=new Float64Array(6400*3),indices=[];
 for(let y=0;y<80;y++)for(let x=0;x<80;x++)for(let c=0;c<3;c++){
  const i=y*80+x,j=((y+60)*200+x+60)*3+c,a=mask[i]/255;
  corrected[j]=(pixels[j]-255*a)/(1-a);
  filled[i*3+c]=corrected[j];
 }
 const luma=(x,y)=>{const j=(y*200+x)*3;return .2126*corrected[j]+.7152*corrected[j+1]+.0722*corrected[j+2];};
 const weights=new Float64Array(6400*8);
 for(let y=4;y<76;y++)for(let x=4;x<76;x++)if(band[y*80+x]){
  const i=y*80+x;indices.push(i);let xx=0,xy=0,yy=0;
  for(let dy=-8;dy<=8;dy+=2)for(let dx=-8;dx<=8;dx+=2){
   const sx=x+dx,sy=y+dy;if(sx>=0&&sy>=0&&sx<80&&sy<80&&band[sy*80+sx])continue;
   const gx=(luma(x+60+dx+1,y+60+dy)-luma(x+60+dx-1,y+60+dy))/2;
   const gy=(luma(x+60+dx,y+60+dy+1)-luma(x+60+dx,y+60+dy-1))/2;
   xx+=gx*gx;xy+=gx*gy;yy+=gy*gy;
  }
  const angle=.5*Math.atan2(2*xy,xx-yy)+Math.PI/2,tx=Math.cos(angle),ty=Math.sin(angle);
  const coherence=Math.hypot(xx-yy,2*xy)/Math.max(1,xx+yy);
  neighbours.forEach(([dx,dy],n)=>{weights[i*8+n]=(.2+2.8*coherence*(tx*dx+ty*dy)**2/(dx*dx+dy*dy))/(dx*dx+dy*dy);});
 }
 for(let iter=0;iter<220;iter++){
  let change=0;
  for(const i of indices){let sum=0;const rgb=[0,0,0];neighbours.forEach(([dx,dy],n)=>{const w=weights[i*8+n],j=(i+dy*80+dx)*3;sum+=w;for(let c=0;c<3;c++)rgb[c]+=filled[j+c]*w;});for(let c=0;c<3;c++){const j=i*3+c,v=rgb[c]/sum;change=Math.max(change,Math.abs(v-filled[j]));filled[j]=v;}}
  if(change<.003)break;
 }
 const patch=Buffer.alloc(19200);for(let i=0;i<6400;i++)for(let c=0;c<3;c++)patch[i*3+c]=Math.max(0,Math.min(255,Math.round(filled[i*3+c])));
 return patch;
}
const selected=process.argv.includes('--pilot')?[...new Set([0,60,100,...Array.from({length:51},(_,i)=>120+i),210,299])]:Array.from({length:300},(_,i)=>i);
const cache=new Map(),records=[],patches=Buffer.alloc(5760000);
for(const frame of selected){
 const name=`frame-${String(frame).padStart(4,'0')}.webp`,hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(source,name))).digest('hex');
 if(hash!==audit.sourceFiles[frame].sha256)throw Error('Source changed: '+name);
 const repeated=cache.has(hash);if(!repeated){
  const pixels=raw.subarray(frame*120000,(frame+1)*120000);let patch;
  if(process.argv.includes('--profile'))patch=profileRepair(pixels,frame);
  else if(frame<=139)patch=repair(pixels);
  else if(frame>=146)patch=profileRepair(pixels,frame);
  else{const a=repair(pixels),b=profileRepair(pixels,frame),t=(frame-139)/7,w=t*t*(3-2*t);patch=Buffer.from(Array.from(a,(v,i)=>Math.round(v*(1-w)+b[i]*w)));}
  cache.set(hash,patch);
 }
 const patch=cache.get(hash);patch.copy(patches,frame*19200);records.push({frame,sourceSha256:hash,reused:repeated});
}
const filter='[0:v]format=rgb24[base];[1:v]format=rgb24[patch];[base][patch]overlay=x=1265:y=635:format=rgb,format=rgba[out]';
if(process.argv.includes('--pilot')){
 for(const frame of selected){const id=String(frame).padStart(4,'0');run(['-y','-i',path.join(source,`frame-${id}.webp`),'-f','rawvideo','-pixel_format','rgb24','-video_size','80x80','-i','pipe:0','-filter_complex',filter,'-map','[out]','-frames:v','1',path.join(review,'samples',`${process.argv.includes('--profile')?'profile':'refined'}-${id}.png`)],patches.subarray(frame*19200,(frame+1)*19200));}
}else{
 if(fs.existsSync(output))throw Error('Refusing to overwrite output');fs.mkdirSync(output);
 run(['-n','-framerate','30','-start_number','0','-i',path.join(source,'frame-%04d.webp'),'-f','rawvideo','-pixel_format','rgb24','-video_size','80x80','-framerate','30','-i','pipe:0','-filter_complex',filter,'-map','[out]','-frames:v','300','-c:v','libwebp','-lossless','1','-quality','75','-compression_level','4','-pix_fmt','bgra','-fps_mode','passthrough','-start_number','0',path.join(output,'frame-%04d.webp')],patches);
}
run(['-y','-f','rawvideo','-pixel_format','gray','-video_size','80x80','-i','pipe:0','-frames:v','1',path.join(review,'retouch-support.png')],Buffer.from(support));
fs.writeFileSync(path.join(review,process.argv.includes('--pilot')?'pilot-processing.json':'processing.json'),JSON.stringify({version:'clean-v002',frames:selected.length,uniqueSources:cache.size,roi:{x:1265,y:635,width:80,height:80},radius,supportPixels:[...support].filter(Boolean).length,contourPixels:[...band].filter(Boolean).length,method:process.argv.includes('--profile')?'Rejected profile-only experiment':'Fixed alpha inversion and narrow contour repair through frame 139; profile alignment and Poisson correction from frame 146; smooth blend across 140–145. Exact source SHA256 cache for repeated frames.',records,approved:false},null,2)+'\n');
console.log(JSON.stringify({frames:selected.length,unique:cache.size,radius}));
