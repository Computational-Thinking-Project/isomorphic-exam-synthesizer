"""Deterministic guided matte for the existing S02->S03 frames; no generated RGB."""
import argparse
import hashlib
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
os.environ.setdefault('OMP_NUM_THREADS','1')
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'assets/motion/s02-s03/frames-v001'
OUT = ROOT / 'assets/motion/s02-s03/frames-alpha-v001'
REVIEW = ROOT / 'reviews/s02-s03-alpha-20261129'
SIZE = (720, 405)

# Upper/lower visible silhouettes in half-resolution coordinates. The lower
# edge follows the underside of lifted paper, not the floor beneath the arch.
G = {
  0: ([[56,253],[85,254],[86,247],[153,245],[153,258],[174,251],[175,264],[208,256],[210,275],[239,258],[241,286],[279,265],[283,289],[294,280],[296,297],[307,283],[307,307],[320,293],[310,330],[324,338]], [[56,334],[85,337],[126,343],[171,349],[264,359],[324,338]]),
  10: ([[56,253],[86,254],[86,248],[153,245],[153,258],[174,252],[175,265],[208,257],[210,275],[240,258],[241,284],[279,267],[284,285],[297,279],[299,294],[309,283],[310,307],[319,293],[313,330],[325,338]], [[56,334],[86,338],[126,344],[171,350],[264,359],[325,338]]),
  20: ([[56,253],[86,254],[86,248],[153,246],[153,258],[174,251],[175,265],[208,258],[210,277],[241,260],[242,287],[278,265],[286,281],[301,259],[300,253],[293,250],[292,243],[307,244],[321,267],[337,291],[339,309],[325,316],[316,327],[306,341]], [[56,334],[86,339],[126,345],[171,350],[264,359],[306,341]]),
  30: ([[56,253],[86,254],[86,248],[153,245],[154,262],[175,251],[177,267],[209,256],[211,278],[242,259],[248,285],[273,259],[280,293],[287,301],[300,271],[303,302],[314,267],[329,286],[337,292],[363,317],[390,337],[410,345],[430,342],[457,333],[487,323],[513,317]], [[56,334],[90,338],[127,343],[175,346],[217,347],[277,347],[330,348],[393,347],[423,346],[455,338],[487,331],[513,317]]),
  40: ([[56,253],[87,254],[87,249],[153,246],[155,264],[175,254],[177,271],[209,257],[214,282],[247,261],[254,288],[284,260],[291,305],[303,272],[321,312],[343,261],[353,304],[375,279],[402,314],[443,263],[451,279],[478,297],[506,319],[537,337],[567,345],[660,345]], [[56,334],[90,338],[128,344],[175,347],[221,348],[280,348],[337,347],[392,347],[451,347],[479,319],[506,328],[537,341],[567,347],[660,347]]),
  50: ([[56,253],[87,254],[87,249],[153,246],[155,265],[175,255],[180,272],[210,258],[216,283],[250,263],[258,291],[290,261],[299,307],[343,271],[354,301],[394,264],[435,297],[461,323],[480,339],[513,314],[545,288],[565,262],[582,278],[614,299],[652,325],[689,340],[720,346]], [[56,334],[90,339],[128,345],[176,348],[222,349],[279,348],[339,347],[393,347],[452,347],[479,343],[515,330],[547,308],[568,290],[582,289],[614,311],[652,334],[689,345],[720,347]]),
  60: ([[56,253],[86,254],[86,250],[153,246],[155,267],[175,258],[180,277],[211,260],[217,285],[252,267],[262,296],[294,263],[304,309],[353,269],[398,313],[442,298],[481,305],[510,320],[544,342],[578,320],[609,297],[638,285],[670,300],[720,311]], [[56,334],[87,338],[128,346],[174,349],[221,350],[279,350],[337,348],[395,348],[444,328],[475,332],[510,337],[544,347],[580,335],[610,318],[638,316],[670,324],[720,326]]),
  70: ([[56,253],[86,253],[86,249],[153,246],[156,269],[174,260],[183,280],[212,264],[221,292],[255,269],[265,303],[300,271],[315,309],[388,282],[418,293],[450,318],[488,309],[521,314],[557,327],[595,344],[627,339],[667,328],[720,325]], [[56,334],[88,339],[130,346],[175,350],[223,350],[280,350],[338,349],[395,349],[450,319],[490,330],[525,338],[557,344],[595,347],[627,344],[667,334],[720,331]]),
  80: ([[56,253],[86,254],[87,249],[153,246],[157,270],[175,261],[184,284],[218,267],[232,287],[260,301],[284,309],[300,308],[307,327],[325,314],[349,315],[355,326],[368,326],[396,300],[434,272],[455,291],[476,304],[514,295],[551,303],[589,324],[630,341],[720,344]], [[56,334],[90,339],[128,346],[181,350],[222,342],[260,347],[286,349],[326,349],[369,350],[397,320],[435,305],[461,312],[477,320],[516,323],[552,331],[590,339],[630,346],[720,347]]),
  90: ([[56,253],[83,255],[83,246],[136,244],[145,285],[168,308],[188,295],[211,302],[240,323],[269,343],[300,345],[333,338],[378,325],[425,310],[468,304],[509,313],[551,327],[597,339],[643,345],[720,345]], [[56,334],[88,337],[115,312],[139,308],[163,318],[190,333],[222,344],[269,347],[300,347],[333,344],[378,336],[425,324],[468,321],[509,325],[551,336],[597,344],[643,347],[720,347]]),
  100: ([[46,252],[46,246],[126,237],[137,262],[154,253],[186,294],[200,325],[220,309],[242,300],[268,310],[300,328],[335,343],[372,346],[410,343],[454,332],[493,315],[529,312],[565,321],[606,335],[650,344],[720,345]], [[46,331],[73,337],[111,321],[142,302],[169,315],[194,346],[218,328],[242,326],[268,330],[300,339],[335,347],[373,348],[410,347],[454,341],[493,330],[529,327],[565,334],[607,343],[650,347],[720,347]]),
  105: ([[0,249],[63,236],[78,281],[115,257],[145,287],[166,315],[184,306],[212,298],[246,310],[278,328],[316,344],[362,346],[409,342],[454,327],[491,313],[531,313],[567,325],[609,338],[653,344],[720,345]], [[0,333],[26,324],[63,306],[82,298],[106,323],[132,345],[164,317],[186,311],[212,318],[246,329],[278,339],[316,347],[362,349],[410,347],[455,339],[493,329],[531,330],[567,337],[610,344],[653,347],[720,347]]),
  110: ([[0,228],[30,237],[50,283],[75,302],[111,278],[142,303],[159,326],[184,308],[214,305],[250,319],[287,337],[330,345],[383,345],[430,338],[471,321],[510,313],[552,319],[595,334],[645,344],[720,344]], [[0,311],[34,311],[75,327],[110,345],[141,325],[163,321],[185,319],[214,324],[251,335],[287,343],[330,348],[383,348],[430,345],[471,335],[510,330],[552,333],[595,342],[645,347],[720,347]]),
  120: ([[0,244],[35,266],[69,282],[94,307],[125,326],[156,310],[186,298],[222,306],[258,315],[303,322],[355,319],[409,321],[462,322],[511,320],[554,324],[600,337],[642,345],[668,339],[685,342],[720,341]], [[0,315],[33,327],[69,339],[124,345],[154,329],[184,320],[222,324],[258,333],[303,342],[355,346],[409,347],[462,347],[511,345],[554,345],[600,346],[642,347],[669,344],[685,347],[720,346]]),
  130: ([[0,327],[36,331],[84,331],[111,304],[137,301],[177,304],[218,306],[261,309],[315,313],[371,316],[432,321],[490,322],[548,327],[603,337],[656,344],[720,345]], [[0,344],[84,344],[111,334],[138,328],[177,331],[218,338],[261,343],[315,347],[371,348],[432,348],[490,348],[548,347],[603,347],[656,347],[720,347]]),
  140: ([[0,340],[101,341],[160,341],[180,315],[205,302],[244,304],[287,309],[334,313],[385,316],[432,321],[487,324],[543,330],[600,340],[650,345],[720,345]], [[0,344],[160,345],[181,340],[206,333],[245,335],[287,341],[334,345],[385,348],[432,348],[487,348],[543,347],[600,347],[650,347],[720,347]]),
  150: ([[0,256],[7,266],[10,280],[10,303],[3,316],[0,317]], [[0,328],[10,316],[12,303],[12,278],[7,264],[0,256]]),
  160: ([[0,251],[15,242],[29,241],[42,248],[57,267],[62,291],[58,312],[45,326],[0,346]], [[0,356],[20,345],[45,333],[59,319],[65,301],[64,277],[54,257],[42,245],[28,239],[15,241],[0,251]]),
  170: ([[0,275],[67,246],[88,244],[102,252],[116,275],[119,299],[115,317],[100,329],[0,372]], [[0,385],[102,338],[118,324],[124,305],[124,282],[117,261],[106,248],[90,241],[69,244],[0,275]]),
  180: ([[0,278],[119,232],[137,235],[151,247],[166,269],[172,293],[168,317],[155,333],[0,399]], [[0,405],[156,343],[170,330],[177,310],[179,287],[173,267],[162,248],[151,236],[137,229],[120,228],[0,278]]),
  190: ([[0,296],[157,235],[176,232],[191,239],[207,258],[216,281],[216,301],[209,319],[194,332],[39,397],[22,396],[9,385],[1,367]], [[0,356],[3,378],[14,396],[30,404],[44,402],[197,341],[211,330],[221,312],[224,290],[220,269],[208,248],[193,234],[176,228],[157,232],[0,294]]),
  200: ([[30,291],[186,233],[204,232],[221,240],[234,259],[241,280],[242,301],[235,319],[221,332],[66,394],[50,392],[36,379],[30,362]], [[30,352],[34,375],[46,392],[62,401],[77,397],[224,340],[240,325],[248,306],[248,284],[242,264],[232,246],[220,235],[204,228],[187,230],[30,291]]),
  210: ([[53,293],[212,235],[230,232],[246,242],[260,262],[267,283],[267,304],[259,323],[244,335],[87,395],[72,392],[60,381],[54,363]], [[53,351],[58,376],[70,393],[86,402],[101,397],[247,344],[262,330],[273,310],[274,287],[268,266],[258,247],[245,235],[230,229],[212,232],[53,293]]),
  220: ([[61,293],[218,235],[236,232],[252,241],[267,262],[274,284],[273,306],[266,324],[250,337],[94,396],[79,391],[67,378],[61,362]], [[61,350],[65,375],[77,393],[94,402],[108,397],[254,344],[269,330],[279,310],[281,287],[275,265],[264,246],[251,235],[236,229],[218,232],[61,293]]),
  299: ([[61,293],[218,235],[236,232],[252,241],[267,262],[274,284],[273,306],[266,324],[250,337],[94,396],[79,391],[67,378],[61,362]], [[61,350],[65,375],[77,393],[94,402],[108,397],[254,344],[269,330],[279,310],[281,287],[275,265],[264,246],[251,235],[236,229],[218,232],[61,293]]),
}

