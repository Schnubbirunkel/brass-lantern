// A small General-MIDI player on WebAudio for the music of Magnetic Scrolls games
// (Wonderland and the Collection ship their tunes as standard MIDI files in the .snd file).
// No sound fonts: every instrument family gets a simple synthesized voice.

function parseMidi(bytes) {
  const b = bytes
  const str = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
  const u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
  const u16 = (o) => (b[o] << 8) | b[o + 1]
  if (str(0) !== 'MThd') throw new Error('no MIDI file')
  const ntrks = u16(10)
  const division = u16(12)
  const events = []
  let pos = 8 + u32(4)
  for (let t = 0; t < ntrks && pos + 8 <= b.length; t++) {
    if (str(pos) !== 'MTrk') break
    const end = Math.min(b.length, pos + 8 + u32(pos + 4))
    let p = pos + 8
    let tick = 0
    let running = 0
    const vlq = () => { let v = 0, c; do { c = b[p++]; v = (v << 7) | (c & 0x7f) } while (c & 0x80 && p < end); return v }
    while (p < end) {
      tick += vlq()
      let st = b[p]
      if (st & 0x80) p++
      else st = running
      if (st === 0xff) {
        const type = b[p++]
        const len = vlq()
        if (type === 0x51 && len === 3) events.push({ tick, type: 'tempo', us: (b[p] << 16) | (b[p + 1] << 8) | b[p + 2] })
        if (type === 0x2f) { p += len; break }
        p += len
      } else if (st === 0xf0 || st === 0xf7) {
        p += vlq()
      } else {
        running = st
        const kind = st & 0xf0
        const ch = st & 0x0f
        const d1 = b[p++]
        const d2 = kind === 0xc0 || kind === 0xd0 ? 0 : b[p++]
        if (kind === 0x90 && d2 > 0) events.push({ tick, type: 'on', ch, note: d1, vel: d2 })
        else if (kind === 0x80 || kind === 0x90) events.push({ tick, type: 'off', ch, note: d1 })
        else if (kind === 0xc0) events.push({ tick, type: 'prog', ch, prog: d1 })
        else if (kind === 0xb0) events.push({ tick, type: 'cc', ch, cc: d1, val: d2 })
        else if (kind === 0xe0) events.push({ tick, type: 'bend', ch, val: ((d2 << 7) | d1) - 8192 })
      }
    }
    pos = end
  }
  // offs before ons at the same tick, so repeated notes retrigger
  events.sort((a, b2) => a.tick - b2.tick || (a.type === 'off' ? -1 : 0) - (b2.type === 'off' ? -1 : 0))
  return { division, events }
}

// Converts ticks to seconds. bpm (from the game) replaces the file's tempo, like the
// "set tempo" of the original Windows interpreter.
function timeline(song, bpm) {
  let us = 500000
  let lastTick = 0
  let t = 0
  const fixed = bpm > 0 ? 60000000 / bpm : 0
  for (const e of song.events) {
    t += ((e.tick - lastTick) * (fixed || us)) / 1e6 / song.division
    lastTick = e.tick
    e.time = t
    if (e.type === 'tempo') us = e.us
  }
  return t
}

function family(prog) {
  if (prog < 8) return { wave: 'triangle', a: 0.005, d: 1.4, s: 0.0, r: 0.25, gain: 1, partial: 0.35 } // piano
  if (prog < 16) return { wave: 'sine', a: 0.002, d: 0.6, s: 0.0, r: 0.2, gain: 1.1, partial: 0.5 } // chromatic percussion
  if (prog < 24) return { wave: 'square', a: 0.01, d: 0.1, s: 0.8, r: 0.08, gain: 0.45, lp: 2200 } // organ
  if (prog < 32) return { wave: 'triangle', a: 0.003, d: 0.9, s: 0.1, r: 0.15, gain: 0.9, partial: 0.25 } // guitar
  if (prog < 40) return { wave: 'triangle', a: 0.005, d: 0.4, s: 0.6, r: 0.1, gain: 1.2 } // bass
  if (prog < 56) return { wave: 'sawtooth', a: 0.08, d: 0.3, s: 0.8, r: 0.3, gain: 0.4, lp: 1800 } // strings, ensemble
  if (prog < 64) return { wave: 'sawtooth', a: 0.03, d: 0.2, s: 0.75, r: 0.12, gain: 0.45, lp: 2600 } // brass
  if (prog < 80) return { wave: 'square', a: 0.03, d: 0.2, s: 0.75, r: 0.12, gain: 0.4, lp: 3000 } // reed, pipe
  if (prog < 96) return { wave: 'square', a: 0.01, d: 0.3, s: 0.6, r: 0.15, gain: 0.4, lp: 2600 } // synth lead
  return { wave: 'sawtooth', a: 0.15, d: 0.5, s: 0.6, r: 0.5, gain: 0.35, lp: 1500 } // pads, effects
}

const freq = (n) => 440 * Math.pow(2, (n - 69) / 12)

export class MidiPlayer {
  constructor(ctx, destination) {
    this.ctx = ctx
    this.out = ctx.createDynamicsCompressor()
    this.out.threshold.value = -14
    this.out.ratio.value = 4
    this.vol = ctx.createGain()
    this.vol.gain.value = 0.55
    this.out.connect(this.vol)
    this.vol.connect(destination)
    this.timer = null
    this.voices = new Set()
    this.noise = null
  }

