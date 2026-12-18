// Live check of the real music sources (Openverse, Wikimedia Commons, radio-browser).
// Informational only: CI runs it without failing the build, so a source being down
// doesn't block a release, but the log shows whether the integrations still work.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const music = require('../src/main/music.js')
const v = '0-live-test'
const show = (label, r) => console.log(`[music-live] ${label}: ${r.tracks.length} results${r.fallback ? ' (Commons fallback)' : ''}`, r.tracks.slice(0, 3).map(t => `${t.title} | ${t.author} | ${t.license} | ${t.source} | ${t.duration}s | ${t.url.slice(0, 70)}`))
for (const [label, opts] of [['openverse dungeon', { query: 'dungeon', source: 'free' }], ['openverse rain sounds', { query: 'rain', source: 'free', kind: 'sound' }], ['openverse celtic music', { query: 'celtic', source: 'free', kind: 'music' }], ['radio ambient', { query: 'ambient', source: 'radio' }]]) {
  try { show(label, await music.find(fetch, v, opts)) } catch (e) { console.log(`[music-live] ${label}: FAILED ${e.message}`) }
}
try { const t = await music.search(fetch, v, 'incategory:"Sounds of rain"', 30); console.log(`[music-live] commons rain: ${t.length} results`, t.slice(0, 2).map(x => `${x.title} | ${x.license} | ${x.duration}s`)) } catch (e) { console.log(`[music-live] commons: FAILED ${e.message}`) }