# Persistent ribbon after it has unfolded; drawn independently of the rigid prop.
RIBBON = {
  140: G[140],
  150: ([[0,341],[120,342],[140,316],[168,303],[207,304],[251,310],[303,314],[355,318],[412,322],[469,325],[526,332],[581,340],[638,345],[720,345]], [[0,345],[120,345],[140,341],[169,332],[207,334],[251,340],[303,345],[355,347],[412,348],[469,348],[526,347],[581,347],[638,347],[720,347]]),
  180: ([[0,274],[18,291],[40,313],[68,328],[96,336],[123,321],[154,306],[198,305],[242,311],[289,316],[340,320],[395,324],[448,325],[505,330],[560,339],[617,344],[720,345]], [[0,317],[35,330],[69,341],[101,345],[124,337],[156,331],[198,333],[242,339],[289,344],[340,347],[395,348],[448,348],[505,347],[560,347],[617,347],[720,347]]),
  210: ([[0,278],[24,299],[50,316],[78,328],[109,334],[140,319],[168,306],[207,306],[250,311],[296,316],[347,321],[400,324],[455,325],[510,331],[565,339],[622,345],[720,345]], [[0,321],[25,332],[52,340],[79,345],[109,345],[140,336],[169,331],[207,334],[250,340],[296,345],[347,347],[400,348],[455,348],[510,347],[565,347],[622,347],[720,347]]),
  299: ([[0,278],[24,299],[50,316],[78,328],[109,334],[140,319],[168,306],[207,306],[250,311],[296,316],[347,321],[400,324],[455,325],[510,331],[565,339],[622,345],[720,345]], [[0,321],[25,332],[52,340],[79,345],[109,345],[140,336],[169,331],[207,334],[250,340],[296,345],[347,347],[400,348],[455,348],[510,347],[565,347],[622,347],[720,347]]),
}

