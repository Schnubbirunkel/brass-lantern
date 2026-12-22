// IFDB sync: refreshing must not lose data or manual assignments.
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { Library } = require('../src/main/library.js')
const { Store } = require('../src/main/store.js')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-sync-'))
let online = true
const game = (tuid, title) => ({ ifdb: { tuid }, bibliographic: { title, author: 'A' } })
const lib = new Library(new Store(dir), async (url) => {
  if (!online) throw new Error('offline')
  const body = /id=manual1/.test(url) && !/ifid=/.test(url) ? game('manual1', 'Chosen') : game('auto1', 'Automatic')
  return { ok: true, status: 200, json: async () => body, headers: new Map() }
})
const entry = { hash: 'h1', title: 'Some game', ifids: ['X'], path: '/x' }
const sync = async () => { lib.queueSync([entry], true); while (lib.syncing) await new Promise(r => setTimeout(r, 20)) }
const bad = []
const check = (name, fn) => { try { fn(); console.log('ok  ', name) } catch (e) { bad.push(name); console.log('FAIL', name, '-', e.message.split('\n')[0]) } }

await sync()
check('found', () => assert.equal(lib.ifdbFor('h1').data.title, 'Automatic'))
online = false
await sync()
check('data survives a refresh without a connection', () => assert.equal(lib.ifdbFor('h1').data?.title, 'Automatic'))
online = true
await lib.setManual('h1', 'manual1')
await sync()
check('manual assignment survives a refresh', () => { assert.equal(lib.ifdbFor('h1').status, 'manual'); assert.equal(lib.ifdbFor('h1').data.title, 'Chosen') })
lib.ifdb.h2 = { status: 'error', fetched: Date.now() - 2 * 3600 * 1000 }
check('a failed lookup is retried soon', () => assert.ok(lib.needsSync({ hash: 'h2' })))
lib.ifdb.h2.fetched = Date.now()
check('but not at once', () => assert.ok(!lib.needsSync({ hash: 'h2' })))
fs.rmSync(dir, { recursive: true })
if (bad.length) { console.error(`${bad.length} failed`); process.exit(1) }
