// Sound channels: AIFF (decoded by us) and Ogg (decoded by Chromium), notifications, volume, pause.
export default async function ({ page, out, root, sleep }) {
  const type = async (cmd, wait = 300) => {
    await page.waitForSelector('.line-input', { timeout: 8000 })
    await page.fill('.line-input', cmd)
    await page.press('.line-input', 'Enter')
    await sleep(wait)
  }
  const text = () => page.evaluate(() => document.querySelector('#gameport').innerText)
  await page.evaluate((p) => window.__lantern.openStory(p), `${root}/test/fixtures/soundtest.gblorb`)
  await sleep(1500)
  const fails = []
  await type('a', 100)
  console.log('playing after a:', await page.evaluate(() => window.__lantern.state.sound.playing))
  await sleep(1200)
  let t = await text()
  if (!t.includes('[Sound 3 finished, notify 42]')) fails.push('AIFF notify missing')
  await type('o', 1500)
  t = await text()
  if (!t.includes('[Sound 4 finished, notify 43]')) fails.push('Ogg notify missing')
  await type('l', 300)
  await type('v', 900)
  t = await text()
  if (!t.includes('[Volume done 44]')) fails.push('volume notify missing')
  await type('p', 200)
  const paused = await page.evaluate(() => window.__lantern.state.sound.playing)
  await type('u', 200)
  const resumed = await page.evaluate(() => window.__lantern.state.sound.playing)
  await type('s', 200)
  const stopped = await page.evaluate(() => window.__lantern.state.sound.playing)
  console.log({ paused, resumed, stopped })
  if (paused !== 0 || resumed !== 1 || stopped !== 0) fails.push('pause/unpause/stop wrong')
  console.log(t.split('\n').filter(l => l.startsWith('[')).join('\n'))
  // MIDI player (music of Magnetic Scrolls games): a tiny type-0 file with three notes
  const midi = await page.evaluate(() => {
    const ev = [0x00, 0xc0, 0x00, 0x00, 0x90, 60, 100, 0x30, 0x80, 60, 0, 0x00, 0x90, 64, 100, 0x30, 0x80, 64, 0, 0x00, 0x99, 36, 100, 0x30, 0x89, 36, 0, 0x00, 0xff, 0x2f, 0x00]
    const bytes = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, ev.length, ...ev]
    window.__lantern.state.sound.music({ midi: btoa(String.fromCharCode(...bytes)), tempo: 120 })
    const m = window.__lantern.state.sound.midi
    return { playing: m.playing, events: m.song.events.length }
  })
  await sleep(300)
  const voices = await page.evaluate(() => window.__lantern.state.sound.midi.voices.size)
  console.log('midi', midi, 'voices', voices)
  if (!midi.playing || midi.events !== 7 || voices < 1) fails.push('midi')
  await page.evaluate(() => window.__lantern.state.sound.music(null))
  if (fails.length) throw new Error('sound: ' + fails.join(', '))
  console.log('sound ok')
}
