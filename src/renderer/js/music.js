// Background music and ambience player.
// Two independent channels (music and ambience) that can play at the same time,
// e.g. rain together with lute music. Tracks come from Wikimedia Commons, where
// every file is freely licensed; title, author and licence are shown while a
// track plays. Users can add their own stream or file URLs as well.

import { t as T } from './i18n.js'

// q = Commons search; min = shortest track in seconds worth playing
export const PRESETS = {
  music: [
    { id: 'medieval', name: 'Mittelalterliche Musik', q: 'medieval music', min: 45 },
    { id: 'lute', name: 'Laute & Renaissance', q: 'lute', min: 45 },
    { id: 'harp', name: 'Harfe', q: 'harp music', min: 45 },
    { id: 'guitar', name: 'Klassische Gitarre', q: 'classical guitar', min: 45 },
    { id: 'piano', name: 'Klavier (Musopen)', q: 'Musopen piano', min: 60 },
    { id: 'classical', name: 'Klassik (Musopen)', q: 'Musopen', min: 60 },
    { id: 'organ', name: 'Orgel', q: 'organ prelude', min: 60 },
    { id: 'folk', name: 'Volksmusik', q: 'folk music', min: 45 },
  ],
  ambience: [
    { id: 'rain', name: 'Regen', q: 'incategory:"Sounds of rain"', min: 30 },
    { id: 'thunder', name: 'Gewitter', q: 'incategory:"Audio files of thunder"', min: 20 },
    { id: 'wind', name: 'Wind', q: 'incategory:"Recordings of wind"', min: 20 },
    { id: 'fire', name: 'Kaminfeuer', q: 'crackling fire', min: 20 },
    { id: 'sea', name: 'Meeresrauschen', q: 'ocean waves', min: 30 },
    { id: 'stream', name: 'Bach & Wasser', q: 'stream water flowing', min: 30 },
    { id: 'forest', name: 'Wald & Vögel', q: 'forest birds ambience', min: 30 },
    { id: 'night', name: 'Nacht & Grillen', q: 'crickets night', min: 30 },
    { id: 'crowd', name: 'Markt & Menschenmenge', q: 'crowd ambience', min: 30 },
  ],
}

