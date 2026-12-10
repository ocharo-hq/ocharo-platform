#!/usr/bin/env python3
"""Builds the Ocharo vector masters: ocharo-symbol.svg, ocharo-wordmark.svg and favicon.svg.

The symbol (the italic O pierced by a needle) is constructed, not traced: two rotated ellipses make the ring, the
needle is a taper from its point to a round head with tangent sides, and the eye is an ellipse along the needle. The
parameters below were fitted once against the v4 compact master (product/brand/logo-family/draft-2026-10-01-v4/
source/compact-master.png, IoU 0.94 as a sanity check) and rounded; they are the design now, not a measurement.
The wordmark keeps the approved script lettering: the approved master's ink is outlined at native size (no upscaling),
near-straight runs become lines.
Usage: python3 build-ocharo-svg.py <draft-2026-10-01-v4/source/approved-master.png> <out-dir>
"""
import math
import os
import sys

sys.dont_write_bytecode = True  # keep __pycache__ out of the repository
from PIL import Image  # noqa: E402
from ocharo_outline import contours, trace  # noqa: E402

# --- Symbol, in the 1,254 px compact-master frame --------------------------------------------------------------------
RING_OUTER = (610.3, 614.1, 572.5, 338.9, -38.4)   # centre x, y, semi-axes a, b, rotation (degrees)
RING_INNER = (609.9, 620.1, 479.0, 234.0, -50.4)   # the counter: slimmer and steeper, so the stroke swells at the ends
NEEDLE = (314.0, 1183.1, 870.0, 148.0, 63.2)       # point x, y, head centre x, y, head radius
EYE = (86.9, 87.6, 22.1)                           # eye centre's distance back from the head centre, half length, half width
SOURCE, FRAME = 1254, 1024                          # the mark's box (19..1109, 86..1182) is centred in a 1,024 frame
S = FRAME / SOURCE
DX, DY = 627 - 564, 627 - 634


def num(v):
    s = ('%.1f' % v).rstrip('0').rstrip('.')
    return '0' if s == '-0' else s


def pt(x, y):
    return (x + DX) * S, (y + DY) * S


def ellipse(cx, cy, a, b, rot, reverse=False):
    """A closed ellipse as two SVG arcs, in the 1,024 frame."""
    t = math.radians(rot)
    (x0, y0), (x1, y1) = pt(cx + a * math.cos(t), cy + a * math.sin(t)), pt(cx - a * math.cos(t), cy - a * math.sin(t))
    sweep = 0 if reverse else 1
    arc = f'A{num(a * S)} {num(b * S)} {num(rot)} 1 {sweep} '
    return f'M{num(x0)} {num(y0)}{arc}{num(x1)} {num(y1)}{arc}{num(x0)} {num(y0)}Z'


def needle():
    tx, ty, hx, hy, hw = NEEDLE
    length = math.dist((tx, ty), (hx, hy))
    back = math.atan2(ty - hy, tx - hx)              # from the head towards the point
    spread = math.pi / 2 + math.asin(hw / length)     # tangent points either side of the head
    p1 = pt(hx + hw * math.cos(back + spread), hy + hw * math.sin(back + spread))
    p2 = pt(hx + hw * math.cos(back - spread), hy + hw * math.sin(back - spread))
    tip = pt(tx, ty)
    d = f'M{num(tip[0])} {num(tip[1])}L{num(p1[0])} {num(p1[1])}A{num(hw * S)} {num(hw * S)} 0 1 1 {num(p2[0])} {num(p2[1])}Z'
    return d + ellipse(*eye_ellipse(), reverse=True)


def outline(cx, cy, a, b, rot, m=96):
    """An ellipse as a polygon, counter-clockwise on screen, in the compact-master frame."""
    t = math.radians(rot)
    return [(cx + a * math.cos(u) * math.cos(t) - b * math.sin(u) * math.sin(t),
             cy + a * math.cos(u) * math.sin(t) + b * math.sin(u) * math.cos(t))
            for u in (-2 * math.pi * i / m for i in range(m))]


def clip(subject, clipper):
    """Sutherland-Hodgman: the part of `subject` inside the convex `clipper` (both polygons, same orientation)."""
    def inside(p, a, b):
        return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) <= 0

    def cross(p, q, a, b):
        d = (p[0] - q[0]) * (a[1] - b[1]) - (p[1] - q[1]) * (a[0] - b[0])
        t = ((p[0] - a[0]) * (a[1] - b[1]) - (p[1] - a[1]) * (a[0] - b[0])) / d
        return p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])

    out = subject
    for a, b in zip(clipper, clipper[1:] + clipper[:1]):
        pts, out = out, []
        for p, q in zip(pts, pts[1:] + pts[:1]):
            if inside(q, a, b):
                if not inside(p, a, b):
                    out.append(cross(p, q, a, b))
                out.append(q)
            elif inside(p, a, b):
                out.append(cross(p, q, a, b))
        if not out:
            return []
    return out


