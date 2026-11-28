"""Cert SD cards for the about page, built on the FLYERWRK SD Card Mockup.

For every cert this paints a label (Departure Mono, the cert's badge or an
issuer monogram on a Bayer-dithered field in its colour, a vertical name strip,
a barcode), drops it into the mockup's label slot, puts the mockup's own print
textures over it (hard light, as in the PSD), and closes the clear case.
One shared back: the gold contacts with a rydr.info roundel where the mockup's
logo was.

Layers come from the PSDs, extracted to LAYERS by extract (run once):
  python sd_cards.py extract "<mockup dir>" LAYERS
  python sd_cards.py build LAYERS FONT.ttf public/certs scripts/art/src

Badge art is read from scripts/art/src/ (it never ships with the site).

Outputs (webp, the bare card, no case):
  <id>-card.webp   the front of each card, 600 px, for the viewer
  <id>-sm.webp     the front, 184 px, for the row
  card-back.webp   the shared back: gold contacts and the roundel
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

# ---------------------------------------------------------------- certs
CERTS = [
    {'id': 'google-cyber', 'title': 'GOOGLE', 'strip': 'CYBERSECURITY', 'sub': 'PROFESSIONAL CERTIFICATE',
     'issuer': 'COURSERA', 'date': 'NOV 2026', 'colour': (66, 133, 244), 'badge': 'google-cybersecurity.png', 'no': '01'},
    {'id': 'security-plus', 'title': 'COMPTIA', 'strip': 'SECURITY+', 'sub': 'SY0-701',
     'issuer': 'COMPTIA', 'date': 'IN PROGRESS', 'colour': (232, 50, 60), 'mono': 'S+', 'no': '02', 'pending': True},
    {'id': 'eshikhon-webapp', 'title': 'ESHIKHON', 'strip': 'WEB APP SEC', 'sub': 'CEH CURRICULUM',
     'issuer': 'ESHIKHON', 'date': 'COMPLETED', 'colour': (255, 140, 46), 'mono': 'W/A', 'no': '03'},
]

LIME = (165, 255, 63)
INK = (232, 232, 228)
PAPER = (17, 17, 17)

# mockup geometry (3000 x 3000 canvas)
LABEL_BOX = (1005, 896, 1995, 2166)
CARD_BOX = (893, 691, 2108, 2311)
BACK_CARD_BOX = (890, 689, 2106, 2312)
CARD_W = 600          # px wide: the viewer (shown ~330 px, so sharp at 2x)
SMALL_W = 184         # px wide: the row (shown 92 px, 2x)
CASE_FRONT = (620, 590, 2437, 2411)
CASE_BACK = (563, 590, 2380, 2411)
STICKER_FRONT = (751, 1272, 880, 1791)
STICKER_BACK = (1226, 2066, 1743, 2187)
LOGO_BOX = (1102, 1180, 1866, 1945)


def extract(mockup_dir, out):
    from psd_tools import PSDImage
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)

    def full(l):
        im = (l.topil() or l.composite()).convert('RGBA')
        c = Image.new('RGBA', (3000, 3000), (0, 0, 0, 0))
        c.paste(im, (l.left, l.top))
        return c

    def only(psd, names):
        keep = set()
        for l in psd.descendants():
            if l.name in names:
                keep.add(id(l))
                for d in l.descendants() if l.is_group() else []:
                    keep.add(id(d))
                p = l.parent
                while p is not None and p is not psd:
                    keep.add(id(p))
                    p = p.parent
        return psd.composite(layer_filter=lambda l: id(l) in keep, force=True)

    f = PSDImage.open(Path(mockup_dir) / 'SD Card Mockup - Front.psd')
    by = {}
    for l in f.descendants():
        by.setdefault(l.name, []).append(l)
    only(f, {'Lock Button', 'SD Card Front'}).save(out / 'front_card.png')
    full(by['< EDIT - Your Design'][0]).save(out / 'front_label_so.png')
    m = by['Label'][0].mask
    mk = Image.new('L', (3000, 3000), m.background_color)
    mk.paste(m.topil(), (m.left, m.top))
    mk.save(out / 'front_label_mask.png')
    full([l for l in by['Texture 2'] if l.kind == 'pixel'][0]).save(out / 'front_tex2.png')
    full(by['Layer 1'][0]).save(out / 'front_tex1.png')
    full(by['Case'][0]).save(out / 'front_case.png')
    full(by['sticker'][0]).save(out / 'front_sticker.png')

    b = PSDImage.open(Path(mockup_dir) / 'SD Card Mockup - Back.psd')
    by = {}
    for l in b.descendants():
        by.setdefault(l.name, []).append(l)
    only(b, {'Lock Button', 'SD Card Back'}).save(out / 'back_card.png')
    full(by['Case'][0]).save(out / 'back_case.png')
    full(by['sticker'][0]).save(out / 'back_sticker.png')


# ---------------------------------------------------------------- helpers
def f32(im):
    return np.asarray(im, dtype=np.float32) / 255.0


def hard_light(base, top):
    """PSD hard light of top (RGBA) over base (RGBA), both float 0..1"""
    b, t, a = base[..., :3], top[..., :3], top[..., 3:4]
    hl = np.where(t < 0.5, 2 * b * t, 1 - 2 * (1 - b) * (1 - t))
    out = base.copy()
    out[..., :3] = b * (1 - a) + hl * a
    return out


BAYER = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) + 0.5) / 16


def dither_field(w, h, colour, dot=6, seed=0):
    """the site's look: a Bayer 4x4 ordered dither, big dots, colour on near-black"""
    gw, gh = w // dot + 1, h // dot + 1
    yy, xx = np.mgrid[0:gh, 0:gw].astype(np.float32)
    cx, cy = gw * 0.5, gh * 0.42
    r = np.hypot((xx - cx) / gw, (yy - cy) / gh)
    v = np.clip(1.15 - r * 1.35, 0, 1) ** 1.1
    rng = np.random.default_rng(seed)
    v = np.clip(v + rng.normal(0, 0.03, v.shape), 0, 1)
    on = v > BAYER[(yy % 4).astype(int), (xx % 4).astype(int)]
    img = np.zeros((gh, gw, 3), np.float32)
    img[:] = np.array(PAPER) / 255
    img[on] = np.array(colour) / 255 * 0.92
    im = Image.fromarray((img * 255).astype(np.uint8)).resize((gw * dot, gh * dot), Image.NEAREST)
    # round dots, not squares: mask each cell with a circle
    m = Image.new('L', (dot * 4, dot * 4), 0)
    ImageDraw.Draw(m).ellipse([1, 1, dot * 4 - 2, dot * 4 - 2], fill=255)
    m = m.resize((dot, dot), Image.LANCZOS)
    tile = Image.new('L', (gw * dot, gh * dot))
    for y in range(gh):
        for x in range(gw):
            tile.paste(m, (x * dot, y * dot))
    bg = Image.new('RGB', im.size, PAPER)
    bg.paste(im, (0, 0), tile)
    return bg.crop((0, 0, w, h))


