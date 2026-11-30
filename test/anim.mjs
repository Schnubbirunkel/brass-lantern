// Animations: gliding caret while typing, map token glides, new rooms animate in.
export default async function ({ page, out, root, sleep }) {
  await page.evaluate((p) => window.__lantern.openStory(p), `${root}/test/stories/advent.z5`)
  await page.waitForSelector('.smooth-input.active', { timeout: 10000 })
  await sleep(600)
  await page.click('.line-input')
  await page.keyboard.type('take lamp', { delay: 60 })
  await sleep(40)
  const mid = await page.evaluate(() => getComputedStyle(document.querySelector('.smooth-caret')).transform)
  await sleep(300)
  const info = await page.evaluate(() => {
    const c = document.querySelector('.smooth-caret')
    const i = document.querySelector('.line-input')
    const cr = c.getBoundingClientRect(), ir = i.getBoundingClientRect()
    return { caretX: Math.round(cr.left - ir.left), shown: getComputedStyle(c).display, nativeCaret: getComputedStyle(i).caretColor, typing: c.parentNode.className }
  })
  const expect = await page.evaluate(() => {
    const i = document.querySelector('.line-input')
    const ctx = document.createElement('canvas').getContext('2d'); ctx.font = getComputedStyle(i).font
    return Math.round(ctx.measureText(i.value).width)
  })
  console.log('caret', info, 'expected x', expect, 'mid-glide transform', mid)
  await page.screenshot({ path: `${out}/anim-caret.png`, clip: { x: 0, y: 0, width: 900, height: 700 } })
  if (Math.abs(info.caretX - expect) > 2) throw new Error('caret not at end of text')
  if (info.shown !== 'block') throw new Error('smooth caret not shown')
  await page.keyboard.press('Home')
  await sleep(300)
  const home = await page.evaluate(() => Math.round(document.querySelector('.smooth-caret').getBoundingClientRect().left - document.querySelector('.line-input').getBoundingClientRect().left))
  console.log('after Home:', home)
  if (home !== 0) throw new Error('caret did not follow Home')
  await page.fill('.line-input', '')
  await page.keyboard.press('Enter')
  // Map: walk and sample the token while it glides
  await page.fill('.line-input', 'e'); await page.press('.line-input', 'Enter')
  await sleep(900)
  await page.fill('.line-input', 'w'); await page.press('.line-input', 'Enter')
  const samples = []
  for (let i = 0; i < 6; i++) { samples.push(await page.evaluate(() => document.querySelector('.map-token').getAttribute('transform'))); await sleep(60) }
  console.log('token:', samples.join(' | '))
  if (new Set(samples).size < 3) throw new Error('token did not glide')
  await page.fill('.line-input', 's'); await page.press('.line-input', 'Enter')
  await sleep(120)
  const newRooms = await page.evaluate(() => document.querySelectorAll('.map-new-room').length)
  console.log('new rooms animating:', newRooms)
  await page.screenshot({ path: `${out}/anim-map.png` })
  if (newRooms !== 1) throw new Error('new room not animated')
  await page.evaluate(() => window.__lantern.state.settings.animations = false)
  console.log('animations ok')
}
