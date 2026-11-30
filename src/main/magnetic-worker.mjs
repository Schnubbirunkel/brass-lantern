// Runs the Magnetic Scrolls interpreter (engines/magnetic/magnetic.wasm, WASI) in a worker thread.
// The interpreter asks for input synchronously, so this thread blocks on a SharedArrayBuffer
// until magnetic-host.mjs (the utility process' main thread) answers.
//
// Messages to the host:
//   {t:'out', text}  {t:'status', left, right}  {t:'pic', png, w, h} | {t:'pic', hide:true}
//   {t:'getline'}  {t:'save', data}  {t:'load', size}  {t:'fatal', text}  {t:'exit', code}
// Answers from the host (written into the shared buffer): state=1, length, result, data bytes.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { WASI } from 'node:wasi'
import { parentPort, workerData } from 'node:worker_threads'

const { wasmFile, game, gfx, hnt, snd, shared } = workerData
const ctrl = new Int32Array(shared, 0, 4) // [state, length, result, unused]
const data = new Uint8Array(shared, 16)

let memory = null
let exports = null
const u8 = () => new Uint8Array(memory.buffer)

// ---------- output ----------

let out = ''
function flush() {
  if (out) { parentPort.postMessage({ t: 'out', text: out }); out = '' }
}

let status = { left: '', right: '', inRight: false }

function cstr(ptr) {
  const m = u8()
  let end = ptr
  while (m[end]) end++
  return Buffer.from(m.subarray(ptr, end)).toString('latin1')
}

// ---------- pictures ----------

let pic = null // {w, h, palette: [[r,g,b]...], animated}
let lastAnim = 0

const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()
function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
function pngChunk(type, body) {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length)
  const tb = Buffer.concat([Buffer.from(type, 'latin1'), body])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb))
  return Buffer.concat([len, tb, crc])
}
// Indexed (palette) PNG – small and exact
function encodePng(indices, w, h, palette) {
  const raw = Buffer.alloc((w + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w + 1)] = 0
    raw.set(indices.subarray(y * w, y * w + w), y * (w + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  const plte = Buffer.alloc(16 * 3)
  palette.forEach(([r, g, b], i) => { plte[i * 3] = r; plte[i * 3 + 1] = g; plte[i * 3 + 2] = b })
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('PLTE', plte),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })), pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function sendPicture(ptr) {
  const idx = u8().slice(ptr, ptr + pic.w * pic.h)
  parentPort.postMessage({ t: 'pic', png: encodePng(idx, pic.w, pic.h, pic.palette), w: pic.w, h: pic.h })
}

function animate() {
  if (!pic || !pic.animated) return
  const more = exports.anim_step()
  sendPicture(exports.anim_buffer())
  if (!more) pic.animated = false
}

// ---------- blocking requests ----------

function request(msg, animateWhileWaiting = false) {
  flush()
  Atomics.store(ctrl, 0, 0)
  parentPort.postMessage(msg)
  for (;;) {
    const animating = animateWhileWaiting && pic && pic.animated
    const r = Atomics.wait(ctrl, 0, 0, animating ? 110 : undefined)
    if (r === 'timed-out') { animate(); continue }
    break
  }
  return { length: Atomics.load(ctrl, 1), result: Atomics.load(ctrl, 2) }
}

const host = {
  putchar(c) {
    if (c === 8) { out = out.slice(0, -1); return }
    out += String.fromCharCode(c)
    if (out.length > 4096) flush()
  },
  statuschar(c) {
    if (c === 10) {
      parentPort.postMessage({ t: 'status', left: status.left.trimEnd(), right: status.right.trim() })
      status = { left: '', right: '', inRight: false }
    } else if (c === 9) status.inRight = true
    else if (status.inRight) status.right += String.fromCharCode(c)
    else status.left += String.fromCharCode(c)
  },
  flush,
  getline(buf, max) {
    const { length, result } = request({ t: 'getline' }, true)
    if (result < 0) return -1
    const n = Math.min(length, max)
    u8().set(data.subarray(0, n), buf)
    return n
  },
  showpic(num, mode, bitmap, w, h, pal, animated) {
    if (!mode || !bitmap || !w || !h) {
      pic = null
      parentPort.postMessage({ t: 'pic', hide: true })
      return
    }
    const p = new DataView(memory.buffer, pal, 32)
    const palette = []
    for (let i = 0; i < 16; i++) {
      const v = p.getUint16(i * 2, true)
      // 00000RRR0GGG0BBB, 3 bits per component
      palette.push([((v >> 8) & 7) * 255 / 7, ((v >> 4) & 7) * 255 / 7, (v & 7) * 255 / 7].map(Math.round))
    }
    pic = { w, h, palette, animated: !!animated }
    sendPicture(bitmap)
    if (pic.animated) animate()
  },
  save(ptr, size) {
    const { result } = request({ t: 'save', data: u8().slice(ptr, ptr + size) })
    return result
  },
  load(ptr, size) {
    const { length, result } = request({ t: 'load', size })
    if (result !== 0 || length !== size) return 1
    u8().set(data.subarray(0, size), ptr)
    return 0
  },
  music(ptr, length, tempo) {
    parentPort.postMessage({ t: 'music', midi: ptr && length ? u8().slice(ptr, ptr + length) : null, tempo })
  },
  hints(ptr, length) {
    parentPort.postMessage({ t: 'hints', text: Buffer.from(u8().subarray(ptr, ptr + length)).toString('latin1') })
  },
  info(gfxLoaded, version) {
    parentPort.postMessage({ t: 'info', gfxLoaded: !!gfxLoaded, version })
  },
  picfail(num) {
    parentPort.postMessage({ t: 'picfail', num })
  },
  fatal(txt) {
    flush()
    parentPort.postMessage({ t: 'fatal', text: cstr(txt) })
  },
}

// Game files are reached through a WASI preopen of their folder, so Windows paths never
// reach the interpreter (it only knows Unix-style paths).
const dir = path.dirname(game)
const vm = (f) => (f ? `/game/${path.basename(f)}` : '')
const wasi = new WASI({
  version: 'preview1',
  // companions are looked up in the game's own folder (magnetic-host.mjs)
  args: ['magnetic', vm(game), vm(gfx), vm(hnt), vm(snd)],
  preopens: { '/game': dir },
  returnOnExit: true,
})
const module = await WebAssembly.compile(fs.readFileSync(wasmFile))
const instance = await WebAssembly.instantiate(module, { host, ...wasi.getImportObject() })
exports = instance.exports
memory = exports.memory
let code = 0
try {
  code = wasi.start(instance)
} catch (err) {
  flush()
  parentPort.postMessage({ t: 'fatal', text: String(err && err.message || err) })
  code = 1
}
flush()
parentPort.postMessage({ t: 'exit', code })
