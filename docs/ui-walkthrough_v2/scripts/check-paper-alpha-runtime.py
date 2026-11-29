"""Read-only runtime/source checks plus static compositing evidence, not browser QA."""
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image

root=Path(__file__).resolve().parents[1]
review=root/'reviews/paper-alpha-integration-20261129'
runtime=root/'assets/motion/s01-s02/ui-alpha-v001'
source=root/'assets/motion/s01-s02/frames-alpha-v001'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
manifest=json.loads((runtime/'manifest.json').read_text())
assert sha(source/'manifest.json')==manifest['sourceManifestSha256']
records=[]
for row in manifest['files']:
    assert sha(runtime/row['name'])==row['sha256']
    assert sha(source/row['name'])==row['sourceSha256']
    image=Image.open(runtime/row['name']);original=Image.open(source/row['name']).convert('RGBA')
    assert image.mode=='RGBA' and image.size==(960,540)
    actual=np.array(image);expected=np.array(original.convert('RGBa').resize((960,540),Image.Resampling.LANCZOS).convert('RGBA'))
    assert actual[:,:,3].min()==0 and actual[:,:,3].max()==255
    alpha_error=float(np.abs(actual[:,:,3].astype(float)-expected[:,:,3]).mean())
    core=(actual[:,:,3]==255)&(expected[:,:,3]==255)
    color_error=float(np.abs(actual[core,:3].astype(float)-expected[core,:3]).mean())
    # Local resampling guardrails, not a visual acceptance score.
    assert alpha_error<1 and color_error<2, (row['name'],alpha_error,color_error)
    records.append({'name':row['name'],'alphaMeanAbsoluteErrorToPillowReference':alpha_error,'opaqueRgbMeanAbsoluteErrorToPillowReference':color_error})
    if row['sourceIndex'] in [0,105,210]:
        canvas=Image.new('RGB',(1920,1080),'#f7f3e8')
        for y,color in [(0,'#f7f3e8'),(540,'#263448')]:
            for x,foreground in [(0,Image.fromarray(expected,'RGBA')),(960,image.convert('RGBA'))]:
                bg=Image.new('RGBA',(960,540),color);bg.alpha_composite(foreground);canvas.paste(bg.convert('RGB'),(x,y))
        canvas.save(review/f'alpha-runtime-{row["sourceIndex"]:04}.jpg',quality=96)
baseline=json.loads((review/'baseline.json').read_text(encoding='utf-8-sig'))
source_manifest=next(f for f in baseline['files'] if f['path'].endswith('frames-alpha-v001/manifest.json'))
assert sha(source/'manifest.json')==source_manifest['sha256']
assert len(records)==33
report={'assetChecks':'passed','frames':33,'width':960,'height':540,'encodedBytes':manifest['totalBytes'],'decodedRgbaBytes':manifest['decodedRgbaBytes'],'sourceManifestAndFrameHashesUnchanged':True,'allFramesHaveTransparentAndOpaquePixels':True,'resampling':'FFmpeg premultiplied Lanczos compared with Pillow premultiplied Lanczos; guardrails mean alpha error <1 and opaque RGB error <2 per 8-bit channel','browser':'not-tested','framesMetrics':records}
(review/'asset-verification.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k!='framesMetrics'}))
