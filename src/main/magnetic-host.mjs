// Magnetic Scrolls games: drives magnetic-worker.mjs and speaks the GlkOte JSON protocol
// with the renderer, like the emglken interpreters do. Windows: status bar (grid),
// picture (graphics, only while the game shows one) and the story text (buffer).

import fs from 'node:fs'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'

const STATUS = 1
const TEXT = 2
const PICTURE = 3

// Companion files (pictures .gfx, hints .hnt) in the game's folder: same name in any letter
// case; otherwise a name that starts like the game's ("pawn.mag" + "pawn-amiga.gfx",
// "ccorrup.mag" + "corrupt.gfx"), or the only such file in the folder.
function companion(file, ext) {
  const dir = path.dirname(file)
  const base = path.basename(file, path.extname(file)).toLowerCase()
  let names = []
  try { names = fs.readdirSync(dir) } catch { return '' }
  const cands = names.filter(n => n.toLowerCase().endsWith(ext))
  const stem = (n) => n.slice(0, -ext.length).toLowerCase()
  const hit = cands.find(n => stem(n) === base)
    || cands.find(n => stem(n).startsWith(base) || base.startsWith(stem(n)))
    || cands.find(n => { const a = stem(n).replace(/^c(?=[a-z]{4})/, ''), b = base.replace(/^c(?=[a-z]{4})/, ''); return a.slice(0, 4) === b.slice(0, 4) })
    || (cands.length === 1 ? cands[0] : null)
  return hit ? path.join(dir, hit) : ''
}

function magic(file) {
  try {
    const fd = fs.openSync(file, 'r')
    const b = Buffer.alloc(4)
    fs.readSync(fd, b, 0, 4, 0)
    fs.closeSync(fd)
    return b.toString('latin1').replace(/[^\x20-\x7e]/g, '?')
  } catch { return '' }
}

