// The burning lantern and the ambient animations: something moves in every style, the
// lantern lights up, and everything stops with the setting and with "reduce motion".
export default async function ({ page, out, root, sleep }) {
  const infinite = () => page.evaluate(() => document.getAnimations()
    .filter(a => a.playState === 'running' && a.effect.getTiming().iterations === Infinity)
    .map(a => a.animationName).filter(n => /^(lamp|amb)-/.test(n)))
  const setAnimations = (on) => page.evaluate((on) => document.body.classList.toggle('no-anim', !on), on)

  const lantern = (await infinite()).filter(n => n.startsWith('lamp-'))
  if (new Set(lantern).size !== 3) throw new Error('lantern does not flicker in the library: ' + lantern)

  await page.evaluate((p) => window.__lantern.openStory(p), `${root}/test/stories/advent.z5`)
  await page.waitForSelector('.line-input', { timeout: 10000 })
  for (const c of ['e', 'w', 's']) { await page.fill('.line-input', c); await page.press('.line-input', 'Enter'); await sleep(500) }

  const themes = await page.evaluate(async () => (await import('./js/themes.js')).THEMES.map(t => t.id))
  for (const t of themes) {
    await page.evaluate((t) => window.__lantern.command('theme', t), t)
    await sleep(400)
    const names = [...new Set(await infinite())]
    const amb = names.filter(n => n.startsWith('amb-'))
    console.log(t.padEnd(16), amb.join(' '))
    if (!amb.length) throw new Error(`no ambient animation in ${t}`)
    if (names.filter(n => n.startsWith('lamp-')).length !== 3) throw new Error(`lantern does not flicker in ${t}`)
    const icon = await page.evaluate(() => { const r = document.querySelector('.brand-icon').getBoundingClientRect(); return { w: r.width, h: r.height } })
    if (icon.w < 14 || icon.h < 14) throw new Error(`lantern not visible in ${t}`)
    const blocked = await page.evaluate(() => { const r = document.querySelector('#play-frame').getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.ambient, .ambient-page') })
    if (blocked) throw new Error(`ambient layer takes clicks in ${t}`)
    if (process.env.SHOTS) {
      await page.screenshot({ path: `${out}/amb-${t}.png` })
    }
    await setAnimations(false)
    const off = await infinite()
    if (off.length) throw new Error(`still moving with animations off in ${t}: ${off}`)
    await setAnimations(true)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await sleep(100)
  const reduced = await infinite()
  if (reduced.length) throw new Error('still moving with reduced motion: ' + reduced)
  console.log('ambient ok')
}
