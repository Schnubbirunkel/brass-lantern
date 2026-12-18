// Fake Wikimedia Commons API for test/music.mjs: a few tracks, one of them broken,
// one a large WAV that has to be played from its Ogg transcode.
import http from 'node:http'
const PORT = 18736
const base = `http://127.0.0.1:${PORT}`

function wav(seconds, freq) {
  const rate = 8000, n = rate * seconds
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * i / rate) * 3000), 44 + i * 2)
  return b
}
const files = { '/f/one.wav': wav(4, 440), '/f/two.wav': wav(4, 660), '/f/transcode.wav': wav(4, 550) }
export const requests = []

const page = (i, title, file, extra = {}) => ({
  pageid: 100 + i, ns: 6, title: `File:${title}`, index: i,
  videoinfo: [{
    url: `${base}${file}`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(title)}`,
    size: 64000, duration: 120, mime: 'audio/wav',
    extmetadata: {
      ObjectName: { value: title.replace(/\.[a-z]+$/, '') },
      Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Tester">Test &amp; Tester</a>' },
      LicenseShortName: { value: 'CC BY-SA 4.0' },
      LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
    },
    ...extra,
  }],
})

http.createServer((req, res) => {
  const u = new URL(req.url, base)
  if (u.pathname === '/w/api.php') {
    const q = u.searchParams.get('gsrsearch') || ''
    requests.push(q)
    console.log('[commons-mock] search', q, req.headers['user-agent'])
    const pages = [
      page(1, 'Broken file.ogg', '/f/missing.ogg'),
      page(2, 'Gentle rain.wav', '/f/one.wav'),
      page(3, 'Short clip.wav', '/f/two.wav', { duration: 3 }), // too short, filtered out
      page(4, 'Lute piece.mid', '/f/x.mid', { mime: 'audio/midi' }), // MIDI, filtered out
      page(5, 'Big recording.wav', '/f/none.wav', { size: 50e6, derivatives: [{ src: `${base}/f/transcode.wav`, type: 'audio/ogg; codecs="vorbis"' }] }),
    ]
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ batchcomplete: true, query: { pages } }))
  }
  const f = files[u.pathname]
  if (f) {
    res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': f.length, 'accept-ranges': 'none' })
    return res.end(f)
  }
  res.writeHead(404); res.end()
}).listen(PORT, '127.0.0.1')
