#!/usr/bin/env python3
"""Generate original, redistributable 25x23 RGBA sprites (no game artwork copied).

Original mbuts00.pcx: 800x600 RGB/24-bit, backdrop #84ff01, transparent
#ff00ff; flag cells 25x23, visible cloth 23x15 with offset (1,4).
The embedded pack uses alpha=0 instead of chroma keys and is converted into
the port's existing direct-colour RLE glyph records at menu initialisation.
Requires Pillow only to regenerate; the game has no Python/image dependency.
"""
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
COUNTRIES = [
    ('CL', 'chile'), ('PE', 'peru'), ('BO', 'bolivia'), ('UY', 'uruguay'),
    ('PY', 'paraguay'), ('CO', 'colombia'), ('EC', 'ecuador'), ('VE', 'venezuela'),
    ('CR', 'costa rica'), ('PA', 'panama'), ('GT', 'guatemala'),
    ('SV', 'el salvador'), ('HN', 'honduras'), ('NI', 'nicaragua'),
]
RED = (215, 22, 37)
BLUE = (0, 57, 155)
WHITE = (250, 250, 245)
YELLOW = (250, 207, 25)
GREEN = (0, 127, 65)
SCALE = 6


def star(draw, cx, cy, radius, colour, inner=.382):
    points = []
    for i in range(10):
        angle = math.pi * (i / 5 - .5)
        r = radius if i % 2 == 0 else radius * inner
        points.append(((cx + r * math.cos(angle)) * SCALE,
                       (cy + r * math.sin(angle)) * SCALE))
    draw.polygon(points, fill=colour)


def cloth(code):
    im = Image.new('RGB', (23 * SCALE, 15 * SCALE), WHITE)
    d = ImageDraw.Draw(im)

    def box(x0, y0, x1, y1, colour):
        d.rectangle((round(x0*SCALE), round(y0*SCALE),
                     round(x1*SCALE)-1, round(y1*SCALE)-1), fill=colour)

    def stripes(colours, weights=None):
        weights = weights or [1] * len(colours)
        y = 0
        for c, weight in zip(colours, weights):
            stop = y + 15 * weight / sum(weights)
            box(0, y, 23, stop, c)
            y = stop

    def seal(cx=11.5, cy=7.5):
        # A legible tiny coat-of-arms silhouette rather than borrowed artwork.
        d.ellipse(((cx-1.2)*SCALE, (cy-1.5)*SCALE,
                   (cx+1.2)*SCALE, (cy+1.5)*SCALE), fill=YELLOW, outline=GREEN, width=SCALE//2)
        d.polygon([(cx*SCALE,(cy-1)*SCALE),((cx-1)*SCALE,(cy+.7)*SCALE),
                   ((cx+1)*SCALE,(cy+.7)*SCALE)], fill=BLUE)
        box(cx-.35, cy-.3, cx+.35, cy+.8, GREEN)

    if code == 'CL':
        stripes([WHITE, RED])
        box(0, 0, 7.5, 7.5, BLUE)
        star(d, 3.75, 3.75, 2.25, WHITE)
    elif code == 'PE':
        box(0, 0, 23/3, 15, RED)
        box(23*2/3, 0, 23, 15, RED)
    elif code == 'BO':
        stripes([RED, YELLOW, GREEN])
    elif code == 'UY':
        stripes([WHITE, BLUE, WHITE, BLUE, WHITE, BLUE, WHITE, BLUE, WHITE])
        box(0, 0, 9, 8.4, WHITE)
        for i in range(16):
            a = math.tau*i/16
            d.line([(4.3*SCALE,4*SCALE),((4.3+2.7*math.cos(a))*SCALE,
                    (4+2.7*math.sin(a))*SCALE)], fill=YELLOW, width=3)
        d.ellipse((2.8*SCALE,2.5*SCALE,5.8*SCALE,5.5*SCALE),fill=YELLOW)
    elif code == 'PY':
        stripes([RED, WHITE, BLUE]); seal()
    elif code in ('CO', 'EC', 'VE'):
        stripes([YELLOW, BLUE, RED], [2,1,1] if code != 'VE' else [1,1,1])
        if code == 'EC':
            seal(11.5, 8)
        elif code == 'VE':
            for i in range(8):
                a = math.pi*(.15 + .7*i/7)
                star(d, 11.5-5*math.cos(a), 9-3*math.sin(a), .55, WHITE)
    elif code == 'CR':
        stripes([BLUE, WHITE, RED, WHITE, BLUE], [1,1,2,1,1])
    elif code == 'PA':
        box(11.5,0,23,7.5,RED); box(0,7.5,11.5,15,BLUE)
        star(d,5.75,3.75,2.2,BLUE); star(d,17.25,11.25,2.2,RED)
    elif code == 'GT':
        box(0,0,23/3,15,(50,149,209)); box(23*2/3,0,23,15,(50,149,209))
        seal()
    elif code in ('SV','HN','NI'):
        stripes([BLUE, WHITE, BLUE])
        if code == 'HN':
            for x,y in [(9,6),(14,6),(11.5,7.5),(9,9),(14,9)]:
                star(d,x,y,.85,BLUE)
        else:
            seal()
    else:
        raise ValueError(code)
    im = im.resize((23,15), Image.Resampling.LANCZOS)
    # Subtle, deterministic fabric shading, similar in contrast to the original sprites.
    for y in range(15):
        for x in range(23):
            shade = .94 + .06*math.cos((x-2)*math.pi/11) - .025*(y/14)
            im.putpixel((x,y), tuple(round(c*shade) for c in im.getpixel((x,y))))
    out = Image.new('RGBA',(25,23),(0,0,0,0))
    out.paste(im,(1,4))
    return out


def main():
    out = ROOT / 'assets/flags'
    out.mkdir(parents=True, exist_ok=True)
    raw = bytearray()
    atlas = Image.new('RGBA', (25*7,23*2))
    manifest = []
    for index, (code, name) in enumerate(COUNTRIES):
        im = cloth(code)
        im.save(out / f'{code}.png', optimize=True)
        raw.extend(im.tobytes())
        atlas.paste(im, ((index%7)*25,(index//7)*23))
        manifest.append({'id':40+index,'iso':code,'name':name,'width':25,'height':23,
                         'visible':[1,4,23,15]})
    (out/'latin_america.rgba').write_bytes(raw)
    atlas.save(out/'atlas.png', optimize=True)
    (out/'nationalities.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print(f'Generated {len(manifest)} original sprites; {len(raw)} embedded RGBA bytes')


if __name__ == '__main__':
    main()
