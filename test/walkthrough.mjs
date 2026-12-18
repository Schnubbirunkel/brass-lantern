// Walkthrough popup with solutions from IFDB. Starts its own IFDB mock, so run with
// LANTERN_IFDB_BASE=http://127.0.0.1:18737 xvfb-run -a node test/run.mjs test/walkthrough.mjs
import http from 'node:http'
import assert from 'node:assert/strict'

const PORT = 18737
const base = `http://127.0.0.1:${PORT}`
const lines = ['WALKTHROUGH FOR ADVENTURE', 'Lösung - mit Umlauten aus einer Latin-1-Datei', '']
for (let i = 1; i <= 400; i++) lines.push(`${String(i).padStart(3)}. Step ${i}: go somewhere and do something useful.`)
const text = Buffer.from(lines.join('\r\n'), 'latin1')
const html = '<html><head><script>window.evil = 1</script><style>body{color:red}</style></head><body><h1 onclick="window.evil=2">Hints</h1><p><a href="#end">to the end</a> · <a href="https://example.com/x">site</a></p>' + '<p>Hint paragraph.</p>'.repeat(200) + '<p><a name="end">The end.</a></p></body></html>'
const downloads = []
const server = http.createServer((req, res) => {
  const u = new URL(req.url, base)
  if (u.pathname === '/viewgame' && u.searchParams.get('id') === 'advent') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({
      identification: { ifids: [], format: 'zcode' },
      bibliographic: { title: 'Adventure', author: 'Will Crowther and Don Woods', firstpublished: '1977' },
      ifdb: { tuid: 'advent', link: 'https://ifdb.org/viewgame?id=advent', downloads: { links: [
        { url: `${base}/files/advent.z5`, title: 'Story file', isGame: true, format: 'zcode' },
        { url: `${base}/files/advent-walk.txt`, title: 'Walkthrough', desc: 'complete solution', isGame: false, format: 'text' },
        { url: `${base}/files/feelies.pdf`, title: 'Feelies', isGame: false, format: 'pdf' },
        { url: `${base}/files/hints.html`, title: 'Hints', isGame: false, format: 'html' },
      ] } },
    }))
  }
  if (u.pathname.startsWith('/files/')) downloads.push(u.pathname)
  if (u.pathname === '/files/advent-walk.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(text) }
  if (u.pathname === '/files/hints.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html) }
  res.writeHead(404); res.end()
})
await new Promise(r => server.listen(PORT, r))