  play(bytes, bpm) {
    this.stop()
    let song
    try { song = parseMidi(bytes) } catch { return false }
    this.duration = timeline(song, bpm)
    this.song = song
    this.idx = 0
    this.start = this.ctx.currentTime + 0.1
    this.chan = Array.from({ length: 16 }, () => ({ prog: 0, vol: 100 / 127, expr: 1, bend: 0 }))
    this.active = new Map()
    this.timer = setInterval(() => this.pump(), 40)
    this.pump()
    return true
  }

  get playing() { return !!this.timer }

  pump() {
    const ctx = this.ctx
    const horizon = ctx.currentTime + 0.25
    const ev = this.song.events
    while (this.idx < ev.length && this.start + ev[this.idx].time < horizon) {
      const e = ev[this.idx++]
      const at = Math.max(ctx.currentTime, this.start + e.time)
      const c = this.chan[e.ch]
      if (e.type === 'prog') c.prog = e.prog
      else if (e.type === 'cc') {
        if (e.cc === 7) c.vol = e.val / 127
        else if (e.cc === 11) c.expr = e.val / 127
        else if (e.cc === 120 || e.cc === 123) this.allOff(e.ch, at)
      } else if (e.type === 'bend') c.bend = e.val / 8192 * 200
      else if (e.type === 'on') {
        const v = e.ch === 9 ? this.drum(e.note, e.vel, at, c) : this.note(e.note, e.vel, at, c)
        if (v) {
          const key = e.ch * 128 + e.note
          if (!this.active.has(key)) this.active.set(key, [])
          this.active.get(key).push(v)
        }
      } else if (e.type === 'off') {
        const list = this.active.get(e.ch * 128 + e.note)
        const v = list && list.shift()
        if (v) v.release(at)
      }
    }
    if (this.idx >= ev.length && ctx.currentTime > this.start + this.duration + 2) this.stop()
  }

  note(n, vel, at, c) {
    const ctx = this.ctx
    const f = family(c.prog)
    const peak = (vel / 127) * c.vol * c.expr * f.gain * 0.22
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + f.a)
    g.gain.setTargetAtTime(peak * f.s, at + f.a, f.d / 3)
    let node = g
    if (f.lp) {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = f.lp
      g.connect(lp)
      node = lp
    }
    node.connect(this.out)
    const oscs = []
    const osc = ctx.createOscillator()
    osc.type = f.wave
    osc.frequency.value = freq(n)
    osc.detune.value = c.bend
    osc.connect(g)
    oscs.push(osc)
    if (f.partial) {
      const o2 = ctx.createOscillator()
      const g2 = ctx.createGain()
      o2.type = 'sine'
      o2.frequency.value = freq(n) * 2
      g2.gain.value = f.partial
      o2.connect(g2)
      g2.connect(g)
      oscs.push(o2)
    }
    for (const o of oscs) o.start(at)
    const voice = {
      release: (t) => {
        const when = Math.max(t, at + f.a)
        g.gain.cancelScheduledValues(when)
        g.gain.setTargetAtTime(0, when, f.r / 3)
        for (const o of oscs) o.stop(when + f.r * 2)
      },
      kill: () => { for (const o of oscs) { try { o.stop() } catch { /* not started */ } } node.disconnect() },
    }
    oscs[0].onended = () => { this.voices.delete(voice); node.disconnect() }
    this.voices.add(voice)
    // notes without an end stop by themselves
    if (f.s === 0) voice.release(at + f.d * 2)
    return voice
  }

  noiseBuffer() {
    if (this.noise) return this.noise
    const len = this.ctx.sampleRate
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    return (this.noise = buf)
  }

  drum(n, vel, at, c) {
    const ctx = this.ctx
    const amp = (vel / 127) * c.vol * c.expr * 0.35
    const g = ctx.createGain()
    g.connect(this.out)
    let src
    let len
    if (n === 35 || n === 36) { // bass drum
      src = ctx.createOscillator()
      src.frequency.setValueAtTime(140, at)
      src.frequency.exponentialRampToValueAtTime(45, at + 0.12)
      len = 0.25
      g.gain.setValueAtTime(amp * 1.6, at)
    } else {
      src = ctx.createBufferSource()
      src.buffer = this.noiseBuffer()
      const f = ctx.createBiquadFilter()
      const hat = n === 42 || n === 44 || n === 46 || n === 49 || n === 51 || n === 57
      f.type = hat ? 'highpass' : 'bandpass'
      f.frequency.value = hat ? 7000 : n === 38 || n === 40 ? 1800 : 900
      src.connect(f)
      f.connect(g)
      len = n === 46 || n === 49 || n === 57 ? 0.5 : hat ? 0.06 : 0.18
      g.gain.setValueAtTime(amp * (hat ? 0.5 : 1), at)
    }
    if (src instanceof OscillatorNode) src.connect(g)
    g.gain.exponentialRampToValueAtTime(0.001, at + len)
    src.start(at)
    src.stop(at + len + 0.05)
    src.onended = () => g.disconnect()
    return null
  }

  allOff(ch, at) {
    for (const [key, list] of this.active) {
      if (Math.floor(key / 128) !== ch) continue
      for (const v of list) v.release(at)
      list.length = 0
    }
  }

  stop() {
    clearInterval(this.timer)
    this.timer = null
    for (const v of this.voices) v.kill()
    this.voices.clear()
    if (this.active) this.active.clear()
  }

  destroy() {
    this.stop()
    this.vol.disconnect()
  }
}

export { parseMidi, timeline }