# Pilot correction: the pale upper half of the ribbon is much wider than its
# dark underside. Keep the complete printed face, not only the shadow edge.
G[90] = ([[56,250],[83,253],[83,244],[137,240],[148,282],[168,287],[185,280],[210,285],[240,304],[270,323],[300,331],[335,314],[378,295],[425,278],[462,270],[498,282],[532,300],[566,318],[605,330],[647,338],[720,338]], G[90][1])
G[100] = ([[46,249],[46,244],[126,234],[137,259],[154,250],[185,290],[200,319],[220,293],[242,282],[270,286],[300,305],[335,325],[372,333],[410,322],[454,302],[493,286],[529,284],[565,298],[606,317],[650,333],[720,337]], G[100][1])
G[105] = ([[0,246],[63,233],[78,278],[115,253],[145,283],[166,309],[184,287],[212,279],[246,290],[278,309],[316,327],[362,332],[409,320],[454,299],[491,283],[531,285],[567,303],[609,324],[653,336],[720,337]], G[105][1])
G[110] = ([[0,225],[30,234],[50,279],[75,297],[111,273],[142,298],[159,320],[184,289],[214,281],[250,295],[287,316],[330,329],[383,328],[430,309],[471,291],[510,282],[552,293],[595,315],[645,333],[720,337]], G[110][1])
G[120] = ([[0,267],[35,283],[69,291],[94,299],[125,306],[156,291],[186,279],[222,278],[258,281],[303,287],[355,296],[409,303],[462,306],[511,304],[554,310],[600,324],[642,333],[658,321],[677,332],[720,332]], G[120][1])
G[130] = ([[0,326],[36,328],[84,329],[111,294],[137,283],[177,282],[218,285],[261,292],[315,298],[371,301],[432,303],[490,301],[548,308],[603,322],[656,333],[720,335]], G[130][1])
G[140] = ([[0,338],[101,338],[160,338],[180,301],[205,283],[244,282],[287,288],[334,296],[385,300],[432,302],[487,302],[543,310],[600,324],[650,334],[720,335]], G[140][1])
RIBBON[140] = G[140]
RIBBON[150] = ([[0,338],[120,339],[140,304],[168,282],[207,281],[251,288],[303,296],[355,300],[412,303],[469,303],[526,310],[581,322],[638,333],[720,335]], RIBBON[150][1])
RIBBON[180] = ([[0,269],[18,284],[40,304],[68,318],[96,328],[123,303],[154,284],[198,282],[242,289],[289,297],[340,301],[395,304],[448,303],[505,306],[560,318],[617,331],[650,333],[662,321],[680,332],[720,333]], RIBBON[180][1])
for n in [210,299]:
    RIBBON[n] = ([[0,267],[24,286],[50,305],[78,320],[109,328],[140,302],[168,285],[207,283],[250,290],[296,298],[347,303],[400,304],[455,294],[510,297],[565,308],[622,322],[650,333],[663,321],[680,332],[720,333]], RIBBON[n][1])
