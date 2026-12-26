// Screenshots for README and releases: docs/screenshots/<lang>_<n>_<name>.png
// Run via tools/screenshots.sh (once per interface language).
export default async function ({ page, app, root, sleep }) {
  const fs = await import('node:fs')
  const lang = process.env.SHOT_LANG || 'de'
  const dir = `${root}/docs/screenshots`
  fs.mkdirSync(dir, { recursive: true })
  const shot = (n, name) => page.screenshot({ path: `${dir}/${lang}_${n}_${name}.png` })
  const type = async (c) => { await page.waitForSelector('.line-input', { timeout: 8000 }); await page.fill('.line-input', c); await page.press('.line-input', 'Enter'); await sleep(400) }
  // Hide the blinking caret and hold the ambient animations so screenshots don't change on every run
  await page.addStyleTag({ content: '* { caret-color: transparent !important; } .char-hint { animation: none !important; } body { --amb-play: paused; }' })

  // 1 – Library (wait for the IFDB sync, if any)
  for (let i = 0; i < 40; i++) {
    const pending = await page.evaluate(() => [...document.querySelectorAll('.lib-row .lib-sync')].length)
    if (!pending && await page.evaluate(() => document.querySelectorAll('.lib-row').length)) break
    await sleep(500)
  }
  await page.evaluate(() => window.__lantern.command('library'))
  await sleep(1500)
  const withCover = await page.$('.lib-row:has(.lib-thumb img)')
  await (withCover || page.locator('.lib-row').first()).click()
  await sleep(1200)
  await shot(1, 'library')

  // 2 – Playing with the automap
  await page.evaluate((p) => window.__lantern.openStory(p), `${root}/test/fixtures/advent.z5`)
  await sleep(1500)
  for (const c of ['e', 'take lamp', 'take keys', 'w', 'w', 'e', 's', 's', 's', 'unlock grate with keys', 'open grate', 'n', 'n']) await type(c)
  await sleep(600)
  const center = () => page.evaluate(() => { const v = window.__lantern.state.mapView; v.scale = 0.8; v.center(false) })
  await center()
  await sleep(300)
  await shot(2, 'game')

  // 3–7, 9 – Styles
  const themes = [[3, 'dos', 'dos-blue'], [4, 'mac', 'mac-classic'], [5, 'crt', 'crt-green'], [6, 'gargoyle', 'gargoyle-night'], [7, 'parchmap', 'parchmap'], [9, 'ega', 'ega-rpg'], [10, 'papyrus', 'papyrus'], [11, 'snes', 'snes-rpg']]
  for (const [n, name, id] of themes) {
    await page.evaluate((t) => window.__lantern.command('theme', t), id)
    await sleep(900)
    await center()
    await sleep(300)
    await shot(n, name)
  }

  // 12 – Music & ambience panel (not playing, so the shot does not depend on the network)
  await page.evaluate(() => window.__lantern.command('music'))
  await sleep(500)
  await shot(12, 'music')
  await page.evaluate(() => window.__lantern.command('music'))

  // 8 – Style picker
  await page.evaluate(() => window.__lantern.command('theme', 'lectrote'))
  await sleep(700)
  await page.evaluate(() => window.__lantern.command('style'))
  await sleep(700)
  await shot(8, 'styles')
  await page.keyboard.press('Escape')
  await sleep(300)

  // 13 – Walkthrough popup (filled by hand, so the shot does not depend on IFDB)
  await page.evaluate((de) => {
    const w = window.__lantern.walkthrough
    if (!w.el) w.build()
    w.hash = 'screenshot'
    w.list = [{ title: 'Walkthrough', index: 0 }, { title: 'Hints', index: 1 }]
    w.picker.innerHTML = '<option value="0">Walkthrough</option><option value="1">Hints</option>'
    w.picker.hidden = false
    w.heading.textContent = (de ? 'Lösung – ' : 'Walkthrough – ') + 'Adventure'
    const steps = ['E. Enter the building.', 'TAKE LAMP. TAKE KEYS. TAKE FOOD. TAKE BOTTLE.', 'W. S. S. S. (to the grate)', 'UNLOCK GRATE WITH KEYS. OPEN GRATE. D.', 'W. TAKE CAGE. W. LIGHT LAMP.', 'W. TAKE ROD. W. (Debris room)', 'W. W. (Bird chamber) DROP ROD. TAKE BIRD. TAKE ROD.', 'W. D. (Hall of Mists) S. TAKE GOLD. N.', 'N. (Hall of the Mountain King) DROP BIRD.', 'The bird drives the snake away.', 'TAKE BIRD. N. TAKE SILVER. N.', 'Y2 room: say PLUGH to get back to the building.', 'DROP GOLD. DROP SILVER. (Treasures: 2 of 15)', 'PLUGH. S. D. W. D. W. W. (back in the Hall of Mists)', 'W. W. (East bank of the fissure) WAVE ROD.', 'A crystal bridge now spans the fissure.', 'W. TAKE DIAMONDS. E. E. S. TAKE JEWELRY.']
    const text = 'COLOSSAL CAVE ADVENTURE – WALKTHROUGH\n=====================================\n\n' + steps.map((s, i) => `${String(i + 1).padStart(2)}. ${s}`).join('\n')
    const pre = document.createElement('pre')
    pre.className = 'wt-pre'
    pre.textContent = text
    w.body.className = 'dlg-body wt-body wt-text'
    w.body.replaceChildren(pre)
    w.place({ x: 470, y: 90, w: 520, h: 520, zoom: 0 })
    w.el.classList.remove('hidden')
  }, lang === 'de')
  await sleep(400)
  await shot(13, 'walkthrough')
  await page.evaluate(() => window.__lantern.walkthrough.close())
}
