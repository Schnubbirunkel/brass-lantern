# Rebuilds soundtest.gblorb: inform6 -G soundtest.inf soundtest.ulx
# plus a.aiff (16-bit mono) and o.ogg (Vorbis), e.g. made with ffmpeg's sine source.
import struct, sys
def chunk(t, d):
    c = t.encode() + struct.pack('>I', len(d)) + d
    return c + (b'\0' if len(d) & 1 else b'')
glul, aiff, ogg = (open(f, 'rb').read() for f in ('soundtest.ulx', 'a.aiff', 'o.ogg'))
res = [('Exec', 0, chunk('GLUL', glul)), ('Snd ', 3, aiff + (b'\0' if len(aiff) & 1 else b'')), ('Snd ', 4, chunk('OGGV', ogg))]
off = 12 + 8 + 4 + 12 * len(res)
entries = body = b''
for usage, num, c in res:
    entries += usage.encode() + struct.pack('>II', num, off + len(body))
    body += c
data = b'IFRS' + chunk('RIdx', struct.pack('>I', len(res)) + entries) + body
open('soundtest.gblorb', 'wb').write(b'FORM' + struct.pack('>I', len(data)) + data)
