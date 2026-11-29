"""Independent asset verification and review surfaces; does not modify alpha assets."""
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
REVIEW=ROOT/'reviews/paper-alpha-20261129'
OUT=ROOT/'assets/motion/s01-s02/frames-alpha-v001'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
manifest=json.loads((OUT/'manifest.json').read_text())
assert sha(ROOT/manifest['guideFile'])==manifest['guideSha256']
mapping=json.loads((ROOT/'reviews/asset-prune-20261129/retired-ui-v003-manifest.json').read_text())['sampledFrameIndices']
assert [r['sourceIndex'] for r in manifest['files']]==mapping
old=json.loads((ROOT/'reviews/paper-video-watermark-20261129/manifest.json').read_text())
for r in old['files']:
    assert sha(ROOT/'assets/motion/s01-s02/frames-v001'/r['name'])==r['sourceSha256']
    assert sha(ROOT/'assets/motion/s01-s02/frames-clean-v002'/r['name'])==r['cleanedSha256']
stats=[]
for row in manifest['files']:
    index=row['sourceIndex'];name=row['name']
    assert sha(OUT/name)==row['sha256']
    image=Image.open(OUT/name);assert image.mode=='RGBA' and image.size==(1440,810)
    rgba=np.array(image);src=np.array(Image.open(ROOT/'assets/motion/s01-s02/frames-clean-v002'/name).convert('RGB'))
    matte=REVIEW/f'masks/matte-{index:04}.png';assert sha(matte)==row['matteSha256']
    core=np.array(Image.open(matte))==255
    assert core.any() and np.array_equal(rgba[core,:3],src[core])
    assert (rgba[:,:,3]==0).any() and (rgba[:,:,3]==255).any()
    stats.append({'index':index,'opaqueCorePixelsExact':int(core.sum()),'opaquePixels':int((rgba[:,:,3]==255).sum()),'alphaArea':float(rgba[:,:,3].sum()/255)})
for label,color in [('dark','#263448'),('cream','#f7f3e8'),('checker',None)]:
    sheet=Image.new('RGB',(1920,1212),'#e7e4db');draw=ImageDraw.Draw(sheet)
    for i,row in enumerate(manifest['files']):
        im=Image.open(OUT/row['name']).convert('RGBA')
        if color: bg=Image.new('RGBA',im.size,color)
        else:
            yy,xx=np.mgrid[:810,:1440];v=np.where((xx//24+yy//24)%2,194,232).astype(np.uint8)
            bg=Image.fromarray(np.dstack([v,v,v,np.full_like(v,255)]),'RGBA')
        bg.alpha_composite(im);x=(i%6)*320;y=(i//6)*202
        sheet.paste(bg.convert('RGB').resize((320,180),Image.Resampling.LANCZOS),(x,y))
        draw.text((x+6,y+183),f'{i:02} / source {row["sourceIndex"]:04}',fill='#27231d')
    sheet.save(REVIEW/f'alpha-sheet-{label}.jpg',quality=96)
report={'assetChecks':'passed','frames':33,'sourceFramesUnchanged':300,'cleanFramesUnchanged':300,'width':1440,'height':810,'format':'lossless WebP RGBA','corePixelRgbExactFrames':33,'totalBytes':sum(r['bytes'] for r in manifest['files']),'guideKeyCount':manifest['guideKeyCount'],'guideSha256':manifest['guideSha256'],'previewSha256':sha(ROOT/'PREVIEW.html'),'runtimeChanged':False,'browserPlayback':'not-tested','visualApproval':'pending-user-review','framesStats':stats}
(REVIEW/'verification.json').write_text(json.dumps(report,indent=2)+'\n')
html='''<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>33 frame alpha — review</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f7f3e8;color:#302419;font:16px/1.6 system-ui}main{max-width:1500px;padding:28px;margin:auto}h1{font-size:30px}button,select,input{font:inherit}button,select{padding:8px 16px}input{width:100%}.pair{display:grid;grid-template-columns:1fr 1fr;gap:18px}.box{aspect-ratio:16/9;background:repeating-conic-gradient(#c2c2c2 0% 25%,#e8e8e8 0% 50%) 0 0/32px 32px}.box img{width:100%;height:100%;object-fit:contain}figure{margin:0}figcaption{padding:8px 0}.tools{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:18px 0}:focus-visible{outline:3px solid #304c9d}a{color:#304c9d}</style>
<main><h1>33 frame alpha — bản để duyệt</h1><p>Mask nguồn 1440×810, không sinh lại RGB. Chưa thay PREVIEW hoặc nghiệm thu viền/độ ổn định khi phát trên Chrome. Mép gần màu nền và vùng giấy đã crop vẫn cần duyệt; phép kiểm RGB core không chứng minh silhouette đúng.</p>
<div class="tools"><button id="play">Phát 1,1 giây</button><select id="bg"><option value="checker">Checkerboard</option><option value="#f7f3e8">Nền UI</option><option value="#263448">Nền tối</option><option value="#fff">Nền trắng</option></select><strong id="index"></strong><span id="status">Đang nạp frame</span></div>
<input id="slider" type="range" min="0" max="32" value="0" aria-label="Chọn frame"><div class="pair"><figure><div class="box"><img id="original" alt="Frame nguồn"></div><figcaption>Nguồn clean v002</figcaption></figure><figure><div class="box" id="alpha-box"><img id="alpha" alt="Frame tách nền"></div><figcaption>Alpha v001, có bóng tiếp xúc</figcaption></figure></div>
<p><a href="alpha-sheet-dark.jpg">Toàn bộ trên nền tối</a> | <a href="alpha-sheet-cream.jpg">Toàn bộ trên nền UI</a> | <a href="alpha-sheet-checker.jpg">Toàn bộ trên checkerboard</a> | <a href="verification.json">Kiểm số/hash</a></p></main>
<script>
const frames=__FRAMES__,slider=document.getElementById('slider'),alpha=document.getElementById('alpha'),original=document.getElementById('original'),button=document.getElementById('play'),status=document.getElementById('status');let raf,ready=false;
const loaded=frames.map(name=>{const im=new Image();im.src='../../assets/motion/s01-s02/frames-alpha-v001/'+name;return im});
Promise.all(loaded.map(im=>im.decode())).then(()=>{ready=true;status.textContent='Đã nạp 33 frame'}).catch(()=>status.textContent='Có frame không đọc được');
function stop(){cancelAnimationFrame(raf);raf=null}function show(i){slider.value=i;alpha.src=loaded[i].src;original.src='../../assets/motion/s01-s02/frames-clean-v002/'+frames[i];document.getElementById('index').textContent=String(i+1)+'/33 / '+frames[i]}
slider.addEventListener('input',()=>{stop();show(Number(slider.value))});button.addEventListener('click',()=>{stop();if(!ready)return;if(matchMedia('(prefers-reduced-motion: reduce)').matches){show(32);return}const start=performance.now();function tick(t){const elapsed=t-start;show(Math.min(32,Math.floor(elapsed*30/1000)));if(elapsed<1100)raf=requestAnimationFrame(tick)}show(0);raf=requestAnimationFrame(tick)});
document.getElementById('bg').addEventListener('change',e=>{document.getElementById('alpha-box').style.background=e.target.value==='checker'?'':e.target.value});document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();show(32)}});show(0);
</script></html>'''.replace('__FRAMES__',json.dumps([r['name'] for r in manifest['files']]))
(REVIEW/'REVIEW.html').write_text(html,encoding='utf8')
print(json.dumps({k:v for k,v in report.items() if k!='framesStats'}))