def barcode(draw, x, y, w, h, seed):
    rng = np.random.default_rng(seed)
    cx = x
    while cx < x + w:
        bw = int(rng.choice([3, 3, 5, 7]))
        if rng.random() < 0.62:
            draw.rectangle([cx, y, cx + bw - 1, y + h], fill=INK)
        cx += bw + int(rng.choice([3, 4, 6]))


def fit_font(path, text, max_w, start):
    size = start
    while size > 10:
        f = ImageFont.truetype(path, size)
        if f.getlength(text) <= max_w:
            return f
        size -= 2
    return ImageFont.truetype(path, size)


# ---------------------------------------------------------------- label art
def label(cert, font, badges_dir):
    W, H = LABEL_BOX[2] - LABEL_BOX[0], LABEL_BOX[3] - LABEL_BOX[1]
    im = Image.new('RGB', (W, H), PAPER)
    d = ImageDraw.Draw(im)
    col = cert['colour']
    pad = 34

    # header: issuer wordmark + cert number in a lime box
    f_title = fit_font(font, cert['title'], W - pad * 2 - 150, 112)
    d.text((pad, 52), cert['title'], font=f_title, fill=INK, anchor='lm')
    nb = (W - pad - 112, 14, W - pad, 92)
    d.rounded_rectangle(nb, radius=12, outline=LIME, width=5)
    d.text(((nb[0] + nb[2]) / 2, (nb[1] + nb[3]) / 2 + 2), cert['no'], font=ImageFont.truetype(font, 46), fill=LIME, anchor='mm')
    d.text((pad, 118), cert['sub'], font=ImageFont.truetype(font, 30), fill=(140, 140, 136), anchor='lm')

    # art panel: dithered field in the cert's colour, badge or monogram on top
    ax0, ay0, ax1, ay1 = pad, 150, 690, 1085
    art = dither_field(ax1 - ax0, ay1 - ay0, col, dot=7, seed=int(cert['no']))
    if cert.get('pending'):
        art = Image.blend(art, art.convert('L').convert('RGB'), 0.75)
    im.paste(art, (ax0, ay0))
    if cert.get('badge'):
        bdg = Image.open(Path(badges_dir) / cert['badge']).convert('RGBA')
        s = 520
        bdg = bdg.resize((s, s), Image.LANCZOS)
        sh = Image.new('RGBA', bdg.size, (0, 0, 0, 0))
        sh.putalpha(bdg.getchannel('A').point(lambda a: a * 0.6))
        sh = sh.filter(ImageFilter.GaussianBlur(14))
        bx, by_ = ax0 + (ax1 - ax0 - s) // 2, ay0 + (ay1 - ay0 - s) // 2 - 10
        im.paste(sh, (bx + 10, by_ + 18), sh)
        im.paste(bdg, (bx, by_), bdg)
    else:
        mf = fit_font(font, cert['mono'], (ax1 - ax0) - 120, 300)
        cx, cy = (ax0 + ax1) / 2, (ay0 + ay1) / 2 - 10
        d.text((cx + 10, cy + 12), cert['mono'], font=mf, fill=(0, 0, 0), anchor='mm')
        d.text((cx, cy), cert['mono'], font=mf, fill=INK, anchor='mm')
    # thin frame + corner ticks round the art, like a viewfinder
    d.rectangle([ax0, ay0, ax1 - 1, ay1 - 1], outline=(40, 40, 40), width=2)
    for (x, y, sx, sy) in [(ax0, ay0, 1, 1), (ax1 - 1, ay0, -1, 1), (ax0, ay1 - 1, 1, -1), (ax1 - 1, ay1 - 1, -1, -1)]:
        d.line([x, y, x + 36 * sx, y], fill=INK, width=4)
        d.line([x, y, x, y + 36 * sy], fill=INK, width=4)
    if cert.get('pending'):
        st = ImageFont.truetype(font, 44)
        d.rounded_rectangle([ax0 + 26, ay1 - 92, ax0 + 26 + st.getlength('IN PROGRESS') + 40, ay1 - 30], radius=8, fill=LIME)
        d.text((ax0 + 46, ay1 - 61), 'IN PROGRESS', font=st, fill=PAPER, anchor='lm')

    # right strip: pale panel with the cert name running up it
    sx0, sy0, sx1, sy1 = 712, 150, W - pad + 10, H
    d.rounded_rectangle([sx0, sy0, sx1, sy1 + 40], radius=26, fill=(204, 204, 198))
    strip = Image.new('RGBA', (sy1 - sy0 - 60, sx1 - sx0), (0, 0, 0, 0))
    sd = ImageDraw.Draw(strip)
    sf = fit_font(font, cert['strip'], strip.width - 40, 150)
    sd.text((20, strip.height / 2), cert['strip'], font=sf, fill=PAPER, anchor='lm')
    strip = strip.rotate(-90, expand=True)
    im.paste(strip, (sx0, sy0 + 30), strip)

    # bottom: barcode + issue line
    barcode(d, pad, 1110, 420, 70, seed=int(cert['no']) * 7)
    f_s = ImageFont.truetype(font, 28)
    d.text((pad, 1222), f"{cert['issuer']}  /  {cert['date']}", font=f_s, fill=(150, 150, 146), anchor='lm')
    d.text((480, 1145), 'RYDR.INFO', font=ImageFont.truetype(font, 34), fill=INK, anchor='lm')
    d.text((480, 1180), '/CERTS', font=ImageFont.truetype(font, 34), fill=LIME, anchor='lm')
    return im


