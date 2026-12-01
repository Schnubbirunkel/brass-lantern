// Map: minimap, mouse-wheel zoom, no text selection while dragging (uses test/fixtures/advent.z5)
export default async function ({ page, out, root, sleep }) {
  const type = async (c) => { await page.waitForSelector('.line-input', { timeout: 8000 }); await page.fill('.line-input', c); await page.press('.line-input', 'Enter'); await sleep(250) }
  await page.evaluate((p) => window.__lantern.openStory(p), `${root}/test/fixtures/advent.z5`)
  await sleep(1500)
  for (const c of ['e', 'w', 'w', 'e', 's', 's', 's', 'n', 'n', 'n', 'n', 's']) await type(c)
  await sleep(500)
  const state = () => page.evaluate(() => { const v = window.__lantern.state.mapView; const m = document.querySelector('.map-mini'); return { scale: v.scale, tx: v.tx, ty: v.ty, mini: !m.classList.contains('hidden'), rooms: m.querySelectorAll('.mini-rooms rect').length } })
  const fail = (msg) => { throw new Error(msg) }
  const s0 = await state()
  console.log('start', JSON.stringify(s0))
  // Mouse wheel zooms around the pointer
  const box = await (await page.$('.map-svg')).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -100); await sleep(80) }
  const s1 = await state()
  console.log('after wheel up', JSON.stringify(s1))
  if (!(s1.scale > s0.scale * 1.3)) fail('wheel did not zoom in')
  // Zoomed in, the level no longer fits: minimap appears with every room
  if (!s1.mini) fail('minimap not shown when zoomed in')
  if (s1.rooms < 5) fail('minimap has too few rooms: ' + s1.rooms)
  await page.screenshot({ path: `${out}/minimap.png` })
  // Clicking the minimap moves the view
  const mb = await (await page.$('.map-mini')).boundingBox()
  await page.mouse.click(mb.x + 5, mb.y + 5)
  await sleep(200)
  const s2 = await state()
  if (s2.tx === s1.tx && s2.ty === s1.ty) fail('minimap click did not move the view')
  // Dragging on empty map space must not select room names
  await page.mouse.move(box.x + 20, box.y + box.height - 30)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 20, box.y + 30, { steps: 12 })
  await page.mouse.up()
  const sel = await page.evaluate(() => String(window.getSelection()))
  if (sel.trim()) fail('text got selected while dragging: ' + JSON.stringify(sel))
  // Zoomed out, everything fits: no minimap
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 100); await sleep(50) }
  await page.evaluate(() => window.__lantern.state.mapView.center(false))
  await sleep(200)
  const s3 = await state()
  console.log('zoomed out', JSON.stringify(s3))
  if (s3.mini) fail('minimap shown although the level fits')
  for (const t of ['ega-rpg', 'mac-classic']) {
    await page.evaluate((t) => window.__lantern.command('theme', t), t)
    await sleep(500)
    await page.evaluate(() => { const v = window.__lantern.state.mapView; v.scale = 1.6; v.center(false) })
    await sleep(300)
    await page.screenshot({ path: `${out}/minimap-${t}.png` })
  }
  console.log('minimap ok')
}