for n in list(G):
    if n >= 150:
        # Pilot source grid: upper brass rim ~230px, lower contact ~365px.
        a,b=G[n]
        a=[[x,y-10-max(0,y-290)*.28] for x,y in a]
        b=[[x,y-10-max(0,y-290)*.28] for x,y in b]
        G[n]=(a,b)

# The short rear flip changes topology too quickly for 20->30 interpolation.
G[25] = ([[56,252],[86,253],[86,247],[153,245],[154,259],[175,252],[177,267],[209,256],[211,278],[243,259],[246,285],[276,264],[288,289],[298,291],[301,300],[327,301],[350,300],[370,312],[390,321],[414,293],[438,266],[449,280],[429,303],[412,327],[398,342]], [[56,334],[88,338],[128,345],[175,349],[264,359],[301,350],[341,348],[378,347],[398,342]])
G[35] = ([[56,250],[86,252],[86,247],[152,244],[152,257],[174,251],[175,264],[208,255],[210,273],[245,257],[248,285],[278,258],[284,291],[293,283],[300,266],[311,294],[319,311],[342,259],[348,282],[353,311],[375,252],[393,285],[411,271],[427,295],[457,319],[488,336],[513,341],[604,341]], [[56,332],[87,336],[128,342],[175,346],[220,347],[279,347],[334,346],[393,346],[438,339],[474,342],[513,344],[604,344]])
G[65] = ([[56,250],[86,253],[87,247],[151,244],[154,261],[174,251],[179,267],[208,256],[213,275],[246,260],[253,288],[282,258],[289,302],[300,257],[318,304],[336,290],[362,273],[392,290],[420,319],[430,306],[460,299],[493,307],[531,324],[577,341],[617,325],[650,311],[680,305],[720,306]], [[56,332],[88,337],[129,343],[175,347],[220,348],[278,347],[337,346],[394,346],[440,334],[476,335],[512,340],[550,343],[577,345],[617,335],[650,324],[680,319],[720,319]])