def sticker_text(canvas, box, text, font, vertical):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    if vertical:
        t = Image.new('RGBA', (h, w), (0, 0, 0, 0))
    else:
        t = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(t)
    f = fit_font(font, text, t.width * 0.72, int(t.height * 0.5))
    d.text((t.width / 2, t.height / 2 + 2), text, font=f, fill=(34, 40, 66, 235), anchor='mm')
    if vertical:
        t = t.rotate(90, expand=True)
    canvas.alpha_composite(t, (x0, y0))


# ---------------------------------------------------------------- build
def build(layers, font, out, badges_dir):
    L = Path(layers)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    ld = lambda n: Image.open(L / f'{n}.png').convert('RGBA')

    card = ld('front_card')
    so_a = ld('front_label_so').getchannel('A')
    gmask = f32(Image.open(L / 'front_label_mask.png').convert('L'))[..., None]
    tex2, tex1 = f32(ld('front_tex2')), f32(ld('front_tex1'))
    case, stick = ld('front_case'), ld('front_sticker')
    manifest = []

    for cert in CERTS:
        art = label(cert, font, badges_dir)
        lab = Image.new('RGBA', (3000, 3000), (0, 0, 0, 0))
        lab.paste(art.convert('RGBA'), LABEL_BOX[:2])
        lab.putalpha(Image.fromarray(np.minimum(f32(so_a), f32(lab.getchannel('A'))).__mul__(255).astype(np.uint8)))

        # the Label group: art, then the mockup's textures in hard light, all inside the group mask
        grp = f32(lab)
        for t in (tex2, tex1):
            grp = hard_light(grp, t) if True else grp
            grp[..., 3] = np.maximum(grp[..., 3], 0)  # textures only change colour, not coverage
        grp[..., 3:4] *= gmask
        grp_im = Image.fromarray((np.clip(grp, 0, 1) * 255).astype(np.uint8), 'RGBA')

        front = card.copy()
        front.alpha_composite(grp_im)
        # the bare card, no case
        bare = front.crop(CARD_BOX)
        for w, suffix, q in ((CARD_W, 'card', 82), (SMALL_W, 'sm', 85)):
            bare.resize((w, round(w * bare.height / bare.width)), Image.LANCZOS) \
                .save(out / f"{cert['id']}-{suffix}.webp", quality=q, method=6)
        manifest.append(cert['id'])
        print('built', cert['id'])

    # shared back: contacts + a rydr.info roundel in white
    back = ld('back_card')
    back.alpha_composite(roundel(font, ld('front_tex1')))
    back.crop(BACK_CARD_BOX).resize((CARD_W, round(CARD_W * (BACK_CARD_BOX[3] - BACK_CARD_BOX[1]) / (BACK_CARD_BOX[2] - BACK_CARD_BOX[0]))), Image.LANCZOS) \
        .save(out / 'card-back.webp', quality=82, method=6)
    print('built back', json.dumps(manifest))


