"""Deterministic matte study; local Pillow/NumPy only. Source is never overwritten."""
import argparse
import hashlib
import json
import subprocess
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from paper_matte_guides import complete_guides

ROOT = Path(__file__).resolve().parents[1]
REVIEW = ROOT / 'reviews/paper-alpha-20261129'
SOURCE = ROOT / 'assets/motion/s01-s02/frames-clean-v002'
RUNTIME = ROOT / 'reviews/asset-prune-20261129/retired-ui-v003-manifest.json'
INDICES = json.loads(RUNTIME.read_text(encoding='utf8'))['sampledFrameIndices']


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sheet():
    canvas = Image.new('RGB', (1920, 6 * 202), '#e7e4db')
    draw = ImageDraw.Draw(canvas)
    records = []
    for i, index in enumerate(INDICES):
        name = f'frame-{index:04}.webp'
        path = SOURCE / name
        image = Image.open(path).convert('RGB')
        thumb = image.resize((320, 180), Image.Resampling.LANCZOS)
        x, y = (i % 6) * 320, (i // 6) * 202
        canvas.paste(thumb, (x, y))
        draw.text((x + 6, y + 183), f'{i:02} / source {index:04}', fill='#27231d')
        records.append({'index': index, 'name': name, 'sha256': sha(path), 'size': list(image.size)})
    canvas.save(REVIEW / 'source-sheet.jpg', quality=94)
    baseline = REVIEW / 'source-baseline.json'
    if baseline.exists():
        assert json.loads(baseline.read_text())['frames'] == records, 'Source changed'
    else:
        baseline.write_text(json.dumps({'frames': records, 'previewSha256': sha(ROOT / 'PREVIEW.html')}, indent=2) + '\n')


def background(rgb):
    """Fit the same low-order studio-background model to clear border samples."""
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[:h, :w]
    x, y = xx / w, yy / h
    basis = np.stack([x * 0 + 1, x, y, x*x, x*y, y*y], axis=-1)
    samples = ((yy < 7) | ((yy > h-10) & (xx < w*.85)) |
               ((xx < 20) & (yy < 150)) | ((xx > w-15) & (yy < 80)))
    use = samples.copy()
    for _ in range(4):
        coeff = np.linalg.lstsq(basis[use], rgb[use], rcond=None)[0]
        fitted = basis @ coeff
        error = np.linalg.norm(rgb-fitted, axis=-1)
        use = samples & (error < 4)
    return fitted


def pilot():
    for index in [0, 105, 210]:
        image = Image.open(SOURCE / f'frame-{index:04}.webp').convert('RGB')
        rgb = np.asarray(image, dtype=np.float32)
        bg = background(rgb)
        delta = rgb - bg
        dist = np.linalg.norm(delta, axis=-1)
        alpha = np.clip((dist - 3) / 9, 0, 1)
        rgba = np.dstack([rgb.astype(np.uint8), np.round(alpha*255).astype(np.uint8)])
        cut = Image.fromarray(rgba, 'RGBA')
        cut.save(REVIEW / f'pilot-{index:04}.png')
        composite = Image.new('RGBA', image.size, '#263448')
        composite.alpha_composite(cut)
        composite.convert('RGB').resize((960,540)).save(REVIEW / f'pilot-dark-{index:04}.jpg', quality=95)
        stats = {'bgCorners': [bg[0,0].tolist(), bg[-1,0].tolist()], 'paperDistance': float(dist.max())}
        print(index, stats)


def polygon_mask(points, size=(720,405)):
    mask = Image.new('L', size)
    ImageDraw.Draw(mask).polygon([tuple(p) for p in points], fill=255)
    return mask


def relax_mask(image, guide):
    """Edge-weighted trimap relaxation, with hard foreground/background seeds."""
    small = image.resize((720,405), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.45))
    rgb = np.asarray(small, dtype=np.float32)
    seed = polygon_mask(guide['outer'])
    inner = np.asarray(seed.filter(ImageFilter.MinFilter(17))) > 0
    outer = np.asarray(seed.filter(ImageFilter.MaxFilter(17))) > 0
    prob = np.asarray(seed, dtype=np.float32) / 255
    wr = np.exp(-np.sum(np.diff(rgb,axis=1)**2,axis=2)/28) + 1e-6
    wd = np.exp(-np.sum(np.diff(rgb,axis=0)**2,axis=2)/28) + 1e-6
    den = np.zeros(prob.shape,dtype=np.float32)
    den[:,:-1] += wr; den[:,1:] += wr; den[:-1] += wd; den[1:] += wd
    for _ in range(220):
        result = np.zeros_like(prob)
        result[:,:-1] += wr*prob[:,1:]; result[:,1:] += wr*prob[:,:-1]
        result[:-1] += wd*prob[1:]; result[1:] += wd*prob[:-1]
        prob = result/den
        prob[inner] = 1; prob[~outer] = 0
    mask = Image.fromarray((prob > .5).astype(np.uint8)*255).resize(image.size,Image.Resampling.LANCZOS)
    # Interior openings are independently guided; do not key cream pixels globally.
    for hole in guide['holes']:
        hm = polygon_mask(hole).resize(image.size,Image.Resampling.LANCZOS)
        a = np.asarray(mask,dtype=np.float32) * (1-np.asarray(hm,dtype=np.float32)/255)
        mask = Image.fromarray(np.round(a).astype(np.uint8))
    return mask.filter(ImageFilter.GaussianBlur(.45))


