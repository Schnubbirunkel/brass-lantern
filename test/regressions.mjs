// Regression tests for bugs found in the general check for 1.9.2 (one check per bug).
export default async function ({ page, app, root, sleep }) {
  const bad = []
  const check = (name, ok, info = '') => { console.log(ok ? 'ok  ' : 'FAIL', name, info); if (!ok) bad.push(name) }
  const L = (fn, arg) => page.evaluate(fn, arg)
  const type = async (c) => { await page.waitForSelector('.line-input', { timeout: 6000 }); await page.fill('.line-input', c); await page.press('.line-input', 'Enter'); await sleep(400) }

  await app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('game:fileref'); ipcMain.handle('game:fileref', () => '/tmp/bl-regress.glksave') })
  await L((p) => window.__lantern.openStory(p), `${root}/test/stories/advent.z5`)
  await sleep(1500)

  // Tab completion in the middle of a line kept only the text before the cursor
  await page.waitForSelector('.line-input')
  await L(() => { const s = window.__lantern.state; s.words.clear(); s.words.set('building', 1); s.words.set('builder', 2) })
  await page.fill('.line-input', 'enter bui with lamp')
  await L(() => document.querySelector('.line-input').setSelectionRange(9, 9))
  await page.press('.line-input', 'Tab')
  const once = await page.inputValue('.line-input')
  await page.press('.line-input', 'Tab')
  const twice = await page.inputValue('.line-input')
  check('Tab keeps the text after the cursor', once === 'enter builder with lamp' && twice === 'enter building with lamp', JSON.stringify([once, twice]))
  await page.fill('.line-input', '')

  // A renamed room was not recognised again, the next turn drew it a second time
  await type('look')
  const n0 = await L(() => { const m = window.__lantern.state.automap; m.rename(m.current.id, 'Meine Straße'); return m.list().length })
  await type('look')
  const same = await L(() => { const m = window.__lantern.state.automap; return [m.list().length, m.current.name] })
  await type('e'); await type('w')
  const back = await L(() => { const m = window.__lantern.state.automap; return [m.list().length, m.current.name] })
  check('Renamed room is recognised', same[0] === n0 && same[1] === 'Meine Straße' && back[0] === n0 + 1 && back[1] === 'Meine Straße', JSON.stringify([n0, same, back]))
  await type('/note Wichtig')
  await L(() => window.__lantern.command('restart'))
  await sleep(1500)
  await type('look')
  check('Note of a renamed room survives a restart', await L(() => window.__lantern.state.automap.current.notes === 'Wichtig'))

  // "can't" in the room description after loading counted as a failed restore
  const restored = await L(() => {
    const s = window.__lantern.state, m = s.automap
    const turn = (texts) => ({ status: 'Test Room', lineInput: true, command: 'restore', paragraphs: texts.map(text => ({ text, styles: new Set(['normal']) })) })
    const fresh = () => ({ version: 1, rooms: { 7: { id: 7, name: 'Test Room', x: 0, y: 0, z: 0, exits: {} } }, current: 7, nextId: 8 })
    const run = (texts) => { const before = m.snapshot(); s.pendingRestore = { map: fresh() }; s.display.opts.onTurn(turn(texts)); const r = !!m.room(7) && m.list().length === 1; m.replace(before); return r }
    return [run(['Ok.', 'Test Room', "You can't see the ceiling from here."]), run(['Restore failed.'])]
  })
  check('Map is restored when the room text says "can\'t"', restored[0] && !restored[1], JSON.stringify(restored))

  // Links in grid windows did nothing; style sheets of old games stayed; typed text was not sent along
  const disp = await L(async () => {
    const D = window.__lantern.state.display.constructor
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'
    document.body.appendChild(host)
    const sent = []
    const d = new D(host, { send: (e) => sent.push(JSON.parse(JSON.stringify(e))), getSettings: () => ({ gameColors: true }), blorb: () => null })
    d.start()
    const styles = document.head.querySelectorAll('style').length
    d.update({ type: 'update', gen: 1, windows: [
      { id: 91, type: 'grid', left: 0, top: 0, width: 600, height: 30, gridwidth: 40, gridheight: 1, styles: { '.Style_normal': { color: '#ff0000' } } },
      { id: 92, type: 'buffer', left: 0, top: 30, width: 600, height: 370 }],
    content: [{ id: 91, lines: [{ line: 0, content: [{ style: 'normal', text: 'Menu', hyperlink: 5 }] }] }],
    input: [{ id: 91, hyperlink: true }, { id: 92, gen: 1, type: 'line', maxlen: 80 }] })
    ;[...host.querySelectorAll('.win-grid .hyperlink')].pop().click()
    const link = sent.find(e => e.type === 'hyperlink')
    d.waiting = false
    host.querySelector('.line-input').value = 'half a comm'
    d.send({ type: 'timer' })
    const partial = sent.find(e => e.type === 'timer').partial
    d.waiting = false
    d.destroy()
    const count = sent.length
    d.submitLine('late command')
    const leak = document.head.querySelectorAll('style').length - styles
    host.remove()
    return { link: link && link.value, partial: partial && partial[92], leak, late: sent.length - count }
  })
  check('Hyperlink in a grid window', disp.link === 5, String(disp.link))
  check('Half-typed input is sent with timer events', disp.partial === 'half a comm', String(disp.partial))
  check('Game styles are removed with the game', disp.leak === 0, String(disp.leak))
  check('A closed game sends nothing', disp.late === 0)

  // Opening the running story again restarted it without asking
  await L(() => { window.__asked = 0 })
  await app.evaluate(({ ipcMain }) => { global.__asked = 0; ipcMain.removeHandler('app:confirm'); ipcMain.handle('app:confirm', () => { global.__asked++; return false }) })
  await L((p) => window.__lantern.openStory(p), `${root}/test/stories/advent.z5`)
  check('Opening the running story asks first', await app.evaluate(() => global.__asked) === 1)
  await app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('app:confirm'); ipcMain.handle('app:confirm', () => true) })

  // Empty levels
  const lv = await L(() => { const v = window.__lantern.state.mapView; for (let i = 0; i < 5; i++) v.changeLevel(1); return { z: v.viewZ, max: Math.max(...v.map.levels()), svg: /Infinity|NaN/.test(v.exportSVG() || '') } })
  check('Map levels end at the last one', lv.z === lv.max && !lv.svg, JSON.stringify(lv))

  // The help table of the /commands stayed English in the German interface, and key names German in the English one
  await L(() => window.__lantern.command('help'))
  const en = await page.textContent('#dialog')
  check('English help has English key names', !/Strg|Bild ↑|Pos1/.test(en))
  await page.keyboard.press('Escape')
  await page.evaluate(async () => { window.__lantern.command('settings'); const s = document.querySelector('#dialog select'); s.value = 'de'; s.dispatchEvent(new Event('change')) })
  await sleep(500)
  await L(() => window.__lantern.command('help'))
  const de = await page.textContent('#dialog')
  check('German help is German', /Alle Notizen anzeigen/.test(de) && !/Show all notes/i.test(de))
  await page.keyboard.press('Escape')

  // A source that failed once could never be tried again: it looked as if it was playing
  const music = await L(async () => {
    const m = window.__lantern.music, c = m.channels.music
    const t = { id: 'x', type: 'track', title: 'x', url: 'data:audio/wav;base64,AAAA' }
    const wait = () => new Promise(r => setTimeout(r, 400))
    c.start(t, []); await wait(); const a = c.playing
    c.play(); await wait()
    return [a, c.playing]
  })
  check('Retrying a broken music source reports the error', !music[0] && !music[1], JSON.stringify(music))

  if (bad.length) throw new Error(`${bad.length} failed: ${bad.join('; ')}`)
}