def conservative_mask(shape_mask):
    """One half-resolution pixel of safety protects low-contrast paper edges."""
    mask=Image.fromarray(np.uint8(shape_mask)*255)
    return mask.filter(ImageFilter.MaxFilter(3))


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def raster(shape):
    im = Image.new('L', SIZE)
    # Guides for props are already two directed contour runs; paper curves are
    # upper/lower x profiles and need the lower profile reversed.
    top, bottom = shape
    is_prop = len(top) > 1 and top[-1][0] < top[len(top)//2][0]
    points = top if is_prop else top + bottom[::-1]
    ImageDraw.Draw(im).polygon([tuple(p) for p in points], fill=255)
    return np.asarray(im, dtype=np.float32) / 255


def curve_profile(points, start_x=0):
    """Monotone cubic interpolation for the broad ribbon curves, no overshoot."""
    p=np.asarray(points,dtype=float)
    if np.any(np.diff(p[:,0])<=0):return points
    h=np.diff(p[:,0]);s=np.diff(p[:,1])/h
    m=np.r_[s[0],(s[:-1]+s[1:])/2,s[-1]]
    for k,d in enumerate(s):
        if d==0:m[k]=0;m[k+1]=0
        else:
            if m[k]*d<0:m[k]=0
            if m[k+1]*d<0:m[k+1]=0
            ratio=(m[k]/d)**2+(m[k+1]/d)**2
            if ratio>9:
                factor=3/np.sqrt(ratio);m[k]*=factor;m[k+1]*=factor
    out=[]
    for k in range(len(h)):
        if p[k,0]<start_x:out.append(p[k].tolist());continue
        t=np.linspace(0,1,max(2,int(h[k])+1),endpoint=False)
        y=(2*t**3-3*t**2+1)*p[k,1]+(t**3-2*t**2+t)*h[k]*m[k]+(-2*t**3+3*t**2)*p[k+1,1]+(t**3-t**2)*h[k]*m[k+1]
        out.extend(np.column_stack([p[k,0]+t*h[k],y]).tolist())
    out.append(p[-1].tolist());return out


def interp_mask(guides, index):
    keys = sorted(guides)
    lo = max(k for k in keys if k <= index)
    hi = min(k for k in keys if k >= index)
    if lo == hi:
        return raster(guides[lo])
    if guides is RIBBON or index < 140:
        # Interpolate upper/lower column profiles separately for thin paper.
        # A distance-field blend can erase a moving strip narrower than its
        # displacement; keeping both edges explicitly preserves connectivity.
        xs=np.arange(SIZE[0]);yy=np.arange(SIZE[1])[:,None]
        def profile(key):
            a=raster(guides[key])>0;valid=a.any(axis=0);vx=xs[valid]
            top=np.argmax(a,axis=0);bottom=a.shape[0]-np.argmax(a[::-1],axis=0)
            return np.interp(xs,vx,top[valid]),np.interp(xs,vx,bottom[valid]),vx[0],vx[-1]
        at,ab,al,ar=profile(lo);bt,bb,bl,br=profile(hi)
        t=(index-lo)/(hi-lo)
        top=at*(1-t)+bt*t;bottom=ab*(1-t)+bb*t
        return ((yy>=top)&(yy<=np.maximum(bottom,top+1))&(xs>=al*(1-t)+bl*t)&(xs<=ar*(1-t)+br*t)).astype(np.float32)
    # Same L1 signed-distance technique as the existing S01->S02 matte tool.
    # Unlike arc-length interpolation, growing the right tail cannot shift
    # already-stationary folds on the left.
    def distance(binary):
        h,w=binary.shape;x=np.arange(w,dtype=np.float32)
        d=np.where(binary,10000,0).astype(np.float32)
        for y in range(h):
            if y:d[y]=np.minimum(d[y],d[y-1]+1)
            d[y]=np.minimum.accumulate(d[y]-x)+x
            d[y]=np.minimum.accumulate((d[y]+x)[::-1])[::-1]-x
        for y in range(h-1,-1,-1):
            if y+1<h:d[y]=np.minimum(d[y],d[y+1]+1)
            d[y]=np.minimum.accumulate(d[y]-x)+x
            d[y]=np.minimum.accumulate((d[y]+x)[::-1])[::-1]-x
        return d
    def sdf(key):
        cache_key=(id(guides),key)
        if cache_key not in FIELDS:
            hard=raster(guides[key])>0
            FIELDS[cache_key]=distance(hard)-distance(~hard)
        return FIELDS[cache_key]
    t = (index-lo)/(hi-lo)
    return (sdf(lo)*(1-t)+sdf(hi)*t>0).astype(np.float32)


def background(rgb):
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[:h:8, :w:8]
    x, y = xx/w, yy/h
    basis = np.stack([x*0+1, x, y, x*x, x*y, y*y], axis=-1)
    use = (yy < h*0.52) | ((yy > h*.94) & (xx < w*.88))
    values = rgb[::8, ::8]
    for _ in range(3):
        coeff = np.linalg.lstsq(basis[use], values[use], rcond=None)[0]
        error = np.linalg.norm(values-basis@coeff, axis=-1)
        use &= error < 7
    yy, xx = np.mgrid[:h, :w]
    x, y = xx/w, yy/h
    return np.stack([x*0+1,x,y,x*x,x*y,y*y],axis=-1)@coeff


def matte(im, index):
    mask = interp_mask(G, index)
    if index >= 140:
        mask = np.maximum(mask, interp_mask(RIBBON, index))
    # A topology change occurs when the last fan exits and the prop enters.
    # Never interpolate a fan contour directly into the rigid prop.
    if 140 < index < 150:
        mask = interp_mask(RIBBON, index)
    body = conservative_mask(mask)
    outer = np.asarray(body.filter(ImageFilter.MaxFilter(15))) > 0
    body = body.resize(im.size,Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.55))
    a = np.asarray(body,dtype=np.float32)/255
    original = np.asarray(im,dtype=np.float32)
    small_bg=background(np.asarray(im.resize(SIZE,Image.Resampling.LANCZOS),dtype=np.float32))
    bg=np.stack([np.asarray(Image.fromarray(small_bg[...,c].astype('float32')).resize(im.size,Image.Resampling.BICUBIC)) for c in range(3)],axis=-1)
    nearby = np.asarray(Image.fromarray(np.uint8(outer)*255).filter(ImageFilter.GaussianBlur(7)).resize(im.size),dtype=np.float32)/255
    # Only dark, local deviations below the artwork become soft shadow alpha.
    shade = np.clip((np.mean(bg-original,axis=-1)-3)/np.maximum(np.mean(bg,axis=-1)-38,1),0,.55)
    shade *= nearby * (np.indices(a.shape)[0] > 580)
    yy,xx=np.indices(a.shape)
    # The far ribbon rests around y690: its floor shadow must not extend deep
    # into the empty lower margin. Keep the deeper contact shadow for the prop.
    shade *= (xx<600)|(yy<730)
    combined = a + shade*(1-a)
    color = original.copy()
    edge = (a>.025)&(a<.975)
    color[edge] = np.clip((original[edge]-(1-a[edge,None])*bg[edge])/a[edge,None],0,255)
    premul = a[...,None]*color + ((1-a)*shade)[...,None]*np.array([38,31,23])
    color = np.divide(premul,combined[...,None],out=np.zeros_like(premul),where=combined[...,None]>0)
    rgba = np.dstack([np.round(color).astype('uint8'),np.round(combined*255).astype('uint8')])
    # Preserve fully opaque RGB exactly, including printed math and glass.
    rgba[rgba[...,3]==255,:3] = original[rgba[...,3]==255].astype('uint8')
    return Image.fromarray(rgba), body


