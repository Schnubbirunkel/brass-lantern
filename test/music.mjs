// Background music & ambience player against the fake Commons API (test/commons-mock.mjs).
export default async function ({ page, out, sleep }) {
  const fails = []
  const ch = (kind) => page.evaluate((k) => {
    const c = window.__lantern.music.channels[k]
    return { playing: c.playing, track: c.track && c.track.title, url: c.track && c.track.url, time: c.audio.currentTime, paused: c.audio.paused, status: c.status, loop: c.audio.loop }
  }, kind)
  await page.evaluate(() => window.__lantern.command('music'))
  await sleep(300)
  if (!await page.isVisible('#musicpanel')) fails.push('panel not shown')
  // Ambience: start, the broken file must be skipped, short and MIDI files never show up
  await page.click('.mp-ambience .mp-play')
  let a
  for (let i = 0; i < 30; i++) { await sleep(200); a = await ch('ambience'); if (a.time > 0.3) break }
  console.log('ambience', a)
  if (!a.playing || a.paused || !(a.time > 0.3)) fails.push('ambience does not play')
  if (!['Gentle rain', 'Big recording'].includes(a.track)) fails.push(`unexpected track ${a.track}`)
  if (!a.loop) fails.push('ambience should loop')
  const panelText = await page.textContent('#musicpanel')
  if (!panelText.includes('Test & Tester') || !panelText.includes('CC BY-SA 4.0')) fails.push('credit missing: ' + panelText)
  await page.screenshot({ path: `${out}/music-panel.png` })
  // Skip through everything the queue holds: only the two playable tracks may appear
  const seen = new Set([a.track])
  for (let i = 0; i < 3; i++) {
    await page.click('.mp-ambience .mp-next')
    for (let j = 0; j < 20; j++) { await sleep(200); a = await ch('ambience'); if (a.time > 0.2) break }
    seen.add(a.track)
  }
  console.log('seen', [...seen])
  for (const t of seen) if (!['Gentle rain', 'Big recording'].includes(t)) fails.push(`bad track ${t}`)
  const big = await page.evaluate(() => window.__lantern.music.channels.ambience.queue.concat([window.__lantern.music.channels.ambience.track]).find(t => t && t.title === 'Big recording'))
  if (big && !big.url.endsWith('/f/transcode.wav')) fails.push('large WAV not played from transcode')
  // Music channel at the same time, with another preset
  await page.selectOption('.mp-music .mp-preset', 'harp')
  await sleep(200)
  await page.click('.mp-music .mp-play')
  let m
  for (let i = 0; i < 30; i++) { await sleep(200); m = await ch('music'); if (m.time > 0.3) break }
  console.log('music', m)
  if (!m.playing || !(m.time > 0.3)) fails.push('music does not play')
  if (m.loop) fails.push('music should not loop')
  a = await ch('ambience')
  if (!a.playing || a.paused) fails.push('ambience stopped when music started')
  const searches = await page.evaluate(() => window.__lantern.state.settings)
  if (searches.bgmMusicPreset !== 'harp') fails.push('preset not saved')
  // Volume
  await page.evaluate(() => window.__lantern.music.setVolume('music', 20))
  await sleep(100)
  const vol = await page.evaluate(() => window.__lantern.music.channels.music.audio.volume)
  if (Math.abs(vol - 0.2) > 0.01) fails.push(`volume ${vol}`)
  // Pause both
  await page.click('.mp-music .mp-play')
  await page.click('.mp-ambience .mp-play')
  await sleep(900)
  m = await ch('music'); a = await ch('ambience')
  if (m.playing || !m.paused || a.playing || !a.paused) fails.push('pause failed')
  const remembered = await page.evaluate(() => window.__lantern.state.settings.bgmPlaying)
  if (remembered.music || remembered.ambience) fails.push('playing state not saved')
  // Own source
  await page.click('.mp-add summary')
  await page.fill('.mp-add-form input[type=url]', 'http://127.0.0.1:18736/f/two.wav')
  await page.fill('.mp-add-form input[type=text]', 'Mein Stream')
  await page.click('.mp-add-form .btn')
  for (let i = 0; i < 30; i++) { await sleep(200); m = await ch('music'); if (m.time > 0.3) break }
  console.log('custom', m)
  if (m.track !== 'Mein Stream' || !(m.time > 0.3)) fails.push('custom source does not play')
  await page.keyboard.press('Escape')
  await sleep(200)
  if (await page.isVisible('#musicpanel')) fails.push('Esc does not close the panel')
  if (fails.length) throw new Error(fails.join('; '))
  console.log('music OK')
}