def snap_contour(image, points):
    """Snap a dense authored contour in a bounded normal search, never rewrite RGB."""
    rgb = np.asarray(image.filter(ImageFilter.GaussianBlur(.65)),dtype=np.float32)
    points = np.array(points,dtype=float)*2
    end = np.roll(points,-1,axis=0)
    lengths = np.linalg.norm(end-points,axis=1)
    contour = np.concatenate([a+(b-a)*np.arange(max(1,int(n)))[:,None]/max(1,int(n))
                              for a,b,n in zip(points,end,lengths)],axis=0)
    tangent = np.roll(contour,-3,axis=0)-np.roll(contour,3,axis=0)
    normal = np.stack([-tangent[:,1],tangent[:,0]],axis=1)
    normal /= np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),.001)
    def sample(xy):
        x=np.clip(np.round(xy[:,0]).astype(int),0,image.width-1)
        y=np.clip(np.round(xy[:,1]).astype(int),0,image.height-1)
        return rgb[y,x]
    scores=[]
    offsets=np.arange(-8,8.1,.5)
    for offset in offsets:
        c=contour+normal*offset
        change=np.linalg.norm(sample(c+normal*1.5)-sample(c-normal*1.5),axis=1)
        scores.append(change-1.5*abs(offset))
    best=offsets[np.argmax(scores,axis=0)]
    # Median offsets suppress isolated formula/texture edges along the silhouette.
    best=np.median(np.stack([np.roll(best,k) for k in range(-5,6)]),axis=0)
    adjusted=contour+normal*best[:,None]
    return [tuple(p) for p in adjusted]


def snapped_mask(image,guide):
    mask=Image.new('L',image.size)
    draw=ImageDraw.Draw(mask)
    draw.polygon(snap_contour(image,guide['outer']),fill=255)
    for hole in guide['holes']:
        draw.polygon(snap_contour(image,hole),fill=0)
    return mask.filter(ImageFilter.GaussianBlur(.55))


def guided_pilot():
    guides = complete_guides(json.loads((REVIEW/'matte-guides.json').read_text())['guides'])
    for index in [0,105,210]:
        image = Image.open(SOURCE/f'frame-{index:04}.webp').convert('RGB')
        rgb = np.asarray(image,dtype=np.float32)
        guide = guides[str(index)]
        mask = authored_mask(guide).resize(image.size,Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.45))
        a = np.asarray(mask,dtype=np.float32)/255
        bg = background(rgb)
        # Soft contact-shadow extraction: remove the floor tint, keep an ink-like shadow.
        nearby = np.asarray(mask.resize((720,405)).filter(ImageFilter.MaxFilter(81)).resize(image.size),dtype=np.float32)/255
        sy = np.arange(image.height)[:,None] > guide['shadowTop']*2
        shadow = np.clip((1-np.mean(rgb/np.maximum(bg,1),axis=2)-.035)/.965,0,.5) * nearby * sy
        combined = a + shadow*(1-a)
        color = rgb.copy()
        edge = (a > .02) & (a < .98)
        color[edge] = np.clip((rgb[edge]-(1-a[edge,None])*bg[edge])/a[edge,None],0,255)
        foreground = a[...,None]*color + (1-a[...,None])*shadow[...,None]*np.array([30,24,16])
        color = np.divide(foreground,combined[...,None],out=np.zeros_like(foreground),where=combined[...,None]>0)
        rgba = np.dstack([np.round(color).astype(np.uint8),np.round(combined*255).astype(np.uint8)])
        cut = Image.fromarray(rgba,'RGBA'); cut.save(REVIEW/f'guided-{index:04}.png')
        mask.save(REVIEW/f'guided-mask-{index:04}.png')
        for label, value in [('dark','#263448'),('cream','#f7f3e8')]:
            canvas=Image.new('RGBA',image.size,value);canvas.alpha_composite(cut)
            canvas.convert('RGB').resize((960,540)).save(REVIEW/f'guided-{label}-{index:04}.jpg',quality=96)


