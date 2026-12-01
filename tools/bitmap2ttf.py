"""Convert raw VGA BIOS bitmap fonts (8xN, 256 glyphs) into pixel TTFs."""
import sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

def trace(pen, pixels, px):
    """Draw the union of the filled pixels as closed outlines (no seams between rows).

    pixels: set of (col, row_from_baseline_top) -> each pixel spans x [c, c+1], y [y, y+1]
    in pixel units (y up). Outer contours run clockwise as TrueType expects. Drawing every
    pixel row as its own rectangle left shared edges inside the letters, which hinting and
    non-integer sizes render as thin dark lines ("scanlines") on Linux."""
    edges = {}
    def add(a, b):
        edges.setdefault(a, []).append(b)
    for (x, y) in pixels:
        if (x - 1, y) not in pixels: add((x, y), (x, y + 1))          # left, upwards
        if (x, y + 1) not in pixels: add((x, y + 1), (x + 1, y + 1))  # top, to the right
        if (x + 1, y) not in pixels: add((x + 1, y + 1), (x + 1, y))  # right, downwards
        if (x, y - 1) not in pixels: add((x + 1, y), (x, y))          # bottom, to the left
    def turn(d_in, d_out):
        # prefer the sharpest right turn so diagonal touches stay separate loops
        cross = d_in[0] * d_out[1] - d_in[1] * d_out[0]
        dot = d_in[0] * d_out[0] + d_in[1] * d_out[1]
        return (0 if cross < 0 else 1 if dot > 0 else 2)
    while edges:
        start = min(edges)
        loop = [start]
        cur, prev_dir = start, None
        while True:
            outs = edges[cur]
            if prev_dir is not None and len(outs) > 1:
                outs.sort(key=lambda n: turn(prev_dir, (n[0] - cur[0], n[1] - cur[1])))
            nxt = outs.pop(0)
            if not outs: del edges[cur]
            prev_dir = (nxt[0] - cur[0], nxt[1] - cur[1])
            cur = nxt
            if cur == start: break
            loop.append(cur)
        # drop points in the middle of straight lines
        pts = []
        n = len(loop)
        for i in range(n):
            a, b, c = loop[i - 1], loop[i], loop[(i + 1) % n]
            if (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) != 0:
                pts.append(b)
        pen.moveTo((pts[0][0] * px, pts[0][1] * px))
        for q in pts[1:]:
            pen.lineTo((q[0] * px, q[1] * px))
        pen.closePath()

CP437_LOW = "\u0000☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼"

def build(src, dst, family, height, width_px, ascii_only=False, dup9=False, proportional=False):
    data = bytearray(open(src, 'rb').read())
    extra = {}
    if proportional:
        # Compose German umlauts and sharp s for the Chicago-like font
        def rows(ch):
            return list(data[ord(ch)*height:(ord(ch)+1)*height])
        def ink(rws):
            m = 0
            for b in rws: m |= b
            cols = [c for c in range(8) if (m >> (7 - c)) & 1]
            return (cols[0], cols[-1]) if cols else (0, 0)
        for base, comp, row in [('A', 'Ä', 0), ('O', 'Ö', 0), ('U', 'Ü', 0), ('a', 'ä', 3), ('o', 'ö', 3), ('u', 'ü', 3)]:
            r = rows(base)
            l, rr = ink(r)
            dots = (0x80 >> (l + 1)) | (0x80 >> (rr - 1))
            r[row] = dots
            extra[comp] = r
        sz = ['........', '........', '..####..', '.##..##.', '.##..##.', '.##.##..', '.##..##.', '.##...##', '.##...##', '.##.###.', '.##.....'] + ['........'] * (height - 11)
        extra['ß'] = [int(x.replace('.', '0').replace('#', '1'), 2) for x in sz]
    px = 64  # pixel size in font units; upm is a whole number of pixels so every row lands on the pixel grid
    upm = height * px
    adv = width_px * px
    descent_px = 4 if height >= 14 else 2
    glyphs = {'.notdef': None}
    cmap = {}
    order = ['.notdef', 'space']
    pens = {}
    advances = {}
    def glyph_for(i, rows=None):
        rows = rows if rows is not None else data[i*height:(i+1)*height]
        shift = 0
        if proportional:
            m = 0
            for b in rows: m |= b
            cols = [c for c in range(8) if (m >> (7 - c)) & 1]
            if cols:
                shift = cols[0]
                advances[i] = (cols[-1] - cols[0] + 2)
            else:
                advances[i] = 5
        pixels = set()
        for r, byte in enumerate(rows):
            bits = [(byte >> (7 - c)) & 1 for c in range(8)]
            if dup9:
                bits.append(bits[7] if 0xC0 <= i <= 0xDF else 0)
            for c, b in enumerate(bits):
                if b:
                    pixels.add((c - shift, height - descent_px - r - 1))
        pen = TTGlyphPen(None)
        trace(pen, pixels, px)
        return pen.glyph()
    for i in range(256):
        if i < 32:
            if ascii_only: continue
            ch = CP437_LOW[i] if i else None
        elif i == 127:
            ch = '⌂' if not ascii_only else None
        elif i < 128:
            ch = chr(i)
        else:
            if ascii_only: continue
            ch = bytes([i]).decode('cp437')
        if ch is None: continue
        name = 'space' if ch == ' ' else 'uni%04X' % ord(ch)
        if name in pens: continue
        pens[name] = glyph_for(i)
        if i in advances: advances[name] = advances[i]
        cmap[ord(ch)] = name
        if name not in order: order.append(name)
    for ch, rws in extra.items():
        name = 'uni%04X' % ord(ch)
        pens[name] = glyph_for(1000 + ord(ch), rws)
        advances[name] = advances[1000 + ord(ch)]
        cmap[ord(ch)] = name
        order.append(name)
    if not ascii_only:
        cmap.setdefault(0xA0, 'space')
    fb = FontBuilder(upm, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    empty = TTGlyphPen(None).glyph()
    gl = {'.notdef': empty}
    gl.update(pens)
    fb.setupGlyf(gl)
    fb.setupHorizontalMetrics({n: ((advances.get(n, width_px) * px) if proportional else adv, 0) for n in order})
    asc = (height - descent_px) * px
    fb.setupHorizontalHeader(ascent=asc, descent=-descent_px*px)
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=asc, sTypoDescender=-descent_px*px, usWinAscent=asc, usWinDescent=descent_px*px, sTypoLineGap=0)
    fb.setupPost(isFixedPitch=0 if proportional else 1)
    fb.save(dst)

