// Touch: a floating stick on the left, look by dragging on the right, and
// hold buttons for the line, the wings, the dive, a jump and the jets.

const BUTTONS = [
  { name: 'grip', label: 'SWING', cls: 'big' },
  { name: 'jump', label: 'JUMP' },
  { name: 'run', label: 'GLIDE' },
  { name: 'dive', label: 'DIVE' },
  { name: 'boost', label: 'JET' }
]

export function createTouch(canvas, held, onLook) {
  const coarse = matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window
  const state = { x: 0, y: 0, active: coarse }
  if (!coarse) return state
  document.body.classList.add('touch')
  const root = document.createElement('div')
  root.className = 'touch-ui'
  root.innerHTML = '<div class="stick"><i></i></div>' + BUTTONS.map(b => `<button type="button" data-name="${b.name}" class="${b.cls || ''}">${b.label}</button>`).join('')
  document.body.appendChild(root)
  const stick = root.querySelector('.stick'), knob = stick.querySelector('i')

  let stickId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0
  const R = 56
  canvas.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * .45 && stickId === null) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY
        stick.style.transform = `translate(${sx - 70}px, ${sy - 70}px)`
        stick.classList.add('on')
      } else if (lookId === null) {
        lookId = t.identifier; lx = t.clientX; ly = t.clientY
      }
    }
    e.preventDefault()
  }, { passive: false })
  canvas.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy
        const len = Math.hypot(dx, dy)
        if (len > R) { dx *= R / len; dy *= R / len }
        state.x = dx / R; state.y = -dy / R
        knob.style.transform = `translate(${dx}px, ${dy}px)`
      } else if (t.identifier === lookId) {
        onLook(-(t.clientX - lx) * .007, (t.clientY - ly) * .006)
        lx = t.clientX; ly = t.clientY
      }
    }
    e.preventDefault()
  }, { passive: false })
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        stickId = null; state.x = state.y = 0
        knob.style.transform = ''
        stick.classList.remove('on')
      }
      if (t.identifier === lookId) lookId = null
    }
  }
  canvas.addEventListener('touchend', end)
  canvas.addEventListener('touchcancel', end)

  for (const b of root.querySelectorAll('button')) {
    const name = b.dataset.name
    const on = e => { e.preventDefault(); held[name].set('touch', true); b.classList.add('down') }
    const off = e => { e.preventDefault(); held[name].set('touch', false); b.classList.remove('down') }
    b.addEventListener('touchstart', on, { passive: false })
    b.addEventListener('touchend', off, { passive: false })
    b.addEventListener('touchcancel', off, { passive: false })
  }
  return state
}
