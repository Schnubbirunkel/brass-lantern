// Smooth typing: a caret that glides to its new position instead of jumping,
// like the animated text cursor in recent Microsoft Word versions.
// The native caret is made transparent and an overlay caret follows the
// selection of the <input>. Only the visual changes; the input stays native.

import { animationsOn } from './mapview.js'

const measureCtx = document.createElement('canvas').getContext('2d')

function textWidth(text, cs) {
  measureCtx.font = cs.font
  try { measureCtx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing } catch { /* older Chromium */ }
  return measureCtx.measureText(text).width
}

export function smoothInput(input, getSettings) {
  const wrap = document.createElement('span')
  wrap.className = 'smooth-input'
  wrap.appendChild(input)
  const caret = document.createElement('span')
  caret.className = 'smooth-caret'
  caret.setAttribute('aria-hidden', 'true')
  wrap.appendChild(caret)

  let last = ''
  let raf = 0
  let typingTimer = 0
  let first = true

  const enabled = () => animationsOn(getSettings && getSettings())

  const update = () => {
    raf = 0
    if (!enabled()) { wrap.classList.remove('active'); return }
    wrap.classList.add('active')
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? start
    const cs = getComputedStyle(input)
    const shape = (cs.caretShape || 'auto')
    const key = `${input.value}|${start}|${end}|${input.scrollLeft}|${cs.font}|${shape}|${input.clientWidth}`
    if (key === last) return
    last = key
    caret.classList.toggle('hidden', start !== end)
    const x = textWidth(input.value.slice(0, start), cs) - input.scrollLeft
    const cw = textWidth(input.value[start] || ' ', cs) || textWidth('0', cs)
    caret.dataset.shape = shape === 'underscore' || shape === 'block' ? shape : 'bar'
    if (shape === 'underscore' || shape === 'block') caret.style.width = `${Math.max(4, cw)}px`
    else caret.style.width = ''
    const clamped = Math.max(0, Math.min(x, input.clientWidth - 1))
    if (first) {
      // no glide when the caret first appears
      caret.style.transition = 'none'
      caret.style.transform = `translate3d(${clamped}px, 0, 0)`
      void caret.offsetWidth
      caret.style.transition = ''
      first = false
    } else caret.style.transform = `translate3d(${clamped}px, 0, 0)`
  }

  const schedule = () => { if (!raf) raf = requestAnimationFrame(update) }
  const typing = () => {
    // solid while typing, blinking again shortly after
    wrap.classList.add('typing')
    clearTimeout(typingTimer)
    typingTimer = setTimeout(() => wrap.classList.remove('typing'), 550)
    schedule()
  }

  input.addEventListener('input', typing)
  input.addEventListener('keydown', typing)
  input.addEventListener('keyup', schedule)
  input.addEventListener('mousedown', () => requestAnimationFrame(schedule))
  input.addEventListener('mouseup', schedule)
  input.addEventListener('select', schedule)
  input.addEventListener('scroll', schedule)
  input.addEventListener('focus', () => { wrap.classList.add('focused'); first = true; last = ''; schedule() })
  input.addEventListener('blur', () => wrap.classList.remove('focused'))
  const onSel = () => { if (document.activeElement === input) schedule() }
  document.addEventListener('selectionchange', onSel)
  const ro = new ResizeObserver(() => { last = ''; schedule() })
  ro.observe(wrap)
  // values set from code (history, completion, menus) don't fire events
  let seen = false
  const poll = setInterval(() => {
    if (!wrap.isConnected) {
      if (!seen) return
      clearInterval(poll)
      document.removeEventListener('selectionchange', onSel)
      ro.disconnect()
      return
    }
    seen = true
    if (document.activeElement === input) schedule()
  }, 120)
  schedule()
  return wrap
}