def polygon(points):
    return ('M' + 'L'.join(f'{num(x)} {num(y)}' for x, y in (pt(*p) for p in points)) + 'Z') if points else ''


def eye_ellipse():
    tx, ty, hx, hy, _ = NEEDLE
    length = math.dist((tx, ty), (hx, hy))
    ux, uy = (hx - tx) / length, (hy - ty) / length
    ed, el, ew = EYE
    return hx - ux * ed, hy - uy * ed, el, ew, math.degrees(math.atan2(uy, ux))


def ring():
    """The ring, with the eye cut through it too: under even-odd the eye's parts inside the outer ellipse and inside
    the counter each flip the fill once more, so the eye stays open where the needle's head lies over the stroke."""
    eye = outline(*eye_ellipse())
    return (ellipse(*RING_OUTER) + ellipse(*RING_INNER, reverse=True)
            + polygon(clip(eye, outline(*RING_OUTER))) + polygon(clip(eye, outline(*RING_INNER))))


# --- Wordmark --------------------------------------------------------------------------------------------------------
CROP = (280, 315, 1290, 695)   # the wordmark frame in approved-master.png, 1,010 x 380 (the v4 wordmark's viewBox)
PAPER, INK = 250.0, 33.0       # measured luminance of the ivory ground and the ink


def ink_alpha(path):
    """The approved master's ink as alpha (0..255) from luminance against its ivory ground, padded by one pixel."""
    im = Image.open(path).convert('L').crop(CROP)
    w, h = im.size
    px = im.load()
    a = [[0.0] * (w + 2) for _ in range(h + 2)]
    for y in range(h):
        row = a[y + 1]
        for x in range(w):
            row[x + 1] = max(0.0, min(255.0, (PAPER - px[x, y]) / (PAPER - INK) * 255))
    return a, w + 2, h + 2


def area(loop):
    return abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(loop, loop[1:] + loop[:1]))) / 2


def lettering(path, err=0.6):
    parts = []
    for loop in contours(*ink_alpha(path)):
        if area(loop) < 40:                                   # paper grain, not ink
            continue
        segs = []
        for b in trace(loop, err * err):
            p0, p1, p2, p3 = [(c[0] - 1, c[1] - 1) for c in b]  # undo the one-pixel pad
            chord = math.dist(p0, p3) or 1
            off = max(abs((p3[0] - p0[0]) * (p0[1] - c[1]) - (p0[0] - c[0]) * (p3[1] - p0[1])) / chord for c in (p1, p2))
            segs.append(('L', p0, p3) if off < 0.8 else ('C', p0, p1, p2, p3))
        d = f'M{num(segs[0][1][0])} {num(segs[0][1][1])}'
        for s in segs:
            d += ('L' + f'{num(s[-1][0])} {num(s[-1][1])}') if s[0] == 'L' else (
                'C' + ' '.join(f'{num(c[0])} {num(c[1])}' for c in s[2:]))
        parts.append(d + 'Z')
    return ''.join(parts)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('Usage: python3 build-ocharo-svg.py <approved-master.png> <out-dir>')
    master, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    ring_d, pin, letters = ring(), needle(), lettering(master)
    style = '<style>.ink{fill:var(--ocharo-ink,#20211E)}%s</style>'
    dark = '@media (prefers-color-scheme:dark){.ink{fill:var(--ocharo-ink,#FFFFFF)}}'
    sym = f'<path class="ink" fill-rule="evenodd" d="{ring_d}"/><path class="ink" fill-rule="evenodd" d="{pin}"/>'
    files = {
        'ocharo-symbol.svg': f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{style % ""}'
                             f'<g id="symbol">{sym}</g></svg>\n',
        'favicon.svg': f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{style % dark}{sym}</svg>\n',
        'ocharo-wordmark.svg': f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1010 380">{style % ""}'
                               f'<g id="lettering"><path class="ink" fill-rule="evenodd" d="{letters}"/></g></svg>\n',
    }
    for name, body in files.items():
        open(f'{out}/{name}', 'w').write(body)
        print(name, len(body.encode()), 'bytes')
