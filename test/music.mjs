// Background music & ambience player against fake Openverse/Commons/radio-browser APIs (test/music-mock.mjs).
export default async function ({ page, out, sleep }) {
  const fails = []
  const ch = (kind) => page.evaluate((k) => {
    const c = window.__lantern.music.channels[k]
    return { playing: c.playing, track: c.track && c.track.title, url: c.track && c.track.url, time: c.audio.currentTime, paused: c.audio.paused, status: c.status, loop: c.audio.loop, queue: c.queue.map(t => t.title) }
  }, kind)
  const waitPlaying = async (kind) => { let r; for (let i = 0; i < 30; i++) { await sleep(200); r = await ch(kind); if (r.time > 0.3) break } return r }
  const results = () => page.$$eval('#musicpanel .mp-result-title', els => els.map(e => e.textContent))
  await page.evaluate(() => window.__lantern.command('music'))
  await sleep(300)
  if (!await page.isVisible('#musicpanel')) fails.push('panel not shown')

  // Free search: broken/short tracks, paging
  await page.fill('.mp-query', 'dungeon')
  await page.press('.mp-query', 'Enter')
  await sleep(800)
  let r = await results()
  console.log('results', r)
  if (r.join() !== 'Broken dungeon,Dungeon drips,Dark halls') fails.push(`results ${r}`)
  const text = await page.textContent('#musicpanel .mp-results')
  if (!text.includes('Test & Tester') || !text.includes('CC BY 4.0') || !text.includes('Freesound')) fails.push('credit missing in results: ' + text)
  await page.click('.mp-more')
  await sleep(800)
  r = await results()
  if (!r.includes('Deep vault')) fails.push('paging failed')

  // Ambience: start the broken track; it must skip to the next one and loop
  await page.click('.mp-result:nth-child(1) .mp-to-ambience')
  let a = await waitPlaying('ambience')
  console.log('ambience', a)
  if (!a.playing || a.paused || !(a.time > 0.3) || a.track !== 'Dungeon drips') fails.push('ambience does not play / skip broken')
  if (!a.loop) fails.push('ambience should loop')
  await page.screenshot({ path: `${out}/music-panel.png` })

  // Music channel from a mood chip, at the same time
  await page.click('.mp-mood:has-text("Keltisch"), .mp-mood:has-text("Celtic")')
  await sleep(800)
  const kind = await page.$eval('.mp-kind', e => e.value)
  if (kind !== 'music') fails.push('mood did not set category')
  await page.click('.mp-result:nth-child(2) .mp-to-music')
  let m = await waitPlaying('music')
  console.log('music', m)
  if (!m.playing || m.loop || m.track !== 'Dungeon drips') fails.push('music does not play')
  if (!m.queue.includes('Dark halls')) fails.push('music queue missing')
  await page.click('.mp-music .mp-next')
  m = await waitPlaying('music')
  if (m.track !== 'Dark halls' && m.track !== 'Deep vault') fails.push(`skip went to ${m.track}`)
  a = await ch('ambience')
  if (!a.playing || a.paused) fails.push('ambience stopped when music started')

  // Volume, favourites
  await page.evaluate(() => window.__lantern.music.setVolume('music', 20))
  await sleep(100)
  const vol = await page.evaluate(() => window.__lantern.music.channels.music.audio.volume)
  if (Math.abs(vol - 0.2) > 0.01) fails.push(`volume ${vol}`)
  await page.click('.mp-ambience .mp-fav')
  await sleep(200)
  const favs = await page.evaluate(() => window.__lantern.state.settings.bgmFavorites.map(f => f.title))
  if (favs.join() !== 'Dungeon drips') fails.push(`favourites ${favs}`)

  // Internet radio
  await page.selectOption('.mp-source', 'radio')
  await sleep(800)
  r = await results()
  console.log('radio', r)
  if (r.join() !== 'Dark Drone FM,Ambient Dreams') fails.push(`radio results ${r}`)
  await page.click('.mp-result:nth-child(1) .mp-to-music')
  m = await waitPlaying('music')
  if (m.track !== 'Dark Drone FM' || !(m.time > 0.3)) fails.push('radio does not play')
  const clicks = await page.evaluate(() => fetch('http://127.0.0.1:18736/clicks').then(r => r.text()).catch(() => '?'))
  console.log('radio clicks', clicks)

  // Openverse down: fall back to Wikimedia Commons
  await page.selectOption('.mp-source', 'free')
  await page.fill('.mp-query', 'offline')
  await page.press('.mp-query', 'Enter')
  await sleep(900)
  r = await results()
  console.log('fallback', r)
  if (!r.includes('Gentle rain') || r.includes('Short clip') || r.includes('Lute piece')) fails.push(`fallback ${r}`)
  const big = await page.evaluate(() => [...document.querySelectorAll('.mp-result-title')].length)
  if (!big) fails.push('no fallback rows')

  // Pause both, playing state saved
  await page.click('.mp-music .mp-play')
  await page.click('.mp-ambience .mp-play')
  await sleep(900)
  m = await ch('music'); a = await ch('ambience')
  if (m.playing || !m.paused || a.playing || !a.paused) fails.push('pause failed')
  const s = await page.evaluate(() => window.__lantern.state.settings)
  if (s.bgmPlaying.music || s.bgmPlaying.ambience) fails.push('playing state not saved')
  if (!s.bgmLast.music || s.bgmLast.music.title !== 'Dark Drone FM') fails.push('last track not saved')

  // Own URL goes to the favourites
  await page.click('.mp-add summary')
  await page.fill('.mp-add-form input[type=url]', 'http://127.0.0.1:18736/f/two.wav')
  await page.fill('.mp-add-form input[type=text]', 'Mein Stream')
  await page.click('.mp-add-form .btn')
  await sleep(300)
  r = await results()
  if (r[0] !== 'Mein Stream') fails.push(`own url not in favourites: ${r}`)
  await page.click('.mp-result:nth-child(1) .mp-to-music')
  m = await waitPlaying('music')
  if (m.track !== 'Mein Stream' || !(m.time > 0.3)) fails.push('own url does not play')
  await page.keyboard.press('Escape')
  await sleep(200)
  if (await page.isVisible('#musicpanel')) fails.push('Esc does not close the panel')
  if (fails.length) throw new Error(fails.join('; '))
  console.log('music OK')
}
