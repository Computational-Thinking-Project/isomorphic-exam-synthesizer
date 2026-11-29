import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ffmpeg=process.argv[2];
const review=path.join(root,'reviews/paper-video-watermark-20261129');
const previous=path.join(root,'reviews/paper-video-watermark-20261128');
const source=path.join(root,'assets/motion/s01-s02/frames-v001');
fs.mkdirSync(path.join(review,'samples'),{recursive:true});
function run(args,input){const r=spawnSync(ffmpeg,['-hide_banner','-loglevel','error',...args],{input,maxBuffer:16*1024*1024,windowsHide:true});if(r.status!==0)throw Error(r.stderr?.toString());return r.stdout;}
function solve(matrix,vector){const a=matrix.map((row,i)=>[...row,vector[i]]);for(let col=0;col<6;col++){let pivot=col;for(let row=col+1;row<6;row++)if(Math.abs(a[row][col])>Math.abs(a[pivot][col]))pivot=row;[a[col],a[pivot]]=[a[pivot],a[col]];const divisor=a[col][col];for(let j=col;j<=6;j++)a[col][j]/=divisor;for(let row=0;row<6;row++)if(row!==col){const f=a[row][col];for(let j=col;j<=6;j++)a[row][j]-=f*a[col][j];}}return a.map(row=>row[6]);}
const basis=(x,y)=>{x=(x-40)/40;y=(y-40)/40;return [1,x,y,x*x,x*y,y*y];};
const num=new Float64Array(6400),den=new Float64Array(6400);
for(const frame of [0,5,10,15,20,25,30,35,40,50,60]){
 const pixels=run(['-i',path.join(source,`frame-${String(frame).padStart(4,'0')}.webp`),'-vf','format=rgb24,crop=80:80:1265:635','-frames:v','1','-f','rawvideo','pipe:1']);
 const rows=[],values=[[],[],[]];
 for(let y=1;y<79;y++)for(let x=1;x<79;x++){if(x>26+.55*y||(x>=9&&x<=71&&y>=9&&y<=71))continue;rows.push(basis(x,y));for(let c=0;c<3;c++)values[c].push(pixels[(y*80+x)*3+c]);}
 const matrix=Array.from({length:6},()=>Array(6).fill(0));for(const b of rows)for(let i=0;i<6;i++)for(let j=0;j<6;j++)matrix[i][j]+=b[i]*b[j];
 const coeffs=values.map(channel=>solve(matrix,Array.from({length:6},(_,i)=>rows.reduce((s,b,n)=>s+b[i]*channel[n],0))));
 for(let y=1;y<79;y++)for(let x=1;x<79;x++){if(x>27+.55*y)continue;const b=basis(x,y),i=y*80+x;for(let c=0;c<3;c++){const clean=coeffs[c].reduce((s,v,j)=>s+v*b[j],0),span=255-clean;num[i]+=(pixels[i*3+c]-clean)*span;den[i]+=span*span;}}
}
const samples=[];for(let y=5;y<75;y++)for(let x=5;x<75;x++)if(den[y*80+x]>0)samples.push({x,y,a:num[y*80+x]/den[y*80+x]});
let winner;
for(const name of ['bg_b_96_png','bg_96_png','bg_b_36_png','bg_48_png']){
 const template=run(['-i',path.join(previous,'calibration',name+'.png'),'-vf','scale=96:96:flags=lanczos,format=gray','-frames:v','1','-f','rawvideo','pipe:1']);
 const at=(x,y)=>{if(x<0||y<0||x>=95||y>=95)return 0;const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;return ((1-fy)*((1-fx)*template[iy*96+ix]+fx*template[iy*96+ix+1])+fy*((1-fx)*template[(iy+1)*96+ix]+fx*template[(iy+1)*96+ix+1]))/255;};
 const value=(p,x,y)=>Math.pow(Math.max(0,at((x-39.5-p.x)*96/p.sx+47.5,(y-39.5-p.y)*96/p.sy+47.5)),p.gamma)*p.gain;
 function score(p){let loss=0;for(const s of samples){const d=value(p,s.x,s.y)-s.a;loss+=d*d;}return loss/samples.length;}
 let best={sx:54,sy:54,x:0,y:0,gamma:1,gain:1},loss=score(best);
 for(let pass=0;pass<5;pass++)for(const [key,step] of [['sx',pass<2?1:.25],['sy',pass<2?1:.25],['x',pass<2?.5:.125],['y',pass<2?.5:.125],['gain',pass<2?.1:.025],['gamma',pass<2?.1:.025]]){const center=best[key];for(const shift of [-4,-3,-2,-1,1,2,3,4]){const p={...best,[key]:center+shift*step};if(p.gamma<.3||p.gain<.1||p.sx<45||p.sy<45||p.sx>65||p.sy>65)continue;const l=score(p);if(l<loss){best=p;loss=l;}}}
 console.log(JSON.stringify({name,best,loss}));
 if(!winner||loss<winner.loss){const bytes=Buffer.alloc(6400);for(let y=0;y<80;y++)for(let x=0;x<80;x++)bytes[y*80+x]=Math.round(Math.min(.7,value(best,x,y))*255);winner={name,best,loss,bytes};}
}
const mask=path.join(review,'alpha-fitted.png');run(['-y','-f','rawvideo','-pixel_format','gray','-video_size','80x80','-i','pipe:0','-frames:v','1',mask],winner.bytes);
fs.writeFileSync(path.join(review,'alpha-fit.json'),JSON.stringify({template:winner.name,parameters:winner.best,loss:winner.loss,method:'Template fit to background-normalized watermark measurements on the floor, with anisotropic size and gamma.'},null,2)+'\n');
for(const id of ['0000','0060','0100','0126','0140','0160','0210','0299']){
 const filter="[0:v]format=rgb24,split=2[base][work];[work]crop=80:80:1265:635,format=gbrp[marked];[1:v]format=gbrp[alpha];[marked][alpha]blend=all_expr='clip((A-B)/(1-B/255),0,255)',format=rgb24[patch];[base][patch]overlay=x=1265:y=635:format=rgb,format=rgba[out]";
 run(['-y','-i',path.join(source,`frame-${id}.webp`),'-i',mask,'-filter_complex',filter,'-map','[out]','-frames:v','1',path.join(review,'samples',`alpha-${id}.png`)]);
}