def contact(indices, folder, output):
    canvas=Image.new('RGB',(1440,len(indices)*290),'#dddddd');d=ImageDraw.Draw(canvas)
    for row,n in enumerate(indices):
        im=Image.open(folder/f'frame-{n:04}.webp').convert('RGBA')
        for col,bg in enumerate(['#f7f3e8','#263448','#bcbcbc']):
            tile=Image.new('RGBA',im.size,bg)
            if col==2:
                td=ImageDraw.Draw(tile)
                for y in range(0,im.height,32):
                    for x in range(0,im.width,32):
                        if (x//32+y//32)%2:td.rectangle((x,y,x+31,y+31),fill='#e6e6e6')
            tile.alpha_composite(im)
            tile=tile.convert('RGB').resize((480,270))
            canvas.paste(tile,(col*480,row*290))
            d.text((col*480+4,row*290+273),f'{n:04} / {bg}',fill='#222222')
    canvas.save(output,quality=95)


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--all',action='store_true');args=ap.parse_args()
    REVIEW.mkdir(exist_ok=True,parents=True);OUT.mkdir(exist_ok=True,parents=True)
    files=sorted(SRC.glob('frame-*.webp'))
    assert len(files)==300 and [p.name for p in files]==[f'frame-{n:04}.webp' for n in range(300)]
    records=[{'index':n,'file':p.name,'sha256':sha(p),'size':list(Image.open(p).size)} for n,p in enumerate(files)]
    baseline={'frames':records,'previewSha256':sha(ROOT/'PREVIEW.html')}
    bp=REVIEW/'baseline.json'
    if bp.exists():assert json.loads(bp.read_text(encoding='utf8'))==baseline,'Baseline changed'
    else:bp.write_text(json.dumps(baseline,indent=2)+'\n',encoding='utf8')
    (REVIEW/'guides.json').write_text(json.dumps({'coordinates':list(SIZE),'body':G,'ribbon':RIBBON,'curve':'monotone cubic for ribbon; polygon for folds/rigid prop'},indent=2)+'\n',encoding='utf8')
    for n in G:
        if 90<=n<=140:
            G[n]=(curve_profile(G[n][0],300 if n<120 else 0),curve_profile(G[n][1],300 if n<120 else 0))
    for n in RIBBON:
        RIBBON[n]=(curve_profile(RIBBON[n][0]),curve_profile(RIBBON[n][1]))
    indices=list(range(300)) if args.all else [0,20,25,35,40,45,65,75,85,90,95,105,115,120,140,145,150,155,175,180,205,210,299]
    dest=OUT if args.all else REVIEW/'pilot';dest.mkdir(exist_ok=True)
    first_by_hash={}
    for n in indices:first_by_hash.setdefault(records[n]['sha256'],n)
    def process(n):
        im=Image.open(files[n]).convert('RGB');assert im.size==(1440,810)
        cut,_=matte(im,n)
        cut.save(dest/files[n].name,lossless=True,method=2,exact=True)
        return n
    # Two bounded image workers; no dependency installation or external service.
    with ThreadPoolExecutor(max_workers=2) as pool:
        for seq,n in enumerate(pool.map(process,first_by_hash.values())):
            if seq%25==0:print(f'encoded {seq+1}/{len(first_by_hash)} unique images (index {n})',flush=True)
    outputs=[]
    for n in indices:
        path=dest/files[n].name
        digest=records[n]['sha256']
        if first_by_hash[digest]!=n:
            path.write_bytes((dest/files[first_by_hash[digest]].name).read_bytes())
        cut=np.asarray(Image.open(path).convert('RGBA'));source=np.asarray(Image.open(files[n]).convert('RGB'))
        core=cut[...,3]==255
        assert np.array_equal(cut[core,:3],source[core]),f'Core RGB changed {n}'
        assert np.all(cut[:400,:,3]==0),'Background above artwork not clear'
        assert np.all(cut[740:,1320:,3]==0),'Background corner not clear'
        outputs.append({'index':n,'file':path.name,'sourceSha256':digest,'sha256':sha(path),'bytes':path.stat().st_size,'alphaBounds':Image.fromarray(cut[...,3]).getbbox(),'opaquePixels':int(core.sum()),'softPixels':int(((cut[...,3]>0)&(cut[...,3]<255)).sum())})
        if n%25==0:print(f'processed {n}',flush=True)
    contact([0,40,90,120,180,299] if args.all else [0,25,35,65,95,120,175,299],dest,REVIEW/('alpha-sheet.jpg' if args.all else 'pilot-sheet.jpg'))
    for p,r in zip(files,records):assert sha(p)==r['sha256'],'Source changed'
    assert sha(ROOT/'PREVIEW.html')==baseline['previewSha256']
    result={'version':1,'source':'../frames-v001','size':[1440,810],'count':len(outputs),'format':'lossless WebP RGBA','fps':None,'timing':'source indices retained; no timing metadata supplied with source frames','method':'authored silhouette guides + connected upper/lower ribbon profile interpolation + L1 signed-distance interpolation for rigid prop + monotone ribbon curves + antialiasing + local estimated shadow matte','glass':'baked source RGB retained; not reconstructed optical transmission','sourceUnchanged':True,'coreRGBExact':True,'previewUnchanged':True,'approved':False,'totalBytes':sum(r['bytes'] for r in outputs),'frames':outputs}
    (dest/'manifest.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print(json.dumps({k:v for k,v in result.items() if k!='frames'}),flush=True)


FIELDS={}
if __name__=='__main__':main()
