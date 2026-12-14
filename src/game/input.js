import { createTouch } from './touch.js'

// Keyboard, mouse (pointer lock), touch and standard gamepad, read once per fixed
// tick in the shape the motor expects. The edge-counting button is swing's
// (MIT): a tap between two ticks still gets one full tick.

function button() {
  const sources = new Set()
  let value = false, edges = 0
  return {
    set(source, on) {
      const before = sources.size > 0
      if (on) sources.add(source)
      else sources.delete(source)
      if (before !== (sources.size > 0)) edges++
    },
    tick() {
      if (edges) { edges--; value = !value }
      return value
    },
    get value() { return value },
    get held() { return sources.size > 0 },
    reset() { sources.clear(); value = false; edges = 0 }
  }
}

const ACTIONS = { KeyE: 'grip', Space: 'jump', KeyQ: 'dive', ControlLeft: 'dive', ControlRight: 'dive', KeyF: 'boost', ShiftLeft: 'run', ShiftRight: 'run' }
const MOVES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
const COMMANDS = { Escape: 'pause', KeyP: 'pause', KeyR: 'reset', KeyM: 'mute', KeyH: 'hide', KeyT: 'race', Tab: 'map', KeyL: 'look' }

export function createInput(canvas, handlers = {}) {
  const keys = new Set()
  const jump = button(), grip = button(), dive = button(), run = button(), boost = button()
  const held = { jump, grip, dive, run, boost }
  let dx = 0, dy = 0, zoom = 0, locked = false, paused = false, lastGrip = false
  let pad = { x: 0, y: 0, dx: 0, dy: 0, zoom: 0, connected: false }
  let device = 'keys'
  const sens = { x: .0026, y: .00225, k: 1, invert: 1 }

  function command(name) { handlers[name]?.() }

  function key(e) {
    const { code } = e
    const typing = e.target?.matches?.('input, textarea, select')
    if (typing) return
    if (e.type === 'keyup') {
      keys.delete(code)
      held[ACTIONS[code]]?.set(code, false)
      return
    }
    if (COMMANDS[code]) {
      e.preventDefault()
      if (!e.repeat) command(COMMANDS[code])
      return
    }
    if (paused) return
    if (ACTIONS[code] || MOVES.has(code)) {
      e.preventDefault()
      device = 'keys'
      if (e.repeat) return
      if (ACTIONS[code]) held[ACTIONS[code]].set(code, true)
      else keys.add(code)
    }
  }
  addEventListener('keydown', key)
  addEventListener('keyup', key, { capture: true })
  const clear = () => { keys.clear(); for (const b of Object.values(held)) b.reset() }
  addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)

  // Mouse: click to capture; left button swings, right button boosts.
  canvas.addEventListener('mousedown', e => {
    if (paused) return
    if (!locked) {
      canvas.requestPointerLock?.()?.catch?.(() => {})
      return
    }
    device = 'keys'
    if (e.button === 0) grip.set('mouse0', true)
    if (e.button === 2) boost.set('mouse2', true)
  })
  addEventListener('mouseup', e => {
    if (e.button === 0) grip.set('mouse0', false)
    if (e.button === 2) boost.set('mouse2', false)
  })
  canvas.addEventListener('contextmenu', e => e.preventDefault())
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas
    if (!locked) { grip.set('mouse0', false); boost.set('mouse2', false) }
    handlers.lock?.(locked)
  })
  addEventListener('mousemove', e => {
    if (!locked || paused) return
    if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return
    dx -= e.movementX * sens.x * sens.k
    dy += e.movementY * sens.y * sens.k * sens.invert
  })
  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
    zoom += Math.max(-2, Math.min(2, pixels * .0075))
  }, { passive: false })

  const touch = createTouch(canvas, held, (x, y) => { dx += x; dy += y })

  // Gamepad: standard mapping.
  let padButtons = []
  function pollPad() {
    const pads = navigator.getGamepads?.() || []
    const g = [...pads].find(p => p && p.mapping === 'standard' && p.axes.length >= 4)
    pad.connected = !!g
    if (!g) { pad.x = pad.y = pad.dx = pad.dy = pad.zoom = 0; return }
    const dead = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84
    const [ax, ay, ux, uy] = g.axes.map(dead)
    pad.x = ax; pad.y = -ay
    pad.dx = -ux * 2.75 * Math.abs(ux)
    pad.dy = uy * 1.6 * Math.abs(uy)
    const b = i => !!g.buttons[i]?.pressed || (g.buttons[i]?.value ?? 0) > .4
    const now = [b(0), b(7), b(1), b(6), b(2), b(4), b(5), b(9), b(8), b(3)]
    if (now.some(Boolean) || Math.hypot(ax, ay, ux, uy) > .2) device = 'pad'
    const names = ['jump', 'grip', 'dive', 'run', 'boost']
    names.forEach((n, i) => { if (now[i] !== padButtons[i]) held[n].set('pad', now[i]) })
    pad.zoom = (+now[5] - +now[6]) * 4
    if (now[7] && !padButtons[7]) command('pause')
    if (now[8] && !padButtons[8]) command('reset')
    if (now[9] && !padButtons[9]) command('race')
    padButtons = now
  }

  function read() {
    pollPad()
    const right = keys.has('KeyD'), left = keys.has('KeyA'), fwd = keys.has('KeyW'), back = keys.has('KeyS')
    const steering = right || left || fwd || back
    let x = steering ? right - left : pad.x + touch.x, y = steering ? fwd - back : pad.y + touch.y
    const length = Math.max(1, Math.hypot(x, y))
    const wasJump = jump.value, wasGrip = grip.value, wasBoost = boost.value
    const swing = grip.tick(), plunge = dive.tick(), hop = jump.tick(), sprint = run.tick(), burst = boost.tick()
    const out = {
      x: x / length, y: y / length,
      walk: keys.has('KeyC'),
      run: sprint,
      jump: hop, jumpDown: hop && !wasJump,
      grip: swing, gripDown: swing && !wasGrip, gripUp: !swing && wasGrip,
      dive: plunge && !swing,
      glide: sprint,
      boostDown: burst && !wasBoost,
      whip: 0, aim: false, locked
    }
    lastGrip = swing
    return out
  }

  function look(dt = 1 / 60) {
    const out = {
      dx: dx + ((keys.has('ArrowLeft') - keys.has('ArrowRight')) * 2.35 + pad.dx) * dt,
      dy: dy + ((keys.has('ArrowDown') - keys.has('ArrowUp')) * 1.38 + pad.dy) * dt,
      zoom: zoom + pad.zoom * dt,
      locked
    }
    dx = dy = zoom = 0
    return out
  }

  // Test hook: hold or release an action or a movement key by code.
  function press(code, on = true) {
    if (ACTIONS[code]) held[ACTIONS[code]].set('debug:' + code, on)
    else if (on) keys.add(code)
    else keys.delete(code)
  }

  return {
    read, look, clear, press,
    configure({ sens: k = 1, invert = false } = {}) { sens.k = k; sens.invert = invert ? -1 : 1 },
    set paused(v) { paused = v; if (v) clear() },
    get locked() { return locked },
    get device() { return touch.active ? 'touch' : device },
    get touch() { return touch.active },
    unlock() { if (document.pointerLockElement) document.exitPointerLock() },
    lock() { canvas.requestPointerLock?.()?.catch?.(() => {}) }
  }
}
