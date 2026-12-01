// IFDB matching for Magnetic Scrolls games (no Electron needed): node test/magnetic-ifdb.test.mjs
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const { Library } = require('../src/main/library.js')

const games = {
  pawn: { title: 'The Pawn', author: 'Rob Steggles', year: '1985' },
  wonder2015: { title: 'Wonderland', author: 'Someone Else', year: '2015' },
  wonder: { title: 'Wonderland', author: 'David Bishop', year: '1990' },
  myth: { title: 'Myth', author: 'Paul Findley', year: '1989' },
  myth2003: { title: 'Myth', author: 'Another Author', year: '2003' },
}
const calls = []
const fetchFn = async (url) => {
  calls.push(url)
  const u = new URL(url)
  let body = { error: 'notFound' }
  if (u.pathname === '/search') {
    const q = u.searchParams.get('searchfor').replace(/\+/g, ' ').toLowerCase()
    body = { games: Object.entries(games).filter(([, g]) => g.title.toLowerCase().includes(q.replace(/^the /, ''))).map(([k, g]) => ({ tuid: k, title: g.title, author: g.author, published: { printable: g.year } })) }
  } else if (u.pathname === '/viewgame' && u.searchParams.get('id')) {
    const g = games[u.searchParams.get('id')]
    if (g) body = { bibliographic: { title: g.title, author: g.author, firstpublished: g.year }, ifdb: { tuid: u.searchParams.get('id') } }
  }
  return { ok: true, status: 200, json: async () => body, headers: { get: () => '' } }
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-mag-'))
const mem = {}
const store = { dir, read: (n, d) => mem[n] ?? d, write: (n, v) => { mem[n] = v } }
const lib = new Library(store, fetchFn)
const entry = (hash, title, engine = 'magnetic', author = 'Magnetic Scrolls') => ({ hash, title, author, engine, ifids: ['MD5DUMMY'] })

for (const [hash, title, tuid] of [['h1', 'The Pawn', 'pawn'], ['h2', 'Wonderland', 'wonder'], ['h3', 'Myth', 'myth']]) {
  await lib.syncOne(entry(hash, title))
  assert.equal(lib.ifdb[hash].status, 'found', title)
  assert.equal(lib.ifdb[hash].data.tuid, tuid, title)
  console.log('ok', title, '->', tuid)
}
// Not a Magnetic game: the author check stays (Wonderland by "Lewis Carroll" is not matched)
await lib.syncOne(entry('h4', 'Wonderland', 'glulxe', 'Lewis Carroll'))
assert.equal(lib.ifdb.h4.status, 'notfound')
assert.equal(lib.ifdb.h4.matcher, 2)
// Old "not found" entries are looked up again once
lib.ifdb.h5 = { status: 'notfound', fetched: Date.now() }
assert.equal(lib.needsSync({ hash: 'h5' }), true)
lib.ifdb.h5.matcher = 2
assert.equal(lib.needsSync({ hash: 'h5' }), false)
console.log('Magnetic IFDB matching: all ok')
