"""Draw the site's icons and social share image into site/.

    python3 tools/make_site_images.py              the usual icons and share image, into site/
    python3 tools/make_site_images.py christmas    the Christmas icons only, into site/christmas/
    python3 tools/make_site_images.py newyear      the New Year's icons only, into site/newyear/

Which set the site uses is "icons" in site.json.

These are PLACEHOLDERS in the game's own style (a flaming basketball), so the site has a real favicon, home-screen
icon and link preview from day one. Replace them with final art by overwriting the files in site/ at the same sizes.

Only this tool needs Pillow (`pip install pillow`). The game and build.py do not: the PNGs are committed.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent.parent / 'site'
INK, GOLD, HOT, RED, BALL = (43, 30, 58), (255, 210, 63), (255, 122, 26), (255, 59, 47), (255, 138, 31)
BG_TOP, BG_BOTTOM = (70, 46, 96), (43, 30, 58)
FONTS = ['/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf', '/Library/Fonts/Arial Rounded Bold.ttf']
SS = 4   # supersampling: draw big, shrink for smooth edges

FLAME = [(-.36, .20), (-.43, -.05), (-.31, -.30), (-.25, -.13), (-.12, -.50), (-.03, -.29), (.08, -.62),
         (.21, -.27), (.31, -.40), (.43, -.05), (.36, .20), (0, .40)]


PINE_TOP, PINE_BOTTOM = (38, 122, 82), (12, 56, 42)   # the Christmas icons' background
HAT, HAT_DARK, FUR = (222, 40, 58), (168, 22, 44), (255, 250, 242)


NIGHT_TOP, NIGHT_BOTTOM, PARTY, FOIL = (44, 60, 140), (10, 15, 44), (58, 78, 176), (227, 233, 247)   # the New Year's icons


def gradient(w, h, top=BG_TOP, bottom=BG_BOTTOM):
    img = Image.new('RGB', (w, h))
    px = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        px.line([(0, y), (w, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return img


def mark(img, cx, cy, u, flames=True):
    """The flaming basketball, centred on (cx, cy); `u` is the size of one unit (the mark is about 1 unit across)."""
    d = ImageDraw.Draw(img)

    def pts(scale, dy=0):
        return [(cx + x * scale * u, cy + (y * scale + dy) * u) for x, y in FLAME]
    lw = max(2, round(u * .045))
    if flames:
        outer = pts(1)
        d.polygon(outer, fill=RED)
        d.line(outer + outer[:2], fill=INK, width=lw, joint='curve')
        d.polygon(pts(.74, .06), fill=HOT)
        d.polygon(pts(.5, .12), fill=GOLD)
    r, by = .29 * u, cy + .13 * u
    box = [cx - r, by - r, cx + r, by + r]
    d.ellipse(box, fill=BALL, outline=INK, width=lw)
    # seams are drawn on their own layer and clipped to the ball, so the curved ones can't poke outside it
    sw, size = max(2, round(u * .03)), img.size
    seams, clip = Image.new('RGBA', size, (0, 0, 0, 0)), Image.new('L', size, 0)
    s = ImageDraw.Draw(seams)
    s.line([(cx, by - r), (cx, by + r)], fill=INK, width=sw)
    s.line([(cx - r, by), (cx + r, by)], fill=INK, width=sw)
    s.ellipse([cx - r * 1.9, by - r * 1.15, cx - r * .5, by + r * 1.15], outline=INK, width=sw)
    s.ellipse([cx + r * .5, by - r * 1.15, cx + r * 1.9, by + r * 1.15], outline=INK, width=sw)
    ImageDraw.Draw(clip).ellipse(box, fill=255)
    img.paste(seams, (0, 0), Image.composite(seams.getchannel('A'), Image.new('L', size, 0), clip))
    ImageDraw.Draw(img).ellipse(box, outline=INK, width=lw)


def curve(*segments):
    """Points along joined cubic curves, each given as (start, control, control, end)."""
    out = []
    for a, b, c, e in segments:
        for i in range(25):
            t, q = i / 24, 1 - i / 24
            out.append(tuple(q**3 * a[k] + 3 * q * q * t * b[k] + 3 * q * t * t * c[k] + t**3 * e[k] for k in (0, 1)))
    return out


def santa_hat(img, cx, cy, u):
    """A Santa hat sitting on the ball that mark() draws with the same numbers. Few, fat shapes: it has to read at 16 px."""
    d, lw = ImageDraw.Draw(img), max(2, round(u * .045))
    at = lambda pts: [(cx + x * u, cy + y * u) for x, y in pts]

    def blob(x, y, r, fill, grow=0):
        d.ellipse([cx + (x - r) * u - grow, cy + (y - r) * u - grow, cx + (x + r) * u + grow, cy + (y + r) * u + grow], fill=fill)
    cone = at(curve(((-.27, -.06), (-.25, -.36), (-.06, -.56), (.14, -.50)), ((.14, -.50), (.32, -.45), (.42, -.30), (.42, -.13)),
                    ((.42, -.13), (.36, -.24), (.29, -.27), (.22, -.27)), ((.22, -.27), (.26, -.20), (.27, -.13), (.27, -.06))))
    d.polygon(cone, fill=HAT)
    d.polygon(at(curve(((.22, -.27), (.16, -.32), (.08, -.33), (.02, -.31)), ((.02, -.31), (.12, -.25), (.17, -.16), (.18, -.06)),
                       ((.18, -.06), (.21, -.06), (.24, -.06), (.27, -.06)), ((.27, -.06), (.27, -.13), (.26, -.20), (.22, -.27)))), fill=HAT_DARK)
    d.line(cone + cone[:2], fill=INK, width=lw, joint='curve')
    puffs = [(-.29, -.02, .085), (-.15, -.055, .09), (0, -.065, .092), (.15, -.055, .09), (.29, -.02, .085)]
    for x, y, r in puffs:
        blob(x, y, r, INK, lw)
    for x, y, r in puffs:
        blob(x, y, r, FUR)
    blob(.42, -.09, .085, INK, lw)
    blob(.42, -.09, .085, FUR)


def party_hat(img, cx, cy, u):
    """A striped party hat on the ball that mark() draws with the same numbers. Few, fat shapes, like the Santa hat."""
    d, lw = ImageDraw.Draw(img), max(2, round(u * .045))
    a, b, tip = (-.21, -.07), (.21, -.07), (.05, -.43)
    mix = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
    at = lambda pts: [(cx + x * u, cy + y * u) for x, y in pts]
    d.polygon(at([a, b, tip]), fill=PARTY)
    for lo, hi in ((.10, .32), (.54, .76)):   # two gold stripes, slanting up to the right
        d.polygon(at([mix(a, tip, lo), mix(b, tip, lo + .08), mix(b, tip, hi + .08), mix(a, tip, hi)]), fill=GOLD)
    edge = at([a, b, tip])
    d.line(edge + edge[:2], fill=INK, width=lw, joint='curve')
    for r, fill in ((.095 + .045, INK), (.095, FOIL)):
        d.ellipse([cx + (tip[0] - r) * u, cy + (tip[1] - r) * u, cx + (tip[0] + r) * u, cy + (tip[1] + r) * u], fill=fill)


def icon(size, scale, rounded=False, season=None):
    s = size * SS
    img = gradient(s, s, *{'christmas': (PINE_TOP, PINE_BOTTOM), 'newyear': (NIGHT_TOP, NIGHT_BOTTOM)}.get(season, (BG_TOP, BG_BOTTOM)))
    u = s * scale
    if season:   # no flames: red on a red hat turns to mush at small sizes. A warm glow keeps the heat
        cx, cy = s / 2 - .05 * u, s / 2 + .08 * u
        glow = Image.new('L', (s, s), 0)
        ImageDraw.Draw(glow).ellipse([s / 2 - .42 * u, s / 2 - .42 * u, s / 2 + .42 * u, s / 2 + .42 * u], fill=150)
        img.paste(Image.new('RGB', (s, s), GOLD), (0, 0), glow.filter(ImageFilter.GaussianBlur(.12 * u)))
        mark(img, cx, cy, u, flames=False)
        (santa_hat if season == 'christmas' else party_hat)(img, cx, cy - .05 * u, u)
    else:
        mark(img, s / 2, s * .52, u)
    img = img.resize((size, size), Image.LANCZOS)
    if rounded:   # browser tabs show the favicon as-is, so give it its own rounded corners
        mask = Image.new('L', (s, s), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=s * .22, fill=255)
        img.putalpha(mask.resize((size, size), Image.LANCZOS))
    return img


def font(px):
    for f in FONTS:
        if Path(f).exists():
            return ImageFont.truetype(f, px)
    raise SystemExit('make_site_images.py: needs the "Arial Rounded Bold" font (macOS) for the share image')


def share_image(w=1200, h=630):
    W, H = w * 2, h * 2
    img = gradient(W, H)
    mark(img, W * .835, H * .47, H * .6)
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    big = font(round(H * .225))
    for text, x, y, fill in (('HEAT', .07, .13, GOLD), ('CHECK!', .10, .37, HOT)):
        d.text((W * x + 10, H * y + 16), text, font=big, fill=INK, stroke_width=22, stroke_fill=INK)   # drop shadow
        d.text((W * x, H * y), text, font=big, fill=fill, stroke_width=20, stroke_fill=INK)
    layer = layer.rotate(4, resample=Image.BICUBIC, center=(W * .3, H * .4))
    img.paste(layer, (0, 0), layer)
    d = ImageDraw.Draw(img)
    d.text((W * .075, H * .77), '25 shots. No aiming. No excuses.', font=font(round(H * .072)), fill=(255, 255, 255),
           stroke_width=6, stroke_fill=INK)
    return img.resize((w, h), Image.LANCZOS)


def icons(out, season=None):
    out.mkdir(exist_ok=True)
    icon(512, .86, season=season).save(out / 'icon-512.png', optimize=True)
    icon(192, .86, season=season).save(out / 'icon-192.png', optimize=True)
    icon(512, .70 if season else .62, season=season).save(out / 'icon-maskable-512.png', optimize=True)   # art inside the centre 80%: any mask shape is safe
    icon(180, .80, season=season).save(out / 'apple-touch-icon.png', optimize=True)
    icon(96, .92, True, season).save(out / 'favicon.png', optimize=True)
    icon(64, .92, True, season).save(out / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])


def main():
    season = sys.argv[1] if sys.argv[1:] else None
    if sys.argv[1:] not in ([], ['christmas'], ['newyear']):
        raise SystemExit('make_site_images.py: the only options are "christmas" and "newyear"')
    out = OUT / season if season else OUT
    icons(out, season)
    if not season:
        share_image().save(OUT / 'share.png', optimize=True)
    for p in sorted(p for p in out.iterdir() if p.is_file()):
        print(f'{p.name:26} {p.stat().st_size / 1024:6.1f} KB')


if __name__ == '__main__':
    main()