export default async function ({ page, out, root, sleep }) {
  try {
    await page.evaluate((p) => window.__lantern.openStory(p), `${root}/test/stories/advent.z5`)
    await page.waitForSelector('.line-input', { timeout: 10000 })
    const hash = await page.evaluate(() => window.__lantern.state.game.hash)
    const set = await page.evaluate((h) => window.lantern.ifdbSet(h, 'advent'), hash)
    assert.ok(set.ok, JSON.stringify(set))

    // F8 / menu command opens the popup with the first walkthrough
    await page.evaluate(() => window.__lantern.command('walkthrough'))
    await page.waitForSelector('#walkthrough .wt-pre', { timeout: 8000 })
    const opts = await page.$$eval('#walkthrough .wt-pick option', os => os.map(o => o.textContent))
    assert.deepEqual(opts, ['Walkthrough', 'Hints'])
    const pre = await page.textContent('#walkthrough .wt-pre')
    assert.ok(pre.includes('Lösung - mit Umlauten'), 'latin-1 text decoded')
    assert.ok(pre.includes('Step 400'))
    await page.screenshot({ path: `${out}/walkthrough-1.png` })

    // move, resize, scroll
    const box0 = await page.$eval('#walkthrough', e => e.getBoundingClientRect().toJSON())
    const head = await page.$eval('#walkthrough .wt-head h2', e => e.getBoundingClientRect().toJSON())
    await page.mouse.move(head.x + 20, head.y + 8)
    await page.mouse.down()
    await page.mouse.move(head.x - 180, head.y + 48, { steps: 5 })
    await page.mouse.up()
    const se = await page.$eval('#walkthrough .wt-grip-se', e => e.getBoundingClientRect().toJSON())
    await page.mouse.move(se.x + 7, se.y + 7)
    await page.mouse.down()
    await page.mouse.move(se.x + 7 + 60, se.y + 7 - 100, { steps: 5 })
    await page.mouse.up()
    const box1 = await page.$eval('#walkthrough', e => e.getBoundingClientRect().toJSON())
    assert.ok(Math.abs(box1.x - (box0.x - 200)) <= 2, `moved x ${box0.x} -> ${box1.x}`)
    assert.ok(Math.abs(box1.y - (box0.y + 40)) <= 2, `moved y ${box0.y} -> ${box1.y}`)
    assert.ok(Math.abs(box1.width - (box0.width + 60)) <= 2, 'wider')
    assert.ok(Math.abs(box1.height - (box0.height - 100)) <= 2, 'lower')
    await page.$eval('#walkthrough .wt-body', b => { b.scrollTop = (b.scrollHeight - b.clientHeight) / 2 })
    await sleep(400)

    // close and open again: same place, same size, same reading position
    await page.click('#walkthrough .dlg-close')
    assert.equal(await page.isVisible('#walkthrough'), false)
    await page.evaluate(() => window.__lantern.command('walkthrough'))
    await sleep(300)
    const box2 = await page.$eval('#walkthrough', e => e.getBoundingClientRect().toJSON())
    assert.deepEqual([box2.x, box2.y, box2.width, box2.height].map(Math.round), [box1.x, box1.y, box1.width, box1.height].map(Math.round))
    const ratio = await page.$eval('#walkthrough .wt-body', b => b.scrollTop / (b.scrollHeight - b.clientHeight))
    assert.ok(Math.abs(ratio - 0.5) < 0.02, `scroll position kept (${ratio})`)

    // after a restart of the popup state (as after an app restart) it is still there
    await page.evaluate(() => { const w = window.__lantern.walkthrough; w.close(); w.list = []; w.hash = null })
    await page.evaluate(() => window.__lantern.command('walkthrough'))
    await page.waitForSelector('#walkthrough .wt-pre', { timeout: 8000 })
    await sleep(300)
    const ratio2 = await page.$eval('#walkthrough .wt-body', b => b.scrollTop / (b.scrollHeight - b.clientHeight))
    assert.ok(Math.abs(ratio2 - 0.5) < 0.02, `scroll position kept after reload (${ratio2})`)

    // HTML hints: no scripts, no inline handlers, internal links work
    await page.selectOption('#walkthrough .wt-pick', '1')
    await page.waitForSelector('#walkthrough .wt-html h1', { timeout: 8000 })
    assert.equal(await page.evaluate(() => window.evil), undefined)
    assert.equal(await page.$('#walkthrough script, #walkthrough style, #walkthrough [onclick]'), null)
    await page.click('#walkthrough h1')
    assert.equal(await page.evaluate(() => window.evil), undefined)
    await page.click('#walkthrough [data-anchor="end"]')
    await sleep(200)
    const atEnd = await page.$eval('#walkthrough .wt-body', b => b.scrollTop > b.scrollHeight / 2)
    assert.ok(atEnd, 'anchor link scrolls')

    // themes
    for (const t of ['dos-blue', 'mac-classic', 'parchmap', 'papyrus', 'snes-rpg']) {
      await page.evaluate((t) => window.__lantern.command('theme', t), t)
      await sleep(400)
      await page.screenshot({ path: `${out}/walkthrough-${t}.png` })
    }
    await page.evaluate(() => window.__lantern.command('theme', 'lectrote'))

    // each file is downloaded once and then read from the cache
    assert.deepEqual(downloads.sort(), ['/files/advent-walk.txt', '/files/hints.html'])
    await page.keyboard.press('Escape')
    assert.equal(await page.isVisible('#walkthrough'), false)
    console.log('Walkthrough popup: all ok')
  } finally {
    server.close()
  }
}
