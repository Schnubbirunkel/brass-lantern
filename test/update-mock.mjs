// Fake GitHub releases API for test/update.mjs
import http from 'node:http'
const PORT = 18735
const base = `http://127.0.0.1:${PORT}`
const payload = Buffer.alloc(3 * 1024 * 1024, 7)
const body = `## Brass Lantern 9.9.9 – Test

**Deutsch**
- **Neue Funktion:** Ein Test für den Updater.
- Zweiter Punkt mit \`Code\`.

**English**
- **New feature:** a test for the updater.
- Second point with \`code\`.

| System | Datei |
|---|---|
| Linux | x |
`
http.createServer((req, res) => {
  if (req.url.startsWith('/releases/latest')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ tag_name: 'v9.9.9', html_url: 'https://example.invalid/r', body, assets: [
      { name: 'BrassLantern-9.9.9-linux-x64.AppImage', size: payload.length, browser_download_url: `${base}/dl/app.AppImage` },
      { name: 'brass-lantern_9.9.9_amd64.deb', size: 10, browser_download_url: `${base}/dl/app.deb` },
    ] }))
  }
  if (req.url.startsWith('/dl/')) {
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': payload.length })
    // send slowly so the progress bar has something to show
    let i = 0
    const step = () => { if (i >= payload.length) return res.end(); res.write(payload.subarray(i, i + 262144)); i += 262144; setTimeout(step, 30) }
    return step()
  }
  res.writeHead(404); res.end()
}).listen(PORT, () => console.log('update mock on', base))