def smooth_polygon(points):
    p=np.array(points,dtype=float)
    tangent=.3*(np.roll(p,-1,axis=0)-np.roll(p,1,axis=0))
    before=p-np.roll(p,1,axis=0);after=np.roll(p,-1,axis=0)-p
    cosine=np.sum(before*after,axis=1)/(np.linalg.norm(before,axis=1)*np.linalg.norm(after,axis=1)+1e-6)
    tangent[cosine < .65]=0  # paper corners remain corners
    result=[]
    for i in range(len(p)):
        j=(i+1)%len(p)
        for t in np.linspace(0,1,max(2,int(np.linalg.norm(p[j]-p[i]))),endpoint=False):
            q=(2*t**3-3*t*t+1)*p[i]+(t**3-2*t*t+t)*tangent[i]+(-2*t**3+3*t*t)*p[j]+(t**3-t*t)*tangent[j]
            result.append(tuple(q))
    return result


def authored_mask(guide):
    mask=Image.new('L',(720,405));draw=ImageDraw.Draw(mask)
    draw.polygon(smooth_polygon(guide['outer']),fill=255)
    for points in guide['holes']:
        draw.polygon(smooth_polygon(points),fill=0)
    return mask


def distance_to_zero(binary):
    """Two-pass L1 distance used only to interpolate authored silhouette guides."""
    h,w=binary.shape; x=np.arange(w,dtype=np.float32)
    d=np.where(binary,10000,0).astype(np.float32)
    for y in range(h):
        if y: d[y]=np.minimum(d[y],d[y-1]+1)
        d[y]=np.minimum.accumulate(d[y]-x)+x
        d[y]=np.minimum.accumulate((d[y]+x)[::-1])[::-1]-x
    for y in range(h-1,-1,-1):
        if y+1<h: d[y]=np.minimum(d[y],d[y+1]+1)
        d[y]=np.minimum.accumulate(d[y]-x)+x
        d[y]=np.minimum.accumulate((d[y]+x)[::-1])[::-1]-x
    return d


def final_rgba(image, paper, shadow_top):
    rgb=np.asarray(image,dtype=np.float32)
    a=np.asarray(paper,dtype=np.float32)/255
    bg=background(rgb)
    nearby=np.asarray(paper.resize((720,405)).filter(ImageFilter.MaxFilter(81)).resize(image.size),dtype=np.float32)/255
    sy=np.arange(image.height)[:,None] > shadow_top*2
    shadow=np.clip((1-np.mean(rgb/np.maximum(bg,1),axis=2)-.035)/.965,0,.5)*nearby*sy
    combined=a+shadow*(1-a)
    # Only edge/shadow pixels change RGB; every opaque paper core remains exact.
    color=rgb.copy()
    edge=(a>.02)&(a<.98)
    color[edge]=np.clip((rgb[edge]-(1-a[edge,None])*bg[edge])/a[edge,None],0,255)
    foreground=a[...,None]*color+(1-a[...,None])*shadow[...,None]*np.array([30,24,16])
    color=np.divide(foreground,combined[...,None],out=np.zeros_like(foreground),where=combined[...,None]>0)
    color[a==1]=rgb[a==1]
    return Image.fromarray(np.dstack([np.round(color).astype(np.uint8),np.round(combined*255).astype(np.uint8)]),'RGBA')


