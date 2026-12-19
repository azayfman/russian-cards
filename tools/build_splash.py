"""iPhone and iPad launch images: the dark start colour with the wordmark, one per screen size (an iPad has one for each way up).

iOS shows the image whose media query matches the device exactly while a home-screen app starts,
so the first thing on screen is the same wordmark the page then draws.

    python tools/build_splash.py            (needs Pillow built with WOFF2 support)
"""
import io, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BG = (14, 9, 7); INK = (240, 228, 208); GLOW = (150, 28, 34); BAR = (58, 44, 38)
# CSS points and pixel ratio of iPhones from the X onward
SIZES = [(440, 956, 3), (430, 932, 3), (428, 926, 3), (402, 874, 3), (393, 852, 3), (390, 844, 3), (375, 812, 3), (414, 896, 3), (414, 896, 2), (375, 667, 2)]
# iPads (all at a pixel ratio of 2): mini, 9.7-inch, 10.2-inch, 10.9 and 11-inch Air, 10.5-inch, 11-inch Pro, 11-inch Pro (M4), 12.9 and 13-inch, 13-inch Pro (M4)
IPADS = [(744, 1133), (768, 1024), (810, 1080), (820, 1180), (834, 1112), (834, 1194), (834, 1210), (1024, 1366), (1032, 1376)]
RAIL = 96      # css/wide.css: on an iPad the tabs are a rail down the left, so the page centres the wordmark in what is left

def make(w, h, r, rail=0):
    W, H = w * r, h * r
    img = Image.new('RGB', (W, H), BG)
    font = ImageFont.truetype(os.path.join(ROOT, 'fonts', 'alegreya-cyrillic-wght-normal.woff2'), 44 * r)
    try: font.set_variation_by_axes([700])
    except Exception: pass
    text = 'Русский'
    box = font.getbbox(text); tw, th = box[2] - box[0], box[3] - box[1]
    # the page centres a 70vh block holding the wordmark and an 18px gap above a 4px bar
    block = 44 * r * 1.25 + 18 * r + 4 * r
    top = int(H * .70 / 2 - block / 2) + int(16 * r)
    x, y = (W - tw) // 2 - box[0] + rail * r // 2, top - box[1] + int(44 * r * .12)
    glow = Image.new('RGB', (W, H), (0, 0, 0)); ImageDraw.Draw(glow).text((x, y + 2 * r), text, font=font, fill=GLOW)
    img = ImageChops.add(img, glow.filter(ImageFilter.GaussianBlur(14 * r)))      # the glow adds light behind the letters
    d = ImageDraw.Draw(img); d.text((x, y), text, font=font, fill=INK)
    bw, bh = 170 * r, 4 * r; bx, by = (W - bw) // 2 + rail * r // 2, int(top + 44 * r * 1.25 + 18 * r)
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=bh // 2, fill=BAR)
    return img

def main():
    out = os.path.join(ROOT, 'splash'); os.makedirs(out, exist_ok=True); links = []
    for w, h, r in SIZES:
        name = '%dx%d.jpg' % (w * r, h * r)
        make(w, h, r).save(os.path.join(out, name), 'JPEG', quality=82, optimize=True, progressive=True)
        links.append('<link rel="apple-touch-startup-image" media="(device-width: %dpx) and (device-height: %dpx) and (-webkit-device-pixel-ratio: %d) and (orientation: portrait)" href="splash/%s">' % (w, h, r, name))
        print(name, os.path.getsize(os.path.join(out, name)))
    for w, h in IPADS:
        for o, (cw, ch) in (('portrait', (w, h)), ('landscape', (h, w))):
            name = '%dx%d.jpg' % (cw * 2, ch * 2)
            make(cw, ch, 2, RAIL).save(os.path.join(out, name), 'JPEG', quality=82, optimize=True, progressive=True)
            links.append('<link rel="apple-touch-startup-image" media="(device-width: %dpx) and (device-height: %dpx) and (-webkit-device-pixel-ratio: 2) and (orientation: %s)" href="splash/%s">' % (w, h, o, name))
            print(name, os.path.getsize(os.path.join(out, name)))
    print('\nThe <head> of index.html lists them like this:\n' + '\n'.join(links))

if __name__ == '__main__':
    main()
