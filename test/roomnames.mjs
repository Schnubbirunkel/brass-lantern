// Map: long room names stay inside their box in every style (uses test/fixtures/advent.z5)
const NAMES = [
  'Foyer',
  'Twisty Little Maze of Passages, All Different, Near the Hall of the Mountain King',
  'Donaudampfschifffahrtsgesellschaftskapitänskajüte',
  'Auf der Treppe zwischen Eingangshalle und Obergeschoss',
  'North-South/East-West-Crossing at the Underground-Railway-Station',
  'WWWWWWWW MMMMMMMMMMMM WWWWWWWWWW',
  'x'.repeat(300),
]

export default async function ({ page, out, root, sleep }) {
  await page.evaluate((p) => window.__lantern.openStory(p), `${root}/test/fixtures/advent.z5`)
  await sleep(1500)
  for (const c of ['e', 'w', 'w', 'e', 's', 's', 's']) {
    await page.waitForSelector('.line-input', { timeout: 8000 })
    await page.fill('.line-input', c)
    await page.press('.line-input', 'Enter')
    await sleep(250)
  }
  const count = await page.evaluate((names) => {
    const map = window.__lantern.state.automap
    const rooms = map.list()
    rooms.forEach((r, i) => {
      map.rename(r.id, names[(i + 1) % names.length])
      if (i % 2) map.setNotes(r.id, 'Notiz')
    })
    return rooms.length
  }, NAMES)
  if (count < 5) throw new Error('too few rooms: ' + count)
  const themes = await page.evaluate(async () => (await import('./js/themes.js')).THEMES.map(t => t.id))
  const bad = []
  for (const theme of themes) {
    await page.evaluate((t) => window.__lantern.command('theme', t), theme)
    await sleep(200)
    await page.evaluate(async () => { await document.fonts.ready; const v = window.__lantern.state.mapView; v.scale = 1; v.center(false) })
    await sleep(100)
    // Every name once in every box, so that all of them meet symbols and the current room
    for (let shift = 0; shift < NAMES.length; shift++) {
      bad.push(...await page.evaluate(({ names, shift, theme }) => {
        const { automap, mapView } = window.__lantern.state
        automap.list().forEach((r, i) => { r.name = names[(i + shift) % names.length] })
        mapView.render()
        const res = []
        for (const g of document.querySelectorAll('.map-room')) {
          const box = g.querySelector('.room-box').getBBox()
          const texts = [...g.querySelectorAll('.room-name')]
          const name = automap.room(+g.dataset.id).name
          if (!texts.length) res.push(`${theme}: no text for ${name}`)
          for (const t of texts) {
            const b = t.getBBox()
            // Line boxes include empty ascent/descent space, so allow a little vertically
            if (b.x < box.x + 2 || b.x + b.width > box.x + box.width - 2 || b.y < box.y - 3 || b.y + b.height > box.y + box.height + 3) res.push(`${theme}: "${t.textContent}" (${t.style.fontSize}) leaves the box`)
          }
          const shown = texts.map(t => t.textContent).join('').replace(/\s/g, '')
          if (name.length < 100 && shown !== name.replace(/\s/g, '')) res.push(`${theme}: "${name}" is cut off: ${shown}`)
        }
        return res
      }, { names: NAMES, shift, theme }))
    }
    if (process.env.SHOTS || theme === 'dos-blue') await (await page.$('.map-stage')).screenshot({ path: `${out}/roomnames-${theme}.png` })
  }
  if (bad.length) throw new Error(`${bad.length} problems\n` + [...new Set(bad)].slice(0, 30).join('\n'))
  const svg = await page.evaluate(() => window.__lantern.state.mapView.exportSVG())
  if (!/class="room-name"[^>]*textLength=/.test(svg)) throw new Error('exported map does not fix the line widths')
  console.log(`room names ok (${themes.length} styles, ${count} rooms)`)
}
