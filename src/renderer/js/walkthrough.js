// Walkthrough popup: shows a solution file from IFDB in a floating window that can be
// moved and resized. Its size and place, the chosen file and the reading position in
// every file are remembered, so closing and opening it again continues where you were.
import { t as T } from './i18n.js'

const api = window.lantern
const GEOM_KEY = 'walkthrough:geom'
const MIN_W = 260
const MIN_H = 160

function h(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined && text !== null) e.textContent = text
  return e
}

function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v } catch { return fallback }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}

// Walkthrough HTML comes from the web: keep the text and simple markup, drop everything active.
const DROP = 'script, style, link, meta, base, iframe, frame, frameset, object, embed, form, input, button, select, textarea, noscript, svg, math, template'
function sanitize(html, baseUrl) {
  // Chromium checks inline handlers against the CSP while parsing and logs an error for
  // each, so defuse them first. The DOM pass below removes whatever this misses.
  let src = html
  for (let i = 0; i < 20; i++) {
    const next = src.replace(/(<[^>]*\s)on([a-z]+\s*=)/gi, '$1data-x-on$2')
    if (next === src) break
    src = next
  }
  const doc = new DOMParser().parseFromString(src, 'text/html')
  doc.querySelectorAll(DROP).forEach(n => n.remove())
  const frag = document.createDocumentFragment()
  for (const el of doc.body.querySelectorAll('*')) {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase()
      if (n.startsWith('on') || n.startsWith('data-') || n === 'style' || n === 'class' || n === 'srcset' || n === 'bgcolor' || n === 'color' || n === 'background') el.removeAttribute(a.name)
    }
    if (el.tagName === 'FONT') el.removeAttribute('face')
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || ''
      if (href.startsWith('#')) el.dataset.anchor = href.slice(1)
      else {
        try { const u = new URL(href, baseUrl); if (/^https?:$/.test(u.protocol)) el.dataset.external = u.href } catch {}
      }
      el.removeAttribute('href')
      el.setAttribute('role', 'link')
      if (el.hasAttribute('name')) el.id = `wt-${el.getAttribute('name')}`
    }
    if (el.id && !el.id.startsWith('wt-')) el.id = `wt-${el.id}`
    if (el.tagName === 'IMG') {
      try { const u = new URL(el.getAttribute('src') || '', baseUrl); if (u.protocol === 'https:') el.src = u.href; else el.remove() } catch { el.remove() }
    }
  }
  for (const n of [...doc.body.childNodes]) frag.appendChild(document.adoptNode(n))
  return frag
}

export class WalkthroughPopup {
  constructor(opts) {
    this.opts = opts // {toast(msg), onClose()}
    this.el = null
    this.hash = null
    this.title = ''
    this.list = []
    this.index = 0
    this.saveTimer = null
    this.token = 0
  }

  get isOpen() { return !!(this.el && !this.el.classList.contains('hidden')) }

  posKey(hash = this.hash, index = this.index) { return `walkthrough:pos:${hash}:${index}` }

