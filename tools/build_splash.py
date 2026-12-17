"""iPhone launch images: the dark start colour with the wordmark, one per screen size.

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

def make(w, h, r):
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
    x, y = (W - tw) // 2 - box[0], top - box[1] + int(44 * r * .12)
    glow = Image.new('RGB', (W, H), (0, 0, 0)); ImageDraw.Draw(glow).text((x, y + 2 * r), text, font=font, fill=GLOW)
    img = ImageChops.add(img, glow.filter(ImageFilter.GaussianBlur(14 * r)))      # the glow adds light behind the letters
    d = ImageDraw.Draw(img); d.text((x, y), text, font=font, fill=INK)
    bw, bh = 170 * r, 4 * r; bx, by = (W - bw) // 2, int(top + 44 * r * 1.25 + 18 * r)
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=bh // 2, fill=BAR)
    return img

def main():
    out = os.path.join(ROOT, 'splash'); os.makedirs(out, exist_ok=True); links = []
    for w, h, r in SIZES:
        name = '%dx%d.jpg' % (w * r, h * r)
        make(w, h, r).save(os.path.join(out, name), 'JPEG', quality=82, optimize=True, progressive=True)
        links.append('<link rel="apple-touch-startup-image" media="(device-width: %dpx) and (device-height: %dpx) and (-webkit-device-pixel-ratio: %d) and (orientation: portrait)" href="splash/%s">' % (w, h, r, name))
        print(name, os.path.getsize(os.path.join(out, name)))
    print('\nThe <head> of index.html lists them like this:\n' + '\n'.join(links))

if __name__ == '__main__':
    main()
