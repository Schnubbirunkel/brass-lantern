// Glk sound channels on top of WebAudio.
// Implements the "schannels" part of the GlkOte protocol (RemGlk):
//   {id, ops: [{op:'play', snd, repeats, notify}, {op:'volume', vol, dur, notify},
//              {op:'stop'}, {op:'pause'}, {op:'unpause'}]}
// Sound data comes from the Blorb file: AIFF (decoded here, Chromium can't),
// Ogg Vorbis and MP3 (decoded by the browser).

import { MidiPlayer } from './midi.js'

// ---------- AIFF ----------

function readExtended(b, o) {
  // 80-bit IEEE 754 extended precision (big endian)
  const exp = ((b[o] & 0x7f) << 8) | b[o + 1]
  const sign = b[o] & 0x80 ? -1 : 1
  let mant = 0
  for (let i = 0; i < 8; i++) mant = mant * 256 + b[o + 2 + i]
  if (exp === 0 && mant === 0) return 0
  return sign * mant * Math.pow(2, exp - 16383 - 63)
}

export function decodeAiff(bytes, ctx) {
  const b = bytes
  const str = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
  const u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
  const u16 = (o) => (b[o] << 8) | b[o + 1]
  if (str(0) !== 'FORM' || (str(8) !== 'AIFF' && str(8) !== 'AIFC')) throw new Error('no AIFF')
  let comm = null
  let ssnd = null
  let pos = 12
  const end = Math.min(b.length, 8 + u32(4))
  while (pos + 8 <= end) {
    const type = str(pos)
    const len = u32(pos + 4)
    if (type === 'COMM') {
      comm = {
        channels: u16(pos + 8),
        frames: u32(pos + 10),
        bits: u16(pos + 14),
        rate: readExtended(b, pos + 16),
        compression: str(8) === 'AIFC' && len >= 22 ? str(pos + 26) : 'NONE',
      }
    } else if (type === 'SSND') {
      const offset = u32(pos + 8)
      ssnd = { start: pos + 16 + offset, end: Math.min(b.length, pos + 8 + len) }
    }
    pos += 8 + len + (len & 1)
  }
  if (!comm || !ssnd) throw new Error('broken AIFF')
  const { channels, bits } = comm
  const little = comm.compression === 'sowt'
  if (comm.compression !== 'NONE' && comm.compression !== 'twos' && !little) throw new Error(`AIFF-C ${comm.compression}`)
  const bytesPer = Math.ceil(bits / 8)
  const frames = Math.min(comm.frames, Math.floor((ssnd.end - ssnd.start) / (bytesPer * channels)))
  const rate = Math.max(3000, Math.min(384000, Math.round(comm.rate) || 22050))
  const buf = ctx.createBuffer(channels, Math.max(1, frames), rate)
  const out = []
  for (let c = 0; c < channels; c++) out.push(buf.getChannelData(c))
  const scale = Math.pow(2, bytesPer * 8 - 1)
  let p = ssnd.start
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < channels; c++) {
      let v = 0
      if (little) for (let i = bytesPer - 1; i >= 0; i--) v = v * 256 + b[p + i]
      else for (let i = 0; i < bytesPer; i++) v = v * 256 + b[p + i]
      if (v >= scale) v -= scale * 2
      out[c][f] = v / scale
      p += bytesPer
    }
  }
  return buf
}

// ---------- channels ----------

class Channel {
  constructor(mgr, id) {
    this.mgr = mgr
    this.id = id
    this.gain = mgr.ctx.createGain()
    this.gain.connect(mgr.master)
    this.vol = 1
    this.source = null
    this.token = 0
    this.paused = false
    this.restart = null // starts the current sound at an offset
    this.resumeAt = null // offset to resume from after unpause
    this.volTimer = null
  }

  async play(op) {
    this.stop()
    const token = ++this.token
    const buffer = await this.mgr.buffer(op.snd)
    if (token !== this.token) return
    if (!buffer) {
      // Unknown or undecodable sound: report it as finished right away
      if (op.notify) this.mgr.notify({ type: 'sound', snd: op.snd, notify: op.notify })
      return
    }
    let repeats = op.repeats === undefined ? 1 : op.repeats
    if (repeats === 0) return
    const forever = repeats < 0 || repeats >= 0xffffffff
    this.buffer = buffer
    this.forever = forever
    const start = (offset = 0) => {
      if (token !== this.token) return
      const src = this.mgr.ctx.createBufferSource()
      src.buffer = buffer
      if (forever) src.loop = true
      src.connect(this.gain)
      src.onended = () => {
        if (token !== this.token || this.source !== src) return
        this.source = null
        if (!forever && --repeats > 0) return start()
        if (op.notify) this.mgr.notify({ type: 'sound', snd: op.snd, notify: op.notify })
      }
      this.source = src
      this.startedAt = this.mgr.ctx.currentTime - offset
      src.start(0, offset)
    }
    this.restart = start
    if (this.paused) this.resumeAt = 0
    else start()
  }

