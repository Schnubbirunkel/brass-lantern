// Update dialog: shows a new release with its notes, downloads and installs it.
import { t as T, getLang } from './i18n.js'

const api = window.lantern

function h(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined && text !== null) e.textContent = text
  return e
}

// Release notes are written German first, then English ("**Deutsch**" / "**English**").
// Show the part in the interface language and render the little Markdown they use.
function notesElement(md) {
  let text = String(md || '').replace(/\r/g, '')
  const de = text.indexOf('**Deutsch**'), en = text.indexOf('**English**')
  if (de >= 0 && en > de) text = getLang() === 'de' ? text.slice(de + 11, en) : text.slice(en + 11)
  const box = h('div', 'update-notes')
  let list = null
  const inline = (el, s) => {
    // **bold** and `code`; everything else as text
    for (const part of s.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
      if (!part) continue
      if (part.startsWith('**')) el.appendChild(h('strong', '', part.slice(2, -2)))
      else if (part.startsWith('`')) el.appendChild(h('code', '', part.slice(1, -1)))
      else el.append(part)
    }
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('|') || line.startsWith('<') || /^Windows SmartScreen|^macOS:/.test(line)) { list = null; continue }
    if (line.startsWith('#')) { list = null; inline(box.appendChild(h('h4')), line.replace(/^#+\s*/, '')); continue }
    if (/^[-*] /.test(line)) {
      if (!list) list = box.appendChild(h('ul'))
      inline(list.appendChild(h('li')), line.slice(2))
      continue
    }
    list = null
    // "a · b · c" summaries become a list
    if (line.includes(' · ')) {
      const ul = box.appendChild(h('ul'))
      for (const item of line.split(' · ')) inline(ul.appendChild(h('li')), item)
      continue
    }
    inline(box.appendChild(h('p')), line)
  }
  return box
}

export class Updater {
  constructor(opts) {
    this.opts = opts // {openDialog, closeDialog, toast}
    api.on('update:available', (info) => this.show(info, false))
    api.on('update:progress', (p) => this.progress(p))
  }

  async check() {
    this.opts.toast(T('Suche nach Updates …'), 1500)
    const info = await api.checkUpdate()
    if (info.error) return this.opts.toast(T('Update-Prüfung fehlgeschlagen: {msg}', { msg: info.error }), 6000)
    if (!info.available) return this.opts.toast(T('Brass Lantern ist auf dem neuesten Stand ({v}).', { v: info.current }), 4000)
    this.show(info, true)
  }

  show(info, manual) {
    this.info = info
    const body = h('div', 'update-dialog')
    body.appendChild(h('p', 'update-versions', T('Installiert: {a} · Neu: {b}', { a: info.current, b: info.latest })))
    body.appendChild(notesElement(info.notes))
    this.bar = h('div', 'update-progress hidden')
    this.bar.appendChild(h('div', 'update-progress-fill'))
    this.status = h('p', 'update-status')
    body.append(this.bar, this.status)
    const actions = h('div', 'update-actions')
    if (info.canInstall) {
      const go = h('button', 'btn primary', T('Jetzt aktualisieren'))
      go.addEventListener('click', () => this.install(go, actions))
      actions.appendChild(go)
    }
    const page = h('button', 'btn', T('Release-Seite öffnen'))
    page.addEventListener('click', () => api.openExternal(info.page))
    actions.appendChild(page)
    const later = h('button', 'btn', T('Später'))
    later.addEventListener('click', () => this.opts.closeDialog())
    actions.appendChild(later)
    if (!manual) {
      const skip = h('button', 'btn', T('Diese Version überspringen'))
      skip.addEventListener('click', () => { api.skipUpdate(info.latest); this.opts.closeDialog() })
      actions.appendChild(skip)
    }
    body.appendChild(actions)
    this.opts.openDialog(T('Brass Lantern {v} ist verfügbar', { v: info.latest }), body)
  }

  progress({ done, total }) {
    if (!this.bar) return
    this.bar.classList.remove('hidden')
    const pct = total ? Math.min(100, Math.round(done / total * 100)) : 0
    this.bar.firstChild.style.width = `${pct}%`
    this.status.textContent = total ? T('Lade herunter … {p} % ({mb} MB)', { p: pct, mb: (total / 1048576).toFixed(0) }) : T('Lade herunter …')
  }

  async install(button, actions) {
    for (const b of actions.querySelectorAll('button')) b.disabled = true
    this.status.textContent = T('Lade herunter …')
    const r = await api.installUpdate()
    if (r.error) {
      for (const b of actions.querySelectorAll('button')) b.disabled = false
      this.status.textContent = T('Das Update ist fehlgeschlagen: {msg}', { msg: r.error })
      return
    }
    this.status.textContent = {
      restart: T('Fertig – Brass Lantern wird neu gestartet …'),
      opened: T('Das Paket wurde in der Softwareinstallation geöffnet. Nach der Installation Brass Lantern neu starten.'),
      shown: T('Die neue Version liegt im geöffneten Ordner. Entpacke sie anstelle der alten.'),
    }[r.action] || ''
    if (r.action !== 'restart') for (const b of actions.querySelectorAll('button')) b.disabled = false
  }
}