def rebuild(path):
    """Re-trace an existing pixel TTF (any upm) with seamless outlines on a 64-unit pixel grid."""
    from fontTools.ttLib import TTFont
    from fontTools.pens.recordingPen import RecordingPen
    f = TTFont(path)
    old_upm = f['head'].unitsPerEm
    asc_old, desc_old = f['hhea'].ascent, -f['hhea'].descent
    old_px = round(old_upm / 16) if old_upm == 1024 else old_upm // 16
    asc_px, desc_px = round(asc_old / old_px), round(desc_old / old_px)
    height = asc_px + desc_px
    px = 64
    glyf, gs = f['glyf'], f.getGlyphSet()
    for name in f.getGlyphOrder():
        rec = RecordingPen()
        gs[name].draw(rec)
        pixels = set()
        contour = []
        for op, args in rec.value:
            if op in ('moveTo', 'lineTo'):
                contour.append(args[0])
            elif op in ('closePath', 'endPath') and contour:
                xs = sorted({round(p[0] / old_px) for p in contour}); ys = sorted({round(p[1] / old_px) for p in contour})
                if len(contour) == 4:  # old fonts: one rectangle per run of pixels
                    for x in range(xs[0], xs[-1]):
                        for y in range(ys[0], ys[-1]):
                            pixels.add((x, y))
                else:
                    raise SystemExit(f'{path}: {name} is already traced')
                contour = []
        pen = TTGlyphPen(None)
        trace(pen, pixels, px)
        glyf[name] = pen.glyph()
        adv, lsb = f['hmtx'][name]
        f['hmtx'][name] = (round(adv / old_px) * px, 0)
    f['head'].unitsPerEm = height * px
    f['hhea'].ascent, f['hhea'].descent = asc_px * px, -desc_px * px
    os2 = f['OS/2']
    os2.sTypoAscender, os2.sTypoDescender = asc_px * px, -desc_px * px
    os2.usWinAscent, os2.usWinDescent = asc_px * px, desc_px * px
    f['hhea'].advanceWidthMax = max(a for a, _ in f['hmtx'].metrics.values())
    f.save(path)
    print('rebuilt', path, 'upm', height * px)

if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == '--rebuild':
        for p in sys.argv[2:]: rebuild(p)
        sys.exit(0)
    V = '/tmp/vgafonts/FONTS/'
    build(V + 'PC-IBM/VGA8.F16', 'src/renderer/fonts/LanternVGA.ttf', 'Lantern VGA', 16, 9, dup9=True)
    build(V + 'BIGPILE/MACNTOSH.F16', 'src/renderer/fonts/LanternChicago.ttf', 'Lantern Chicago', 16, 8, ascii_only=True, proportional=True)
    print('ok')
