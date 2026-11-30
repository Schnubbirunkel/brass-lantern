// Updater: automatic check on start, dialog, download with progress, AppImage replacement.
// Needs: node test/update-mock.mjs; env LANTERN_UPDATE_URL, LANTERN_UPDATE_TEST=1, APPIMAGE=<file>
export default async function ({ page, out, sleep }) {
  const fs = await import('node:fs')
  await page.waitForSelector('.update-dialog', { timeout: 10000 })
  await sleep(400)
  console.log('dialog:', await page.evaluate(() => document.querySelector('#dialog .dlg-head h2').textContent))
  console.log('notes:', await page.evaluate(() => document.querySelector('.update-notes').innerText.replace(/\n/g, ' | ')))
  await page.screenshot({ path: `${out}/update-dialog.png` })
  await page.click('.update-actions .btn.primary')
  await sleep(250)
  await page.screenshot({ path: `${out}/update-progress.png` })
  console.log('during:', await page.evaluate(() => document.querySelector('.update-status').textContent))
  await page.waitForFunction(() => /neu gestartet|restarting/.test(document.querySelector('.update-status').textContent), null, { timeout: 15000 })
  console.log('after:', await page.evaluate(() => document.querySelector('.update-status').textContent))
  const size = fs.statSync(process.env.APPIMAGE).size
  const mode = (fs.statSync(process.env.APPIMAGE).mode & 0o777).toString(8)
  console.log('AppImage replaced:', size === 3 * 1024 * 1024 ? 'yes' : `NO (${size})`, 'mode', mode)
  if (size !== 3 * 1024 * 1024) throw new Error('AppImage was not replaced')
}
