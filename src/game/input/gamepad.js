// Bits follow the browser's standard gamepad button order.
const A=1, B=2, X=4, Y=8, LB=1<<4, RB=1<<5, LT=1<<6, RT=1<<7, VIEW=1<<8, MENU=1<<9, RS=1<<11
const UP=1<<12, DOWN=1<<13, LEFT=1<<14, RIGHT=1<<15

// There is no polling until the browser reports a recognised standard pad.
// Keep the menu responsive even when the simulation is paused.
export function gamepad(on, state, held, ui, invoke) {
  let index, frame, previous = 0, blocked = 0
  let lastMode = '', lastMove = null
  const pad = {x:0,y:0,run:false,dx:0,dy:0,zoom:0,reset,dispose:disconnect,rumble,feel}

  function rumble(strong = 0, weak = 0, duration = 60) {
    if (index === undefined || ui.device !== 'gamepad') return
    const g = navigator.getGamepads?.()[index]
    const act = g?.connected && g.vibrationActuator
    if (!act?.playEffect) return
    try {
      act.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        weakMagnitude: Math.max(0, Math.min(1, weak)),
        strongMagnitude: Math.max(0, Math.min(1, strong))
      })?.catch?.(() => {})
    } catch {}
  }

  function feel(action) {
    if (!action) return
    const { mode, move, impact } = action
    if (move !== lastMove) {
      if (move === 'corner') rumble(.45, .55, 95)
      else if (move === 'launch') rumble(.3, .5, 70)
      else if (move === 'zip' || move === 'point') rumble(.18, .45, 55)
    }
    if (mode !== lastMode) {
      if (mode === 'swing') rumble(.18, .45, 55)
      else if (mode === 'land' && impact > 8) {
        const k = Math.min(1, (impact - 8) / 22)
        rumble(.25 + .55 * k, .15 + .3 * k, 75)
      }
    }
    lastMode = mode
    lastMove = move
  }

  function reset() {
    blocked |= previous
    previous = 0
    pad.x = pad.y = pad.dx = pad.dy = pad.zoom = 0
    pad.run = false
    lastMode = ''
    lastMove = null
  }
  function disconnect() {
    if (index === undefined) return
    cancelAnimationFrame(frame)
    for (const key in held) held[key].set('pad',false)
    index = undefined
    reset()
    blocked = 0
    ui.unplug()
  }

  function scale(x, y, dead) {
    const d = Math.hypot(x,y)
    return d < dead ? 0 : Math.min(1,(d-dead)/(1-dead))/d
  }
  function poll() {
    const g = navigator.getGamepads()[index]
    if (!g?.connected) return disconnect()
    frame = requestAnimationFrame(poll)
    if (!document.hasFocus()) return
    let bits = 0
    for (let i=0;i<16;i++) {
      const b = g.buttons[i]
      if (b?.pressed || b?.value > .3) bits |= 1 << i
    }
    blocked &= bits
    bits &= ~blocked
    const down = bits & ~previous
    previous = bits
    const [x,y,u,v] = g.axes
    const move = scale(x,y,.16), aim = scale(u,v,.14)
    if (move || aim || down) ui.activity('controller')
    if (down & MENU) return invoke('togglePause')
    // View restarts on the summit.
    if (down & VIEW) return invoke('reset')
    if (state.paused) {
      if (down & B) invoke('togglePause')
      else if (state.map && down & X) ui.waypoint(0)
      else if (state.map && down & (LEFT | UP)) ui.waypoint(-1)
      else if (state.map && down & (RIGHT | DOWN)) ui.waypoint(1)
      else if (down & A) ui.navigate(0)
      else if (down & UP) ui.navigate(-2)
      else if (down & DOWN) ui.navigate(2)
      else if (down & LEFT) ui.navigate(-1)
      else if (down & RIGHT) ui.navigate(1)
      return
    }
    held.car?.set('pad',bits & RS)
    pad.x = x*move
    pad.y = -y*move
    pad.dx = -u*aim*2.8
    pad.dy = v*aim*1.6
    pad.zoom = (!!(bits & LB) - !!(bits & RB))*4
    pad.run = !!(bits & LT)
    held.grip.set('pad',bits & RT)
    held.jump.set('pad',bits & A)
    held.dive.set('pad',bits & B)
    held.glide?.set('pad',bits & X)
    held.jet?.set('pad',bits & Y)
  }

  function connect(g) {
    if (index !== undefined || !g?.connected || g.mapping !== 'standard' || g.axes.length < 4) return
    index = g.index
    frame = requestAnimationFrame(poll)
  }
  on(window,'gamepadconnected',e=>connect(e.gamepad))
  on(window,'gamepaddisconnected',e=>{if(e.gamepad.index === index) disconnect()})
  // The connection event can arrive while the city is still loading.
  // Embedded pages may be denied access by the host's permissions policy.
  try {
    for (const g of navigator.getGamepads?.() ?? []) connect(g)
  } catch {}
  return pad
}
