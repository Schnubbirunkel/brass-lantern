// Walkthroughs from IFDB downloads (no Electron needed): node test/solutions.test.mjs
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const { Library } = require('../src/main/library.js')

const B = 'https://example.org'
const links = [
  { url: `${B}/game.z5`, title: 'Story file', isGame: true },
  { url: `${B}/walk.txt`, title: 'Walkthrough', isGame: false },
  { url: `${B}/loesung.txt`, title: 'Komplettlösung', isGame: false },
  { url: `${B}/hints.html`, title: 'InvisiClues', desc: 'hint booklet', isGame: false },
  { url: `${B}/map.png`, title: 'Map', isGame: false },
  { url: `${B}/feelies.pdf`, title: 'Feelies', desc: 'contains a full solution', isGame: false },
  { url: 'ftp://example.org/walk.txt', title: 'Walkthrough (ftp)', isGame: false },
]
const files = {
  '/walk.txt': ['text/plain', Buffer.from('Go north.\nTake the l\xe4mp.\n', 'latin1')],
  '/loesung.txt': ['application/octet-stream', Buffer.from('Nach Norden gehen – Lampe nehmen.\n', 'utf8')],
  '/hints.html': ['text/html; charset=iso-8859-1', Buffer.from('<html><head><meta charset="iso-8859-1"></head><body>Gr\xfcn</body></html>', 'latin1')],
  '/feelies.pdf': ['application/pdf', Buffer.from('%PDF-1.4 ...')],
}
let views = 0
const downloads = []
const fetchFn = async (url) => {
  const u = new URL(url)
  if (u.pathname === '/viewgame') {
    views++
    const body = { bibliographic: { title: 'Test' }, ifdb: { tuid: 'tuid1', downloads: { links } } }
    return { ok: true, status: 200, json: async () => body, headers: { get: () => '' } }
  }
  downloads.push(u.pathname)
  const f = files[u.pathname]
  if (!f) return { ok: false, status: 404, headers: { get: () => '' } }
  return { ok: true, status: 200, headers: { get: () => f[0] }, arrayBuffer: async () => f[1].buffer.slice(f[1].byteOffset, f[1].byteOffset + f[1].length) }
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-sol-'))
const mem = {}
const store = { dir, read: (n, d) => mem[n] ?? d, write: (n, v) => { mem[n] = v } }
const lib = new Library(store, fetchFn)

// An entry cached before walkthroughs existed is fetched again once
lib.ifdb.h1 = { status: 'found', data: { tuid: 'tuid1', title: 'Test' } }
let list = await lib.solutionsFor('h1')
assert.deepEqual(list.map(s => s.title), ['Walkthrough', 'Komplettlösung', 'InvisiClues', 'Feelies'])
assert.equal(views, 1)
list = await lib.solutionsFor('h1')
assert.equal(views, 1, 'list is cached')
assert.equal(list[0].cached, false)

let r = await lib.loadSolution('h1', 0)
assert.equal(r.kind, 'text')
assert.equal(r.content, 'Go north.\nTake the lämp.\n')
r = await lib.loadSolution('h1', 1)
assert.equal(r.kind, 'text')
assert.ok(r.content.includes('Norden gehen – Lampe'))
r = await lib.loadSolution('h1', 2)
assert.equal(r.kind, 'html')
assert.ok(r.content.includes('Grün'))
r = await lib.loadSolution('h1', 3)
assert.equal(r.kind, 'file')
assert.ok(r.file.endsWith('.pdf'))
assert.equal((await lib.solutionsFor('h1'))[0].cached, true)

// Downloaded once, then read from disk
await lib.loadSolution('h1', 0)
assert.deepEqual(downloads, ['/walk.txt', '/loesung.txt', '/hints.html', '/feelies.pdf'])

// Unknown games have none
assert.deepEqual(await lib.solutionsFor('nope'), [])

// Resetting the IFDB entry removes the downloaded files
lib.clearManual('h1')
assert.equal(lib.solutionFile('h1', 0), null)
console.log('IFDB walkthroughs: all ok')
