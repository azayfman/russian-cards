"""Turn source paintings into theme assets: bg.webp (the painting), depth.webp (near = white), thumb.webp, and a palette report.

  build_themes.py <work_dir> <repo_dir> [id ...]      (no ids = every theme whose source exists and whose assets are missing)

<work_dir>/art/sources.json lists the source image of each theme. Needs pillow, numpy, torch and transformers
(the depth maps come from Depth Anything V2 Small, run on the CPU).
"""
import sys, os, json, io, colorsys
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
W, REPO = sys.argv[1], sys.argv[2]; only = set(sys.argv[3:])
# sources.json maps a theme id to [path of the source image, optional crop box as fractions (l, t, r, b)]
THEMES = {k: (v[0], tuple(v[1]) if len(v) > 1 and v[1] else None) for k, v in json.load(io.open(W + '/art/sources.json', encoding='utf-8')).items()}
CROPS = json.load(io.open(W + '/art/crops.json', encoding='utf-8')) if os.path.exists(W + '/art/crops.json') else {}
MAXDIM = 2880

pipe = None
def depth_of(im):
    global pipe
    if pipe is None:
        from transformers import pipeline
        pipe = pipeline('depth-estimation', model='depth-anything/Depth-Anything-V2-Small-hf', device=-1)
    small = im.copy(); small.thumbnail((896, 896))
    d = pipe(small)['depth'].convert('L')                 # near = bright
    a = np.asarray(d, dtype=np.float32); lo, hi = np.percentile(a, 1), np.percentile(a, 99)
    a = np.clip((a - lo) / max(1e-6, hi - lo), 0, 1)
    d = Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))
    d.thumbnail((640, 640)); return d

def palette(im):
    s = im.copy(); s.thumbnail((160, 160)); a = np.asarray(s.convert('RGB'), dtype=np.float32) / 255
    px = a.reshape(-1, 3); lum = px @ np.array([.2126, .7152, .0722])
    q = s.convert('RGB').quantize(8, method=Image.Quantize.MEDIANCUT); pal = q.getpalette()[:24]; cnt = sorted(q.getcolors(), reverse=True)
    cols = ['#%02x%02x%02x' % tuple(pal[i * 3:i * 3 + 3]) for _, i in cnt]
    hsv = np.array([colorsys.rgb_to_hsv(*p) for p in px[::7]])
    vivid = hsv[(hsv[:, 1] > .45) & (hsv[:, 2] > .45)]
    acc = None
    if len(vivid) > 20:
        hist, edges = np.histogram(vivid[:, 0], bins=24, range=(0, 1)); b = int(hist.argmax()); sel = vivid[(vivid[:, 0] >= edges[b]) & (vivid[:, 0] <= edges[b + 1])]
        h, sv, v = sel.mean(0); acc = '#%02x%02x%02x' % tuple(int(x * 255) for x in colorsys.hsv_to_rgb(h, min(1, sv * 1.05), min(1, v * 1.1)))
    top, bot = a[: a.shape[0] // 4].reshape(-1, 3).mean(0), a[-a.shape[0] // 4:].reshape(-1, 3).mean(0)
    hx = lambda c: '#%02x%02x%02x' % tuple(int(x * 255) for x in c)
    return {'lum': round(float(lum.mean()), 3), 'colors': cols, 'vivid': acc, 'avg': hx(px.mean(0)), 'top': hx(top), 'bottom': hx(bot), 'warm': round(float((px[:, 0] - px[:, 2]).mean()), 3)}

report_path = W + '/art/palettes.json'
report = json.load(io.open(report_path, encoding='utf-8')) if os.path.exists(report_path) else {}
for tid, (src, crop) in THEMES.items():
    out = REPO + '/themes/' + tid
    if only and tid not in only: continue
    if not os.path.exists(src): print('skip (no source yet)', tid); continue
    if not only and os.path.exists(out + '/depth.webp') and tid in report: continue
    im = Image.open(src).convert('RGB')
    crop = CROPS.get(tid, crop)
    if crop: w, h = im.size; im = im.crop((int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h)))
    if max(im.size) > MAXDIM: im.thumbnail((MAXDIM, MAXDIM), Image.LANCZOS)
    os.makedirs(out, exist_ok=True)
    im.save(out + '/bg.webp', 'WEBP', quality=80, method=6)
    depth_of(im).save(out + '/depth.webp', 'WEBP', quality=88, method=6)
    th = im.copy(); th.thumbnail((420, 420)); th.save(out + '/thumb.webp', 'WEBP', quality=72, method=6)
    p = palette(im); p['w'], p['h'] = im.size; report[tid] = p
    print(tid, im.size, 'bg', os.path.getsize(out + '/bg.webp') // 1024, 'KB depth', os.path.getsize(out + '/depth.webp') // 1024, 'KB', p['lum'], p['vivid'], p['avg'], flush=True)
    json.dump(report, io.open(report_path, 'w', encoding='utf-8'), indent=1)
print('themes with assets:', len([t for t in THEMES if os.path.exists(REPO + '/themes/' + t + '/depth.webp')]))
