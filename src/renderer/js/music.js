// Background music and ambience player.
// Two independent channels (music and ambience) that play at the same time,
// e.g. a rainy night together with lute music. Tracks are found with a free
// search over openly licensed music and sounds (Openverse: Jamendo, Freesound,
// ccMixter, Wikimedia Commons …) and over internet radio stations
// (radio-browser.info). Title, author and licence are shown while a track plays.

import { t as T } from './i18n.js'

// Quick moods: one click fills the search. q is in English because most
// of the catalogue is tagged in English.
export const MOODS = [
  { name: 'Taverne', q: 'tavern', kind: '' },
  { name: 'Kerker', q: 'dungeon', kind: '' },
  { name: 'Höhle', q: 'cave ambience', kind: 'sound' },
  { name: 'Wald', q: 'forest ambience', kind: 'sound' },
  { name: 'Regen', q: 'rain', kind: 'sound' },
  { name: 'Gewitter', q: 'thunderstorm', kind: 'sound' },
  { name: 'Meer', q: 'ocean waves', kind: 'sound' },
  { name: 'Kaminfeuer', q: 'fireplace', kind: 'sound' },
  { name: 'Stadt', q: 'city ambience', kind: 'sound' },
  { name: 'Raumschiff', q: 'spaceship ambience', kind: 'sound' },
  { name: 'Mittelalter', q: 'medieval', kind: 'music' },
  { name: 'Keltisch', q: 'celtic', kind: 'music' },
  { name: 'Episch', q: 'epic orchestral', kind: 'music' },
  { name: 'Düster', q: 'dark ambient', kind: 'music' },
  { name: 'Horror', q: 'horror', kind: 'music' },
  { name: 'Mysteriös', q: 'mystery', kind: 'music' },
  { name: 'Noir-Jazz', q: 'noir jazz', kind: 'music' },
  { name: 'Synthwave', q: 'synthwave', kind: 'music' },
  { name: 'Chiptune', q: 'chiptune', kind: 'music' },
  { name: 'Lo-Fi', q: 'lofi', kind: 'music' },
  { name: 'Klassik', q: 'classical', kind: 'music' },
]

const VOL = { music: 'bgmMusicVolume', ambience: 'bgmAmbVolume' }

class Channel {
  constructor(kind, host) {
    this.kind = kind
    this.host = host
    this.audio = new Audio()
    this.audio.preload = 'auto'
    this.queue = []
    this.track = null
    this.playing = false
    this.status = ''
    this.failures = 0
    this.fade = null
    this.audio.addEventListener('ended', () => this.next())
    this.audio.addEventListener('error', () => this.onError())
    this.audio.addEventListener('playing', () => { this.failures = 0; this.failed = null; this.setStatus('') })
    this.audio.addEventListener('waiting', () => this.setStatus(T('Lädt …')))
  }

  get volume() { return (this.host.getSettings()[VOL[this.kind]] ?? 50) / 100 }

  setStatus(s) { this.status = s; this.host.changed() }

  // Play a track; the rest of the list follows when it ends (music) or on skip
  start(track, rest = []) {
    this.queue = rest.filter(t => t && t.id !== track.id)
    this.playing = true
    this.failures = 0
    this.failed = null
    this.load(track)
  }

  async load(track) {
    this.track = track
    this.status = ''
    // Ambience and single streams loop until the user skips; music moves on
    this.audio.loop = this.kind === 'ambience' && track.type !== 'radio'
    this.audio.src = track.url
    this.audio.volume = 0
    this.host.changed()
    this.host.remember(this.kind, track)
    if (track.type === 'radio' && track.uuid) this.host.api.radioClick(track.uuid)
    try {
      await this.audio.play()
      this.fadeTo(this.volume, 1500)
    } catch (e) {
      // Only if this track is still the current one (a late rejection must not skip the next)
      if ((e && e.name === 'AbortError') || this.track !== track) return
      this.onError()
    }
  }

  play() {
    if (!this.track) return false
    this.playing = true
    this.failures = 0
    this.failed = null
    this.host.changed()
    if (this.audio.src && !this.audio.error && this.track.type !== 'radio') {
      this.fadeTo(this.volume, 800, true)
    } else {
      // Radio streams are restarted to be live again
      this.load(this.track)
    }
    return true
  }

  next() {
    if (!this.playing) return
    if (!this.queue.length) {
      // A single track starts over; a radio stream just keeps going
      if (this.track && this.track.type !== 'radio') this.load(this.track)
      return
    }
    const t = this.queue.shift()
    if (this.track && this.kind === 'music' && this.track.type !== 'radio') this.queue.push(this.track)
    this.load(t)
  }

  onError() {
    if (!this.playing || !this.audio.getAttribute('src')) return
    // The error event and the rejected play() both report the same failure
    if (this.failed === this.track) return
    this.failed = this.track
    this.failures++
    if (this.failures > 4 || !this.queue.length) {
      this.setStatus(T('Diese Quelle lässt sich nicht abspielen.'))
      this.stop(true)
      return
    }
    this.load(this.queue.shift())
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
    if (!keepStatus) this.status = ''
    this.host.changed()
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
    const last = getSettings().bgmLast || {}
    for (const k of ['music', 'ambience']) if (last[k] && last[k].url) this.channels[k].track = last[k]
  }

  changed() { this.onChange() }

  get anyPlaying() { return this.channels.music.playing || this.channels.ambience.playing }

  remember(kind, track) {
    const last = { ...(this.getSettings().bgmLast || {}), [kind]: track }
    this.updateSettings({ bgmLast: last, bgmPlaying: this.playingState() })
  }

  playingState() { return { music: this.channels.music.playing, ambience: this.channels.ambience.playing } }

  rememberPlaying() { this.updateSettings({ bgmPlaying: this.playingState() }) }

  search(opts) { return this.api.musicFind(opts) }

  start(kind, track, list) {
    this.channels[kind].start(track, list || [])
  }

  toggle(kind) {
    const c = this.channels[kind]
    if (c.playing) c.pause()
    else if (!c.play()) return false
    this.rememberPlaying()
    return true
  }

  skip(kind) { this.channels[kind].next() }

  async setVolume(kind, v) {
    await this.updateSettings({ [VOL[kind]]: v })
    this.channels[kind].applyVolume()
  }

  isFavorite(track) { return (this.getSettings().bgmFavorites || []).some(f => f.id === track.id) }

  async toggleFavorite(track) {
    const favs = (this.getSettings().bgmFavorites || []).slice()
    const i = favs.findIndex(f => f.id === track.id)
    if (i >= 0) favs.splice(i, 1)
    else favs.unshift(track)
    await this.updateSettings({ bgmFavorites: favs })
  }

  async addUrl(name, url) {
    const track = { id: `url:${url}`, type: /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|webm)(\?|$)/i.test(url) ? 'track' : 'radio', title: name || url.replace(/^https?:\/\//, '').slice(0, 60), url, page: '', author: '', license: T('eigene Quelle'), source: T('Eigene URL'), duration: 0, tags: [] }
    if (!this.isFavorite(track)) await this.toggleFavorite(track)
    return track
  }

  resumeIfWanted() {
    const s = this.getSettings()
    if (!s.bgmResume || !s.bgmPlaying) return
    for (const kind of ['music', 'ambience']) if (s.bgmPlaying[kind]) this.channels[kind].play()
  }
}