def generate(ffmpeg,refine_indices=None):
    out=ROOT/'assets/motion/s01-s02/frames-alpha-v001'
    previous={}
    if out.exists():
        if not refine_indices: raise RuntimeError('Refusing to overwrite existing alpha output')
        old=json.loads((out/'manifest.json').read_text())
        previous={r['sourceIndex']:r for r in old['files']}
        for row in old['files']: assert sha(out/row['name'])==row['sha256'],'Alpha output changed outside this pipeline'
        archive=REVIEW/'pre-fan-opening-refine';archive.mkdir(exist_ok=False)
        shutil.copy2(out/'manifest.json',archive/'manifest.json')
        for index in refine_indices:
            shutil.copy2(out/previous[index]['name'],archive/previous[index]['name'])
            shutil.copy2(REVIEW/f'masks/matte-{index:04}.png',archive/f'matte-{index:04}.png')
    else: out.mkdir()
    masks=REVIEW/'masks';masks.mkdir(exist_ok=True)
    guides=complete_guides(json.loads((REVIEW/'matte-guides.json').read_text())['guides'])
    (REVIEW/'applied-guides.json').write_text(json.dumps(guides,indent=2)+'\n')
    sdf={}
    for key,guide in guides.items():
        hard=np.asarray(authored_mask(guide))>127
        sdf[int(key)]=distance_to_zero(hard)-distance_to_zero(~hard)
    keys=sorted(sdf);records=[]
    baseline={r['index']:r for r in json.loads((REVIEW/'source-baseline.json').read_text())['frames']}
    for sequence,index in enumerate(INDICES):
        name=f'frame-{index:04}.webp';src=SOURCE/name
        assert sha(src)==baseline[index]['sha256'],'Source frame changed'
        if previous and index not in refine_indices:
            records.append(previous[index]);continue
        lo=max(k for k in keys if k<=index);hi=min(k for k in keys if k>=index)
        t=0 if lo==hi else (index-lo)/(hi-lo)
        field=sdf[lo]*(1-t)+sdf[hi]*t
        a=np.clip(field/1.5+.5,0,1)
        paper=Image.fromarray(np.round(a*255).astype(np.uint8)).resize((1440,810),Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.4))
        paper.save(masks/f'matte-{index:04}.png')
        top=guides[str(lo)]['shadowTop']*(1-t)+guides[str(hi)]['shadowTop']*t
        image=Image.open(src).convert('RGB');rgba=final_rgba(image,paper,top)
        intermediate=REVIEW/'encode-input.png';rgba.save(intermediate)
        command=[str(ffmpeg),'-hide_banner','-loglevel','error','-y' if previous else '-n','-i',str(intermediate),'-frames:v','1','-c:v','libwebp','-lossless','1','-compression_level','6','-pix_fmt','bgra',str(out/name)]
        subprocess.run(command,check=True,creationflags=subprocess.CREATE_NO_WINDOW)
        encoded=np.array(Image.open(out/name).convert('RGBA'));original=np.array(image);core=np.array(paper)==255
        assert np.array_equal(encoded[core,:3],original[core]),'Opaque paper RGB changed'
        assert encoded.shape==(810,1440,4) and encoded[:,:,3].min()==0 and encoded[:,:,3].max()==255
        records.append({'sequence':sequence,'sourceIndex':index,'name':name,'sourceSha256':sha(src),'sha256':sha(out/name),'bytes':(out/name).stat().st_size,'matteSha256':sha(masks/f'matte-{index:04}.png'),'guideFrames':[lo,hi],'interpolation':t,'corePixelsExact':int(core.sum()),'transparentPixels':int((encoded[:,:,3]==0).sum())})
        print(f'{sequence+1}/33 alpha source {index:04}',flush=True)
    manifest={'source':'frames-clean-v002','mapping':'ui-v003/manifest.json sampledFrameIndices','frameCount':33,'width':1440,'height':810,'fps':30,'durationSeconds':1.1,'format':'lossless WebP RGBA','method':'Authored source-registered contours, angle-aware Hermite smoothing, signed-distance interpolation, soft contact shadow separated from beige floor. No generated RGB.','approved':False,'visualStatus':'review-candidate','guideFile':'reviews/paper-alpha-20261129/applied-guides.json','guideSha256':sha(REVIEW/'applied-guides.json'),'guideKeyCount':len(guides),'files':records}
    (out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    (REVIEW/'processing.json').write_text(json.dumps(manifest,indent=2)+'\n')
    intermediate.unlink()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--sheet', action='store_true')
    parser.add_argument('--pilot', action='store_true')
    parser.add_argument('--guided-pilot', action='store_true')
    parser.add_argument('--generate', action='store_true')
    parser.add_argument('--ffmpeg', type=Path)
    parser.add_argument('--refine-indices',help='Comma-separated source indices; validates and archives owned outputs before replacement')
    args = parser.parse_args()
    if args.sheet:
        sheet()
    if args.pilot:
        pilot()
    if args.guided_pilot:
        guided_pilot()
    if args.generate:
        assert args.ffmpeg and args.ffmpeg.is_file(),'Pass existing ffmpeg.exe'
        indices=set(map(int,args.refine_indices.split(','))) if args.refine_indices else None
        if indices: assert indices.issubset(set(INDICES))
        generate(args.ffmpeg,indices)