const KEYS = {
  music: { preset: 'bgmMusicPreset', volume: 'bgmMusicVolume' },
  ambience: { preset: 'bgmAmbPreset', volume: 'bgmAmbVolume' },
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

class Channel {
  constructor(kind, host) {
    this.kind = kind
    this.host = host
    this.audio = new Audio()
    this.audio.preload = 'auto'
    this.audio.crossOrigin = null
    this.queue = []
    this.track = null
    this.playing = false
    this.status = ''
    this.failures = 0
    this.fade = null
    this.audio.addEventListener('ended', () => this.next())
    this.audio.addEventListener('error', () => this.onError())
    this.audio.addEventListener('playing', () => { this.failures = 0; this.setStatus('') })
    this.audio.addEventListener('waiting', () => this.setStatus(T('Lädt …')))
  }

  get settings() { return this.host.getSettings() }
  get presetId() { return this.settings[KEYS[this.kind].preset] }
  get volume() { return (this.settings[KEYS[this.kind].volume] ?? 50) / 100 }

  preset() {
    const id = this.presetId
    const custom = (this.settings.bgmCustom || []).find(c => `custom:${c.url}` === id && c.kind === this.kind)
    if (custom) return { id, name: custom.name, url: custom.url }
    return PRESETS[this.kind].find(p => p.id === id) || PRESETS[this.kind][0]
  }

  setStatus(s) { this.status = s; this.host.changed() }

  async load() {
    const p = this.preset()
    if (p.url) return [{ title: p.name, url: p.url, author: '', license: T('eigene Quelle'), page: '' }]
    this.setStatus(T('Suche auf Wikimedia Commons …'))
    const tracks = await this.host.api.musicSearch(p.q, p.min)
    return shuffle(tracks.slice())
  }

  async play() {
    this.playing = true
    this.host.changed()
    if (this.track && this.audio.src && !this.audio.error) {
      this.fadeTo(this.volume, 800, true)
      return
    }
    await this.next()
  }

  async next() {
    if (!this.playing) return
    if (!this.queue.length) {
      try {
        this.queue = await this.load()
      } catch (e) {
        this.queue = []
        this.setStatus(T('Keine Verbindung zu Wikimedia Commons.'))
        this.stop(true)
        return
      }
      if (!this.playing) return
      if (!this.queue.length) {
        this.setStatus(T('Nichts gefunden.'))
        this.stop(true)
        return
      }
    }
    this.track = this.queue.shift()
    // A single custom stream stays in the queue
    if (this.track.license === T('eigene Quelle')) this.queue.push(this.track)
    // Ambience recordings loop until the user skips; music moves on
    this.audio.loop = this.kind === 'ambience'
    this.audio.src = this.track.url
    this.audio.volume = 0
    this.host.changed()
    try {
      await this.audio.play()
      this.fadeTo(this.volume, 1500)
    } catch (e) {
      if (e && e.name === 'AbortError') return
      this.onError()
    }
  }

  onError() {
    if (!this.playing || !this.audio.src) return
    this.failures++
    if (this.failures > 4) {
      this.setStatus(T('Diese Quelle lässt sich nicht abspielen.'))
      this.stop(true)
      return
    }
    this.next()
  }

  fadeTo(target, ms, resume) {
    clearInterval(this.fade)
    const a = this.audio
    if (resume && a.paused) a.play().catch(() => this.onError())
    const start = a.volume
    const t0 = performance.now()
    this.fade = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms)
      a.volume = Math.max(0, Math.min(1, start + (target - start) * k))
      if (k >= 1) {
        clearInterval(this.fade)
        if (target === 0) a.pause()
      }
    }, 40)
  }

  pause() {
    this.playing = false
    this.fadeTo(0, 500)
    this.host.changed()
  }

  stop(keepStatus) {
    this.playing = false
    clearInterval(this.fade)
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    this.track = null
    if (!keepStatus) this.status = ''
    this.host.changed()
  }

  // Preset changed: start over with a fresh queue
  reset() {
    const was = this.playing
    this.stop()
    this.queue = []
    if (was) this.play()
  }

  applyVolume() {
    clearInterval(this.fade)
    if (this.playing) this.audio.volume = this.volume
  }
}

export class MusicPlayer {
  constructor({ api, getSettings, updateSettings, onChange }) {
    this.api = api
    this.getSettings = getSettings
    this.updateSettings = updateSettings
    this.onChange = onChange || (() => {})
    this.channels = { music: new Channel('music', this), ambience: new Channel('ambience', this) }
  }

  changed() { this.onChange() }

  get anyPlaying() { return this.channels.music.playing || this.channels.ambience.playing }

  rememberPlaying() {
    this.updateSettings({ bgmPlaying: { music: this.channels.music.playing, ambience: this.channels.ambience.playing } })
  }

  toggle(kind) {
    const c = this.channels[kind]
    if (c.playing) c.pause()
    else c.play()
    this.rememberPlaying()
  }

  skip(kind) {
    const c = this.channels[kind]
    if (!c.playing) { c.play(); this.rememberPlaying(); return }
    c.next()
  }

  async setPreset(kind, id) {
    await this.updateSettings({ [KEYS[kind].preset]: id })
    this.channels[kind].reset()
  }

  async setVolume(kind, v) {
    await this.updateSettings({ [KEYS[kind].volume]: v })
    this.channels[kind].applyVolume()
  }

  async addCustom(kind, name, url) {
    const list = (this.getSettings().bgmCustom || []).filter(c => !(c.url === url && c.kind === kind))
    list.push({ kind, name: name || url.replace(/^https?:\/\//, '').slice(0, 40), url })
    await this.updateSettings({ bgmCustom: list })
    await this.setPreset(kind, `custom:${url}`)
  }

  async removeCustom(kind, url) {
    const list = (this.getSettings().bgmCustom || []).filter(c => !(c.url === url && c.kind === kind))
    await this.updateSettings({ bgmCustom: list })
    if (this.channels[kind].presetId === `custom:${url}`) await this.setPreset(kind, PRESETS[kind][0].id)
  }

  resumeIfWanted() {
    const s = this.getSettings()
    if (!s.bgmResume || !s.bgmPlaying) return
    for (const kind of ['music', 'ambience']) if (s.bgmPlaying[kind]) this.channels[kind].play()
  }
}