// The interpreter upper-cases the status bar ("WEST OF HOUSE"); show it like a room heading
const SMALL = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'by', 'and', 'or', 'for', 'from', 'with', 'into'])
function titleCase(s) {
  if (/[a-z]/.test(s)) return s
  return s.toLowerCase().replace(/[a-z][a-z']*/g, (w, i) => (i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
}

// Hint tree from the interpreter (see glue.c): [{id, topic, parent, items: [text], links: [id]}]
function parseHints(text) {
  const blocks = []
  let b = null
  for (const line of text.split('\n')) {
    if (line[0] === 'B') {
      const [id, type, parent] = line.slice(1).split('\t').map(Number)
      b = { id, topic: type === 1, parent, items: [], links: [] }
      blocks.push(b)
    } else if (b && line[0] === 'E') b.items.push(line.slice(1).trim())
    else if (b && line[0] === 'L') b.links.push(Number(line.slice(1)))
  }
  return blocks
}

export function runMagnetic({ wasmFile, storyPath, post, log }) {
  const shared = new SharedArrayBuffer(16 + 70000)
  const ctrl = new Int32Array(shared, 0, 4)
  const data = new Uint8Array(shared, 16)
  const gfx = companion(storyPath, '.gfx')
  const hnt = companion(storyPath, '.hnt')
  const snd = companion(storyPath, '.snd')
  log && log(`Magnetic: game ${storyPath}, pictures ${gfx || '(none)'}, hints ${hnt || '(none)'}, music ${snd || '(none)'}`)
  const worker = new Worker(fileURLToPath(new URL('./magnetic-worker.mjs', import.meta.url)), {
    workerData: { wasmFile, game: storyPath, gfx, hnt, snd, shared },
  })
  let picFails = 0
  // Magnetic Windows games (Wonderland, the Collection) start with pictures off; like the
  // Windows version of Magnetic, "graphics on" is entered for the player at the first prompt
  let autoGraphics = false

  let gen = 0
  let metrics = null
  let started = false
  let content = [] // pending buffer paragraphs
  let lineStart = true
  let status = { left: '', right: '' }
  let statusDirty = true
  let hasStatus = false
  let picture = null // {url, w, h}
  let pictureDirty = false
  let layoutDirty = true
  let lineGen = 0
  let wantLine = false
  let special = null // {kind:'save'|'load', ...}
  let finished = false
  let music // undefined: unchanged, null: stop, {midi, tempo}: play
  let hints = null

  function answer(result, bytes) {
    if (bytes) data.set(bytes.subarray(0, data.length))
    Atomics.store(ctrl, 1, bytes ? Math.min(bytes.length, data.length) : 0)
    Atomics.store(ctrl, 2, result)
    Atomics.store(ctrl, 0, 1)
    Atomics.notify(ctrl, 0)
  }

  // lineStart: the next text begins a new paragraph (the last one ended with a newline).
  // cur: the paragraph being written, so a finished line can still be restyled before sending.
  let cur = null
  function addText(text) {
    const parts = text.replace(/\r/g, '').split('\n')
    parts.forEach((seg, i) => {
      if (i > 0) closeLine()
      if (i === 0 && !lineStart) {
        if (seg) {
          const par = { append: true, content: [{ style: 'normal', text: seg }] }
          content.push(par)
          if (cur) cur.pars.push(par)
          if (cur) cur.text += seg
        }
        return
      }
      if (i === parts.length - 1 && !seg) { lineStart = true; return }
      const par = seg ? { content: [{ style: 'normal', text: seg }] } : {}
      content.push(par)
      cur = { pars: [par], text: seg }
      lineStart = false
    })
  }

  // Room names are printed on a line of their own with a trailing space ("River Bank ").
  // Show them as headings, which also lets the automap find rooms in games without a
  // status bar (Magnetic Windows).
  function closeLine() {
    const c = cur
    cur = null
    if (!c || !c.pars.every(p => content.includes(p))) return
    const t = c.text
    if (!/^[A-Z0-9][^.!?:;,"]{0,38}[^.!?:;,"\s] $/.test(t)) return
    const words = t.trim().split(/\s+/)
    if (!words.every(w => /^[A-Z0-9(']/.test(w) || SMALL.has(w))) return
    for (const p of c.pars) for (const r of p.content || []) r.style = 'subheader'
  }

  // ---------- layout ----------

  function layout() {
    const m = metrics
    const gridH = m.gridcharheight + 2 * m.gridmarginy
    const gw = Math.max(10, Math.floor((m.width - 2 * m.gridmarginx) / m.gridcharwidth))
    // Magnetic Windows games have no status bar
    const wins = hasStatus ? [{ id: STATUS, type: 'grid', rock: 0, left: 0, top: 0, width: m.width, height: gridH, gridwidth: gw, gridheight: 1 }] : []
    let top = hasStatus ? gridH + (m.inspacingy || 0) : 0
    if (picture) {
      const availW = m.width - 2 * m.graphicsmarginx
      const maxH = Math.max(80, Math.round(m.height * 0.45))
      const scale = Math.min(availW / picture.w, maxH / picture.h, 4)
      const ph = Math.max(1, Math.round(picture.h * scale)) + 2 * m.graphicsmarginy
      wins.push({ id: PICTURE, type: 'graphics', rock: 0, left: 0, top, width: m.width, height: ph, graphwidth: m.width - 2 * m.graphicsmarginx, graphheight: ph - 2 * m.graphicsmarginy })
      picture.scale = scale
      top += ph + (m.inspacingy || 0)
    }
    wins.push({ id: TEXT, type: 'buffer', rock: 0, left: 0, top, width: m.width, height: Math.max(0, m.height - top) })
    return { wins, gw }
  }

  function send() {
    if (!metrics || !started) return
    const upd = { type: 'update', gen: ++gen }
    const { wins, gw } = layout()
    if (layoutDirty) { upd.windows = wins; statusDirty = true; pictureDirty = !!picture }
    const out = []
    if (statusDirty && hasStatus) {
      const left = ` ${status.left}`
      const right = status.right ? `${status.right} ` : ''
      const pad = Math.max(2, gw - left.length - right.length)
      out.push({ id: STATUS, lines: [{ line: 0, content: [{ style: 'normal', text: (left + ' '.repeat(pad) + right).slice(0, Math.max(gw, left.length)) }] }] })
    }
    if (pictureDirty && picture) {
      const g = wins.find(w => w.id === PICTURE)
      const w = Math.round(picture.w * picture.scale)
      const h = Math.round(picture.h * picture.scale)
      out.push({ id: PICTURE, draw: [
        { special: 'clear' },
        { special: 'image', url: picture.url, pixelated: true, x: Math.max(0, Math.round((g.graphwidth - w) / 2)), y: 0, width: w, height: h },
      ] })
    }
    if (content.length) out.push({ id: TEXT, text: content })
    if (out.length) upd.content = out
    if (wantLine && !special) upd.input = [{ id: TEXT, gen: lineGen, type: 'line', maxlen: 255 }]
    else upd.input = []
    if (special && !special.asked) {
      special.asked = true
      upd.specialinput = { type: 'fileref_prompt', filemode: special.kind === 'save' ? 'write' : 'read', filetype: 'save', gameid: path.basename(storyPath) }
    }
    // Brass Lantern extensions to the GlkOte protocol
    if (music !== undefined) { upd.music = music; music = undefined }
    if (hints) { upd.hints = hints; hints = null }
    if (finished) upd.disable = true
    content = []
    statusDirty = false
    pictureDirty = false
    layoutDirty = false
    post({ kind: 'update', data: upd })
  }

  worker.on('message', (m) => {
    switch (m.t) {
      case 'out': addText(m.text); break
      case 'status': if (!hasStatus) layoutDirty = true; hasStatus = true; status = { left: titleCase(m.left), right: titleCase(m.right) }; statusDirty = true; break
      case 'pic':
        if (m.hide) {
          if (picture) { picture = null; layoutDirty = true }
        } else {
          const url = `data:image/png;base64,${Buffer.from(m.png).toString('base64')}`
          if (!picture || picture.w !== m.w || picture.h !== m.h) layoutDirty = true
          picture = { url, w: m.w, h: m.h }
          pictureDirty = true
          // animation frames arrive while the game waits for input
          if (wantLine) send()
        }
        break
      case 'getline':
        if (autoGraphics) {
          autoGraphics = false
          content.push({ append: true, content: [{ style: 'input', text: 'graphics on' }] })
          lineStart = true
          answer(0, Buffer.from('graphics on', 'latin1'))
          break
        }
        wantLine = true
        lineGen = gen + 1
        send()
        break
      case 'save': special = { kind: 'save', data: Buffer.from(m.data) }; send(); break
      case 'load': special = { kind: 'load', size: m.size }; send(); break
      case 'music':
        music = m.midi ? { midi: Buffer.from(m.midi).toString('base64'), tempo: m.tempo } : null
        if (wantLine) send()
        break
      case 'hints':
        hints = parseHints(m.text)
        if (wantLine) send()
        break
      case 'info':
        autoGraphics = !!(gfx && m.gfxLoaded && m.version === 4)
        if (!gfx) {
          post({ kind: 'notice', key: 'Keine Bilder: Neben {file} liegt keine .gfx-Datei. Lege die Grafikdatei des Spiels mit gleichem Namen in denselben Ordner.', vars: { file: path.basename(storyPath) } })
        } else if (!m.gfxLoaded) {
          const mg = magic(gfx)
          log && log(`Magnetic: picture file ${gfx} not accepted (header ${mg})`, true)
          post({ kind: 'notice', key: 'Keine Bilder: {gfx} passt nicht zu diesem Spiel oder hat ein unbekanntes Format (Kennung „{magic}“, erwartet „MaPi“ bzw. „MaP2“).', vars: { gfx: path.basename(gfx), magic: mg } })
        }
        break
      case 'picfail':
        if (gfx && ++picFails === 1) log && log(`Magnetic: picture ${m.num} could not be extracted`, true)
        break
      case 'fatal':
        addText(`\n[${m.text}]\n`)
        log && log(m.text, true)
        break
      case 'exit':
        finished = true
        wantLine = false
        send()
        post({ kind: 'exit', error: m.code && m.code !== 0 ? 'Magnetic: exit code ' + m.code : null, log: '' })
        setTimeout(() => process.exit(0), 50)
        break
    }
  })
  worker.on('error', (err) => {
    post({ kind: 'exit', error: String(err.stack || err), log: '' })
    setTimeout(() => process.exit(0), 50)
  })

  return {
    event(ev) {
      switch (ev.type) {
        case 'init':
          metrics = ev.metrics
          started = true
          layoutDirty = true
          send()
          break
        case 'arrange':
          metrics = ev.metrics
          layoutDirty = true
          send()
          break
        case 'refresh':
        case 'redraw':
          layoutDirty = true
          send()
          break
        case 'line': {
          if (!wantLine) return
          wantLine = false
          const text = String(ev.value || '')
          content.push({ append: true, content: [{ style: 'input', text }] })
          lineStart = true
          const bytes = Buffer.from(text, 'latin1')
          answer(0, bytes)
          break
        }
        case 'specialresponse': {
          const sp = special
          special = null
          if (!sp) return
          let file = ev.value
          if (file && typeof file === 'object') file = file.filename
          if (sp.kind === 'save') {
            let ok = 1
            if (file) {
              try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, sp.data); ok = 0 } catch (e) { log && log(String(e), true) }
            }
            answer(ok)
          } else {
            let bytes = null
            try { if (file) bytes = fs.readFileSync(file) } catch (e) { log && log(String(e), true) }
            if (bytes && bytes.length === sp.size) answer(0, bytes)
            else answer(1)
          }
          if (wantLine) send()
          break
        }
      }
    },
    stop() {
      answer(-1)
      worker.terminate()
    },
  }
}
