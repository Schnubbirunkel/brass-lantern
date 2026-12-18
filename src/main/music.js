'use strict'
// Search for background music and ambience.
// - Openverse (openverse.org): openly licensed music and sounds from Jamendo,
//   Freesound, ccMixter, Wikimedia Commons and others. Anonymous use is allowed
//   at a low rate with at most 20 results per page.
// - Wikimedia Commons directly, as a fallback when Openverse can't be reached.
// - radio-browser.info: a free, open directory of internet radio stations that
//   explicitly invites apps to use it (no key; send a descriptive user agent and
//   count a click when a station is played).
// Every track carries title, author, licence and a source link so the player can
// credit it while it plays.

const dns = require('dns').promises

const API = process.env.LANTERN_COMMONS_API || 'https://commons.wikimedia.org/w/api.php'
const OPENVERSE = process.env.LANTERN_OPENVERSE_API || 'https://api.openverse.org/v1/audio/'
const RADIO = process.env.LANTERN_RADIO_API || ''
const RADIO_FALLBACK = ['de1.api.radio-browser.info', 'fi1.api.radio-browser.info', 'de2.api.radio-browser.info']
const CACHE_MS = 6 * 60 * 60 * 1000

const cache = new Map()

function stripHtml(s) {
  return String(s || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function meta(ext, key) {
  return ext && ext[key] ? stripHtml(ext[key].value) : ''
}

// Big uncompressed files (WAV, FLAC) are streamed from the Ogg/MP3 transcode Commons makes for them
function pickSource(info) {
  const mime = (info.mime || '').toLowerCase()
  const big = /wav|flac|x-aiff/.test(mime) && (info.size || 0) > 8e6
  if (big && Array.isArray(info.derivatives)) {
    const d = info.derivatives.find(x => /audio\/(ogg|mpeg)/.test(x.type || '') && x.src)
    if (d) return d.src
  }
  return info.url
}

function normalize(page, minDuration) {
  const info = (page.videoinfo || page.imageinfo || [])[0]
  if (!info || !info.url) return null
  const mime = (info.mime || '').toLowerCase()
  if (!/^audio\/|^application\/ogg|^video\/webm/.test(mime) || /midi/.test(mime)) return null
  const duration = Number(info.duration) || 0
  if (duration && duration < minDuration) return null
  const ext = info.extmetadata || {}
  const title = meta(ext, 'ObjectName') || String(page.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '')
  return {
    title,
    url: pickSource(info),
    page: info.descriptionurl || '',
    author: meta(ext, 'Artist'),
    license: meta(ext, 'LicenseShortName') || meta(ext, 'UsageTerms'),
    licenseUrl: meta(ext, 'LicenseUrl'),
    duration,
  }
}

function headers(appVersion) {
  return { 'User-Agent': `BrassLantern/${appVersion} (https://github.com/Schnubbirunkel/brass-lantern)`, 'Api-User-Agent': `BrassLantern/${appVersion}` }
}

async function getJson(fetch, appVersion, url) {
  const res = await fetch(url, { headers: headers(appVersion) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

const LICENSES = { cc0: 'CC0', pdm: 'Public Domain', by: 'CC BY', 'by-sa': 'CC BY-SA', 'by-nc': 'CC BY-NC', 'by-nd': 'CC BY-ND', 'by-nc-sa': 'CC BY-NC-SA', 'by-nc-nd': 'CC BY-NC-ND', sampling: 'CC Sampling', 'sampling+': 'CC Sampling+', 'nc-sampling+': 'CC NC-Sampling+' }
const SOURCES = { jamendo: 'Jamendo', freesound: 'Freesound', ccmixter: 'ccMixter', wikimedia_audio: 'Wikimedia Commons', europeana: 'Europeana', wikimedia: 'Wikimedia Commons' }

function openverseTrack(r) {
  if (!r || !r.url || r.mature) return null
  const lic = LICENSES[String(r.license || '').toLowerCase()] || String(r.license || '').toUpperCase()
  const src = r.source || r.provider || ''
  return {
    id: `ov:${r.id}`,
    type: 'track',
    title: stripHtml(r.title) || 'Untitled',
    url: r.url,
    page: r.foreign_landing_url || '',
    author: stripHtml(r.creator),
    license: [lic, lic.startsWith('CC ') && r.license_version ? r.license_version : ''].filter(Boolean).join(' '),
    licenseUrl: r.license_url || '',
    source: SOURCES[src] || src,
    duration: r.duration ? Math.round(r.duration / 1000) : 0,
    tags: (r.tags || []).map(t => t.name).filter(Boolean).slice(0, 6),
  }
}

// kind: 'music' | 'sound' | '' (everything)
async function openverse(fetch, appVersion, query, kind, page = 1) {
  const key = `ov|${query}|${kind}|${page}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.time < CACHE_MS) return hit.tracks
  const params = new URLSearchParams({ q: query, page_size: '20', page: String(page), mature: 'false' })
  if (kind === 'music') params.set('category', 'music')
  // Openverse has no usable category for sounds; Freesound is a library of sounds only
  if (kind === 'sound') params.set('source', 'freesound')
  const data = await getJson(fetch, appVersion, `${OPENVERSE}?${params}`)
  const tracks = (data.results || []).map(openverseTrack).filter(t => t && (!t.duration || t.duration >= 15))
  const out = { tracks, more: (data.page_count || 1) > page }
  cache.set(key, { time: Date.now(), tracks: out })
  return out
}

let radioHosts = null
async function radioServers() {
  if (RADIO) return [RADIO]
  if (radioHosts) return radioHosts
  try {
    const srv = await dns.resolveSrv('_api._tcp.radio-browser.info')
    radioHosts = srv.map(r => `https://${r.name}`).sort(() => Math.random() - 0.5)
  } catch {
    radioHosts = []
  }
  if (!radioHosts.length) radioHosts = RADIO_FALLBACK.map(h => `https://${h}`)
  return radioHosts
}

async function radioGet(fetch, appVersion, path) {
  let lastErr
  for (const host of await radioServers()) {
    try { return await getJson(fetch, appVersion, `${host}${path}`) } catch (e) { lastErr = e }
  }
  throw lastErr || new Error('no radio-browser server')
}

function radioStation(r) {
  const url = r.url_resolved || r.url
  if (!url || !/^https?:/.test(url)) return null
  const tags = String(r.tags || '').split(',').map(t => t.trim()).filter(Boolean)
  return {
    id: `radio:${r.stationuuid}`,
    type: 'radio',
    uuid: r.stationuuid,
    title: stripHtml(r.name) || url,
    url,
    page: r.homepage || '',
    author: [r.country, r.codec && r.bitrate ? `${r.codec} ${r.bitrate} kbit/s` : r.codec].filter(Boolean).join(' · '),
    license: '',
    source: 'Internetradio',
    duration: 0,
    tags: tags.slice(0, 6),
    votes: r.votes || 0,
  }
}

async function radio(fetch, appVersion, query) {
  const key = `radio|${query}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.time < 30 * 60 * 1000) return hit.tracks
  const base = { hidebroken: 'true', order: 'votes', reverse: 'true', limit: '40' }
  const [byTag, byName] = await Promise.all([
    radioGet(fetch, appVersion, `/json/stations/search?${new URLSearchParams({ ...base, tag: query })}`).catch(() => []),
    radioGet(fetch, appVersion, `/json/stations/search?${new URLSearchParams({ ...base, name: query })}`).catch(() => []),
  ])
  const seen = new Set()
  const tracks = []
  for (const r of [...byTag, ...byName]) {
    const t = radioStation(r)
    if (!t || seen.has(t.id)) continue
    seen.add(t.id)
    tracks.push(t)
  }
  tracks.sort((a, b) => b.votes - a.votes)
  const out = { tracks: tracks.slice(0, 40), more: false }
  cache.set(key, { time: Date.now(), tracks: out })
  return out
}

// Tell radio-browser that a station was played (asked for by its API docs)
async function radioClick(fetch, appVersion, uuid) {
  if (!/^[0-9a-f-]{36}$/i.test(String(uuid))) return
  try { await radioGet(fetch, appVersion, `/json/url/${uuid}`) } catch { /* not important */ }
}

// One search over all sources. Openverse first; Commons if Openverse fails.
async function find(fetch, appVersion, { query, source, kind, page }) {
  query = String(query || '').trim().slice(0, 120)
  if (!query) return { tracks: [], more: false }
  if (source === 'radio') return radio(fetch, appVersion, query)
  try {
    return await openverse(fetch, appVersion, query, kind, page || 1)
  } catch (e) {
    if ((page || 1) > 1) throw e
    const tracks = await search(fetch, appVersion, query, 15)
    return { tracks: tracks.map(t => ({ ...t, id: `wm:${t.url}`, type: 'track', source: 'Wikimedia Commons' })), more: false, fallback: true }
  }
}

async function search(fetch, appVersion, query, minDuration = 30) {
  const key = `${query}|${minDuration}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.time < CACHE_MS) return hit.tracks
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:audio`,
    gsrlimit: '50',
    prop: 'videoinfo',
    viprop: 'url|size|mime|extmetadata|derivatives',
    viextmetadatafilter: 'ObjectName|Artist|LicenseShortName|LicenseUrl|UsageTerms',
  })
  const data = await getJson(fetch, appVersion, `${API}?${params}`)
  let pages = (data.query && data.query.pages) || []
  if (!Array.isArray(pages)) pages = Object.values(pages)
  pages.sort((a, b) => (a.index || 0) - (b.index || 0))
  const tracks = pages.map(p => normalize(p, minDuration)).filter(Boolean)
  cache.set(key, { time: Date.now(), tracks })
  return tracks
}

module.exports = { find, search, radioClick, normalize, stripHtml, openverseTrack, radioStation }
