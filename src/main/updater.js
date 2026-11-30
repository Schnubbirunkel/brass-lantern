'use strict'
// Updates from the GitHub releases of Brass Lantern.
//
// check()    – asks GitHub for the latest release and picks the right file for this system
// download() – downloads it with progress
// install()  – installs it (Windows installer, AppImage replacement, macOS app swap) or
//              hands it to the user (portable zip, .deb)

const { app, net, shell } = require('electron')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

const REPO = 'Schnubbirunkel/brass-lantern'
const API = process.env.LANTERN_UPDATE_URL || `https://api.github.com/repos/${REPO}/releases/latest`
const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`
const UA = 'BrassLantern-Updater'

function parseVersion(v) {
  return String(v || '').replace(/^v/, '').split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0)
}

function isNewer(a, b) {
  const x = parseVersion(a), y = parseVersion(b)
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i]
  }
  return false
}

function currentVersion() {
  return process.env.LANTERN_FAKE_VERSION || app.getVersion()
}

// How this copy of Brass Lantern was installed
function installKind() {
  if (process.platform === 'win32') {
    const exe = app.getPath('exe').toLowerCase()
    return exe.includes(`${path.sep}appdata${path.sep}local${path.sep}programs${path.sep}`) ? 'win-installer' : 'win-portable'
  }
  if (process.platform === 'darwin') return 'mac'
  if (process.env.APPIMAGE) return 'appimage'
  return 'deb'
}

function pickAsset(assets, kind) {
  const find = (re) => assets.find(a => re.test(a.name))
  switch (kind) {
    case 'win-installer': return find(/Setup-.*\.exe$/i)
    case 'win-portable': return find(/win.*\.zip$/i)
    case 'mac': return process.arch === 'arm64' ? find(/mac-arm64\.zip$/i) : find(/mac-intel\.zip$/i)
    case 'appimage': return find(/\.AppImage$/i)
    case 'deb': return find(/_amd64\.deb$/i)
  }
  return null
}

async function check() {
  const res = await net.fetch(API, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' } })
  if (!res.ok) throw new Error(`GitHub: HTTP ${res.status}`)
  const rel = await res.json()
  const latest = String(rel.tag_name || '').replace(/^v/, '')
  const kind = installKind()
  const asset = pickAsset(rel.assets || [], kind)
  return {
    current: currentVersion(),
    latest,
    available: isNewer(latest, currentVersion()),
    notes: rel.body || '',
    page: rel.html_url || RELEASES_PAGE,
    kind,
    // Installing over a development checkout makes no sense
    canInstall: !!asset && (app.isPackaged || !!process.env.LANTERN_UPDATE_TEST),
    asset: asset ? { name: asset.name, url: asset.browser_download_url, size: asset.size } : null,
  }
}

async function download(info, onProgress) {
  const dir = path.join(app.getPath('temp'), 'brass-lantern-update')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, info.asset.name)
  const res = await net.fetch(info.asset.url, { headers: { 'User-Agent': UA } })
  if (!res.ok || !res.body) throw new Error(`Download: HTTP ${res.status}`)
  const total = Number(res.headers.get('content-length')) || info.asset.size || 0
  const out = fs.createWriteStream(file + '.part')
  const reader = res.body.getReader()
  let done = 0
  let last = 0
  try {
    for (;;) {
      const { value, done: finished } = await reader.read()
      if (finished) break
      done += value.length
      if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r))
      const now = Date.now()
      if (now - last > 100) { last = now; onProgress && onProgress(done, total) }
    }
  } finally {
    await new Promise(r => out.end(r))
  }
  fs.renameSync(file + '.part', file)
  onProgress && onProgress(done, total)
  return file
}

function detached(cmd, args) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true })
  child.unref()
}

// Returns { action: 'restart' | 'shown' | 'opened', message? }
async function install(info, file) {
  switch (info.kind) {
    case 'win-installer': {
      // Run the installer silently once we have quit, then start the new version
      const exe = app.getPath('exe')
      const script = path.join(path.dirname(file), 'update.cmd')
      fs.writeFileSync(script, [
        '@echo off',
        'timeout /t 2 /nobreak >nul',
        `"${file}" /S`,
        `start "" "${exe}"`,
        '',
      ].join('\r\n'))
      detached('cmd.exe', ['/c', script])
      return { action: 'restart' }
    }
    case 'appimage': {
      const target = process.env.APPIMAGE
      const tmp = target + '.new'
      fs.copyFileSync(file, tmp)
      fs.chmodSync(tmp, 0o755)
      fs.renameSync(tmp, target)
      if (!process.env.LANTERN_UPDATE_TEST) app.relaunch({ execPath: target, args: [] })
      return { action: 'restart' }
    }
    case 'mac': {
      // Unpack next to the download; swap the app bundle after we have quit
      const bundle = path.resolve(app.getPath('exe'), '..', '..', '..')
      const unpack = path.join(path.dirname(file), 'unpacked')
      fs.rmSync(unpack, { recursive: true, force: true })
      await new Promise((resolve, reject) => {
        const p = spawn('ditto', ['-x', '-k', file, unpack])
        p.on('exit', code => (code === 0 ? resolve() : reject(new Error(`ditto: ${code}`))))
        p.on('error', reject)
      })
      const newApp = fs.readdirSync(unpack).find(n => n.endsWith('.app'))
      if (!newApp) throw new Error('Kein Programm im Download gefunden')
      const script = path.join(path.dirname(file), 'update.sh')
      fs.writeFileSync(script, [
        '#!/bin/sh',
        `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done`,
        `rm -rf "${bundle}"`,
        `mv "${path.join(unpack, newApp)}" "${bundle}"`,
        `xattr -cr "${bundle}" 2>/dev/null`,
        `open "${bundle}"`,
        '',
      ].join('\n'))
      fs.chmodSync(script, 0o755)
      detached('/bin/sh', [script])
      return { action: 'restart' }
    }
    case 'deb':
      await shell.openPath(file)
      return { action: 'opened' }
    default:
      shell.showItemInFolder(file)
      return { action: 'shown' }
  }
}

module.exports = { check, download, install, isNewer, RELEASES_PAGE, installKind }
