# Builds magtest.mag: a tiny hand-assembled 68000 program in the Magnetic Scrolls
# file format, used to test the Magnetic interpreter (text, status bar, line input,
# save/restore, undo, quit). Not a real game.
import struct

code = bytearray()
fix = []      # (offset of displacement word, label)
labels = {}

def w(*words):
    for x in words: code.extend(struct.pack('>H', x & 0xffff))
def label(n): labels[n] = len(code)
def ch(c): w(0x7200 | ord(c), 0xA0F3)          # moveq #c,d1 ; char_out
def text(s):
    for c in s: ch(c)
def status(s):
    w(0x7601)                                  # moveq #1,d3  -> status bar
    for c in s: ch(c)
    w(0x7600)                                  # moveq #0,d3  -> text window
def branch(op, lbl):                            # bxx.w label
    w(op); fix.append((len(code), lbl)); w(0)
def ifchar(c, lbl):
    w(0x0C02, ord(c))                          # cmpi.b #c,d2
    branch(0x6700, lbl)                        # beq.w

w(0x7000, 0x7202, 0xA0F0)                      # moveq #0,d0 ; moveq #2,d1 ; show picture 0
status('WEST ROOM\tSCORE: 0\n')
text('West Room\nA small test room. Exits lead north.\n')
label('loop')
text('\n>')
# Version 1-3 games read single keys (line A trap below $A0E4 → d1); d2 keeps the first one
w(0x7400)                                      # moveq #0,d2
label('key')
w(0xA0DC)                                      # d1 = getkey()
w(0x0C01, 0x000A); branch(0x6700, 'got')       # cmpi.b #10,d1 ; beq got
w(0x4A02); branch(0x6600, 'key')               # tst.b d2 ; bne key
w(0x1401); branch(0x6000, 'key')               # move.b d1,d2 ; bra key
label('got')
ifchar('p', 'nopic'); ifchar('n', 'north'); ifchar('s', 'save'); ifchar('r', 'restore'); ifchar('q', 'quit'); ifchar('w', 'west')
text('Nothing happens.\n')
branch(0x6000, 'loop')
label('nopic')
w(0x7000, 0x7200, 0xA0F0)                      # picture off
text('Picture off.\n')
branch(0x6000, 'loop')
label('north')
status('NORTH ROOM\tSCORE: 5\n')
text('North Room\nA cold room. You can go west.\n')
branch(0x6000, 'loop')
label('west')
status('WEST ROOM\tSCORE: 5\n')
text('West Room\nA small test room. Exits lead north.\n')
branch(0x6000, 'loop')
label('save')
w(0x43F8, 0x0000, 0x7240, 0xA0F4)              # lea 0,a1 ; moveq #64,d1 ; save 64 bytes
text('Saved.\n')
branch(0x6000, 'loop')
label('restore')
w(0x43F8, 0x0000, 0x7240, 0xA0F5)              # restore 64 bytes
text('Restored.\n')
branch(0x6000, 'loop')
label('quit')
text('Bye.\n')
w(0xA0ED)                                      # stop

for off, lbl in fix:
    struct.pack_into('>h', code, off, labels[lbl] - off)

strings = b'\0\0'
undo_size = 64
header = bytearray(42)
header[0:4] = b'MaSc'
struct.pack_into('>I', header, 8, 42)
header[13] = 2                                  # version
struct.pack_into('>IIIIII', header, 14, len(code), len(strings), len(strings), 0, 0, undo_size)
struct.pack_into('>I', header, 38, 0)
open('magtest.mag', 'wb').write(bytes(header) + bytes(code) + strings + strings)
print(len(code), 'bytes of code')

# magtest.gfx: one 96x48 picture with diagonal colour bars, Huffman-coded like the originals
W, H = 96, 48
pix = [[1 + ((x + y) // 12) % 15 for x in range(W)] for y in range(H)]
enc = []
for y in range(H):
    for x in range(W):
        enc.append(pix[y][x] ^ (pix[y - 1][x] if y else 0))   # rows are XOR-coded
# complete binary tree, 15 nodes, root = node 14 (= tablesize); leaves 0x80+value
def node(n): return 14 - n
table = bytearray(30)
for n in range(15):
    kids = []
    for c in (2 * n + 1, 2 * n + 2):                         # bit 1, bit 0
        kids.append(node(c) if c < 15 else 0x80 + (c - 15))
    table[2 * node(n)] = kids[0]; table[2 * node(n) + 1] = kids[1]
def code_for(v):                                             # path from root to leaf v
    target = 15 + v; path = []
    while target > 0:
        parent = (target - 1) // 2
        path.append(1 if target == 2 * parent + 1 else 0); target = parent
    return path[::-1]
bits = []
for v in enc: bits += code_for(v)
bits += [0] * (-len(bits) % 8)
data = bytes(int(''.join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8))
pic = bytearray(0x42)
struct.pack_into('>HHH', pic, 2, 0, W, H)
palette = [0x000, 0x700, 0x070, 0x007, 0x770, 0x077, 0x707, 0x777, 0x400, 0x040, 0x004, 0x440, 0x044, 0x404, 0x444, 0x742]
for i, c in enumerate(palette): struct.pack_into('>H', pic, 0x1c + 2 * i, (c & 0xf00) | (c & 0x0f0) | (c & 0x00f))
struct.pack_into('>HI', pic, 0x3c, 14, len(data))
pic += table + data
offsets = struct.pack('>II', 16, 16 + len(pic))
gfx = b'MaPi' + struct.pack('>I', 8 + len(offsets) + len(pic)) + offsets + pic
open('magtest.gfx', 'wb').write(gfx)
print('gfx', len(gfx))