  stop() {
    this.token++
    this.restart = null
    this.resumeAt = null
    if (this.source) {
      const s = this.source
      this.source = null
      try { s.onended = null; s.stop() } catch { /* already stopped */ }
    }
  }

  volume(op) {
    clearTimeout(this.volTimer)
    const ctx = this.mgr.ctx
    const target = Math.max(0, Number(op.vol) || 0)
    const g = this.gain.gain
    const now = ctx.currentTime
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    const dur = Math.max(0, Number(op.dur) || 0) / 1000
    if (dur > 0) g.linearRampToValueAtTime(target, now + dur)
    else g.setValueAtTime(target, now)
    this.vol = target
    if (op.notify) {
      this.volTimer = setTimeout(() => this.mgr.notify({ type: 'volume', notify: op.notify }), dur * 1000)
    }
  }

  pause() {
    if (this.paused) return
    this.paused = true
    if (this.source) {
      let pos = this.mgr.ctx.currentTime - this.startedAt
      const d = this.buffer.duration
      pos = this.forever ? pos % d : Math.min(pos, d)
      const s = this.source
      this.source = null
      try { s.onended = null; s.stop() } catch { /* ignore */ }
      this.resumeAt = pos
    }
  }

  unpause() {
    if (!this.paused) return
    this.paused = false
    if (this.restart && this.resumeAt !== null) {
      const at = this.resumeAt
      this.resumeAt = null
      this.restart(at)
    }
  }

  destroy() {
    this.stop()
    clearTimeout(this.volTimer)
    this.gain.disconnect()
  }
}

export class SoundManager {
  constructor(opts) {
    this.opts = opts // {blorb: () => Blorb, send(ev), getVolume: () => 0..100, onError}
    this.ctx = null
    this.channels = new Map()
    this.cache = new Map()
  }

  ensure() {
    if (this.ctx) return
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.master.connect(this.ctx.destination)
    this.setVolume(this.opts.getVolume())
  }

  setVolume(percent) {
    if (!this.ctx) return
    const v = Math.max(0, Math.min(100, Number(percent ?? 80))) / 100
    // perceptual curve – the slider feels linear this way
    this.master.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.05)
  }

  buffer(num) {
    if (this.cache.has(num)) return this.cache.get(num)
    const p = (async () => {
      const blorb = this.opts.blorb()
      const snd = blorb && blorb.sound(num)
      if (!snd) return null
      try {
        if (snd.type === 'FORM') return decodeAiff(snd.bytes, this.ctx)
        return await this.ctx.decodeAudioData(snd.bytes.slice().buffer)
      } catch (e) {
        this.opts.onError && this.opts.onError(`Sound ${num}: ${e.message}`)
        return null
      }
    })()
    this.cache.set(num, p)
    return p
  }

  update(schannels) {
    this.ensure()
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    const seen = new Set()
    for (const sc of schannels) {
      seen.add(sc.id)
      let ch = this.channels.get(sc.id)
      if (!ch) { ch = new Channel(this, sc.id); this.channels.set(sc.id, ch) }
      for (const op of sc.ops || []) {
        if (op.op === 'play') ch.play(op)
        else if (op.op === 'stop') ch.stop()
        else if (op.op === 'volume') ch.volume(op)
        else if (op.op === 'pause') ch.pause()
        else if (op.op === 'unpause') ch.unpause()
      }
    }
    // schannels is the complete list of open channels: drop closed ones
    for (const [id, ch] of this.channels) {
      if (!seen.has(id)) { ch.destroy(); this.channels.delete(id) }
    }
  }

  // MIDI music of Magnetic Scrolls games: {midi: base64, tempo} or null to stop
  music(m) {
    if (!m) { if (this.midi) this.midi.stop(); return }
    this.ensure()
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    if (!this.midi) this.midi = new MidiPlayer(this.ctx, this.master)
    const bin = atob(m.midi)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    this.midi.play(bytes, m.tempo)
  }

  notify(ev) {
    this.opts.send(ev)
  }

  // Active sources (for tests / status)
  get playing() {
    let n = 0
    for (const ch of this.channels.values()) if (ch.source) n++
    return n
  }

  destroy() {
    if (this.midi) this.midi.destroy()
    this.midi = null
    for (const ch of this.channels.values()) ch.destroy()
    this.channels.clear()
    this.cache.clear()
    if (this.ctx) this.ctx.close().catch(() => {})
    this.ctx = null
  }
}