def roundel(font, grunge):
    """circular wordmark with the site's pixel bolt in the middle, printed white and a bit worn"""
    x0, y0, x1, y1 = LOGO_BOX
    S = x1 - x0
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = S / 2
    d.ellipse([10, 10, S - 10, S - 10], outline=(255, 255, 255, 255), width=10)
    d.ellipse([150, 150, S - 150, S - 150], outline=(255, 255, 255, 255), width=8)
    text = 'RYDR.INFO * CYBERSECURITY * PURDUE * '
    f = ImageFont.truetype(font, 62)
    r = c - 80
    total = sum(f.getlength(ch) for ch in text)
    a = -math.pi / 2 - (total / r) / 2 + math.pi
    a = -math.pi / 2
    step_scale = (2 * math.pi * r) / total
    for ch in text:
        w = f.getlength(ch) * step_scale
        mid = a + (w / 2) / r
        g = Image.new('RGBA', (90, 90), (0, 0, 0, 0))
        ImageDraw.Draw(g).text((45, 45), ch, font=f, fill=(255, 255, 255, 255), anchor='mm')
        g = g.rotate(-math.degrees(mid) - 90, resample=Image.BICUBIC)
        im.alpha_composite(g, (int(c + r * math.cos(mid) - 45), int(c + r * math.sin(mid) - 45)))
        a += w / r
    # the bolt (the site cursor), as chunky pixels
    BOLT = ['#......', '.##....', '..###..', '...###.', '.######', '..###..', '...###.', '....###']
    px = 44
    bw, bh = len(BOLT[0]) * px, len(BOLT) * px
    ox, oy = c - bw / 2, c - bh / 2
    for y, row in enumerate(BOLT):
        for x, ch in enumerate(row):
            if ch == '#':
                d.rectangle([ox + x * px, oy + y * px, ox + (x + 1) * px - 3, oy + (y + 1) * px - 3], fill=(255, 255, 255, 255))
    # worn print: knock the alpha back with the mockup's paper texture
    g = grunge.crop((LABEL_BOX[0], LABEL_BOX[1], LABEL_BOX[0] + S, LABEL_BOX[1] + S)).convert('L')
    gv = f32(g)
    gv = (gv - gv.min()) / (gv.max() - gv.min() + 1e-6)
    a_ = f32(im.getchannel('A')) * np.clip(0.55 + 0.6 * gv, 0, 0.92)
    im.putalpha(Image.fromarray((a_ * 255).astype(np.uint8)))
    full = Image.new('RGBA', (3000, 3000), (0, 0, 0, 0))
    full.alpha_composite(im, (x0, y0))
    return full


if __name__ == '__main__':
    if sys.argv[1] == 'extract':
        extract(sys.argv[2], sys.argv[3])
    else:
        build(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5])
