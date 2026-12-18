'use strict'
// Background music and ambience from Wikimedia Commons.
// Everything on Commons is freely licensed (public domain, CC0, CC BY, CC BY-SA …),
// and the API tells us title, author and licence of every file so the player
// can credit it while it plays.

const API = process.env.LANTERN_COMMONS_API || 'https://commons.wikimedia.org/w/api.php'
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
  const res = await fetch(`${API}?${params}`, {
    headers: { 'User-Agent': `BrassLantern/${appVersion} (https://github.com/Schnubbirunkel/brass-lantern)`, 'Api-User-Agent': `BrassLantern/${appVersion}` },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  let pages = (data.query && data.query.pages) || []
  if (!Array.isArray(pages)) pages = Object.values(pages)
  pages.sort((a, b) => (a.index || 0) - (b.index || 0))
  const tracks = pages.map(p => normalize(p, minDuration)).filter(Boolean)
  cache.set(key, { time: Date.now(), tracks })
  return tracks
}

module.exports = { search, normalize, stripHtml }