  build() {
    const el = h('div', 'no-steal hidden')
    el.id = 'walkthrough'
    el.setAttribute('role', 'dialog')
    const head = h('div', 'dlg-head wt-head')
    this.heading = h('h2', '', T('Lösung'))
    const close = h('button', 'dlg-close', '✕')
    close.title = T('Schließen (Esc)')
    close.addEventListener('click', () => this.close())
    head.append(this.heading, close)

    const bar = h('div', 'wt-bar')
    this.picker = h('select', 'wt-pick')
    this.picker.title = T('Lösung wählen')
    this.picker.addEventListener('change', () => this.show(Number(this.picker.value)))
    this.smaller = h('button', 'wt-btn', 'A−')
    this.smaller.title = T('Schrift kleiner')
    this.bigger = h('button', 'wt-btn', 'A+')
    this.bigger.title = T('Schrift größer')
    this.smaller.addEventListener('click', () => this.zoom(-1))
    this.bigger.addEventListener('click', () => this.zoom(1))
    this.external = h('button', 'wt-btn', '↗')
    this.external.title = T('Im Browser öffnen')
    this.external.addEventListener('click', () => { const s = this.list[this.index]; if (s) api.openExternal(s.url) })
    bar.append(this.picker, h('span', 'wt-spacer'), this.smaller, this.bigger, this.external)

    this.body = h('div', 'dlg-body wt-body')
    this.body.tabIndex = 0
    this.body.addEventListener('scroll', () => this.rememberPos())
    this.body.addEventListener('click', (e) => {
      const a = e.target.closest('[data-anchor], [data-external]')
      if (!a) return
      e.preventDefault()
      if (a.dataset.external) api.openExternal(a.dataset.external)
      else {
        const t = this.body.querySelector(`#${CSS.escape('wt-' + a.dataset.anchor)}`)
        if (t) this.body.scrollTop = t.offsetTop - this.body.offsetTop
      }
    })

    el.append(head, bar, this.body)
    for (const dir of ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']) {
      const g = h('div', `wt-grip wt-grip-${dir}`)
      g.addEventListener('pointerdown', (e) => this.drag(e, dir))
      el.appendChild(g)
    }
    head.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) this.drag(e, 'move') })
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close() }
    })
    document.body.appendChild(el)
    this.el = el
    window.addEventListener('resize', () => { if (this.isOpen) this.place(this.geom()) })
  }

  geom() {
    const g = load(GEOM_KEY, null)
    if (g && g.w) return g
    const w = Math.min(520, Math.round(window.innerWidth * 0.42))
    const hgt = Math.round(window.innerHeight * 0.7)
    return { x: window.innerWidth - w - 40, y: 70, w, h: hgt, zoom: 0 }
  }

  // Keeps the window on screen (the app window may have become smaller meanwhile)
  place(g) {
    const vw = window.innerWidth, vh = window.innerHeight
    const w = Math.max(MIN_W, Math.min(g.w, vw - 8))
    const hh = Math.max(MIN_H, Math.min(g.h, vh - 8))
    const x = Math.max(4 - w + 80, Math.min(g.x, vw - 80))
    const y = Math.max(0, Math.min(g.y, vh - 40))
    Object.assign(this.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${hh}px` })
    this.el.style.setProperty('--wt-zoom', String(1 + (g.zoom || 0) * 0.1))
    return { x, y, w, h: hh, zoom: g.zoom || 0 }
  }

  drag(e, dir) {
    if (e.button !== 0) return
    e.preventDefault()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const start = this.geom()
    const r = this.el.getBoundingClientRect()
    Object.assign(start, { x: r.left, y: r.top, w: r.width, h: r.height })
    const sx = e.clientX, sy = e.clientY
    const anchor = this.anchor()
    this.el.classList.add('wt-dragging')
    let g = start
    const move = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy
      g = Object.assign({}, start)
      if (dir === 'move') { g.x += dx; g.y += dy } else {
        if (dir.includes('e')) g.w = Math.max(MIN_W, start.w + dx)
        if (dir.includes('s')) g.h = Math.max(MIN_H, start.h + dy)
        if (dir.includes('w')) { g.w = Math.max(MIN_W, start.w - dx); g.x = start.x + start.w - g.w }
        if (dir.includes('n')) { g.h = Math.max(MIN_H, start.h - dy); g.y = start.y + start.h - g.h }
      }
      g = this.place(g)
      if (dir !== 'move') this.restoreAnchor(anchor)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      this.el.classList.remove('wt-dragging')
      save(GEOM_KEY, g)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  zoom(step) {
    const g = this.geom()
    const anchor = this.anchor()
    g.zoom = Math.max(-4, Math.min(10, (g.zoom || 0) + step))
    save(GEOM_KEY, this.place(g))
    this.restoreAnchor(anchor)
  }

  // The reading position as a fraction of the text, so it survives other sizes and zoom
  anchor() {
    const b = this.body
    const max = b.scrollHeight - b.clientHeight
    return max > 0 ? b.scrollTop / max : 0
  }
  restoreAnchor(a) {
    const b = this.body
    b.scrollTop = a * Math.max(0, b.scrollHeight - b.clientHeight)
  }

  rememberPos() {
    if (this.loading || !this.hash) return
    clearTimeout(this.saveTimer)
    const key = this.posKey()
    const a = this.anchor()
    this.saveTimer = setTimeout(() => save(key, a), 150)
  }

  toggle(hash, title) {
    if (this.isOpen && this.hash === hash) this.close()
    else this.open(hash, title)
  }

  async open(hash, title, index) {
    if (!this.el) this.build()
    if (!hash) return
    const token = ++this.token
    const reuse = this.hash === hash && this.list.length && index === undefined && !this.loading
    this.hash = hash
    this.title = title || ''
    this.place(this.geom())
    this.el.classList.remove('hidden')
    if (reuse) {
      this.restoreAnchor(load(this.posKey(), 0))
    } else {
      this.list = []
      this.loading = true
      this.heading.textContent = T('Lösung')
      this.picker.innerHTML = ''
      this.body.replaceChildren(h('div', 'wt-msg', T('Suche Lösungen auf IFDB …')))
      const res = await api.solutions(hash)
      if (token !== this.token) return
      this.loading = false
      if (res.error) { this.message(T('IFDB nicht erreichbar: {msg}', { msg: res.error })); return }
      this.list = res.solutions || []
      if (!this.list.length) { this.message(T('Auf IFDB ist für dieses Spiel keine Lösung hinterlegt.')); return }
      for (const s of this.list) {
        const o = h('option', '', s.title)
        o.value = String(s.index)
        this.picker.appendChild(o)
      }
      this.picker.hidden = this.list.length < 2
      const last = load(`walkthrough:last:${hash}`, 0)
      await this.show(index !== undefined ? index : (this.list[last] ? last : 0))
    }
    if (this.hash === hash && this.isOpen) this.body.focus({ preventScroll: true })
  }

  message(text) {
    this.picker.hidden = true
    this.body.replaceChildren(h('div', 'wt-msg', text))
  }

  async show(index) {
    const hash = this.hash
    const s = this.list[index]
    if (!s) return
    const token = ++this.token
    this.index = index
    this.picker.value = String(index)
    save(`walkthrough:last:${hash}`, index)
    this.heading.textContent = this.title ? T('Lösung – {title}', { title: this.title }) : T('Lösung')
    this.loading = true
    this.body.replaceChildren(h('div', 'wt-msg', s.cached ? T('Lade …') : T('Lade Lösung von IFDB …')))
    const res = await api.loadSolution(hash, index)
    if (token !== this.token) return
    s.cached = !res.error
    this.body.className = 'dlg-body wt-body'
    if (res.error) {
      this.loading = false
      this.message(T('Die Lösung konnte nicht geladen werden: {msg}', { msg: res.error }))
      this.picker.hidden = this.list.length < 2
      return
    }
    if (res.kind === 'text') {
      this.body.classList.add('wt-text')
      const pre = h('pre', 'wt-pre', res.content.replace(/\r\n?/g, '\n'))
      this.body.replaceChildren(pre)
    } else if (res.kind === 'html') {
      this.body.classList.add('wt-html')
      this.body.replaceChildren(sanitize(res.content, res.url))
    } else {
      const box = h('div', 'wt-msg')
      box.appendChild(h('p', '', T('Diese Lösung ist keine Textdatei und kann hier nicht angezeigt werden.')))
      const b = h('button', 'btn primary', T('Mit Standardprogramm öffnen'))
      b.addEventListener('click', () => api.openSolutionFile(hash, index))
      box.appendChild(b)
      this.body.replaceChildren(box)
    }
    // wait for layout, then go back to where the reader was
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    if (token !== this.token) return
    this.restoreAnchor(load(this.posKey(hash, index), 0))
    this.loading = false
  }

  close() {
    if (!this.el || !this.isOpen) return
    if (!this.loading && this.hash) save(this.posKey(), this.anchor())
    clearTimeout(this.saveTimer)
    this.el.classList.add('hidden')
    if (this.opts.onClose) this.opts.onClose()
  }
}
