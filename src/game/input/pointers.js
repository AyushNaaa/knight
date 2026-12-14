// Touch uses a floating walk stick, free camera drag, and a second stick
// embedded in the swing button so both thumbs can stay down through a turn.
const SLOP = 22
// How far the swing button has to be thrown to ask for a corner, as a
// share of its travel, and how far back it has to come to be thrown again.
const THROW = .82, SETTLE = .6
// What keeps its own text selection, callout and drag on a long press.
export const KEEPS = 'input,textarea,[contenteditable]:not([contenteditable="false"])'

export function pointers(on, canvas, state, held, ui, invoke) {
  const active = new Map()
  const holds = [...ui.pad.querySelectorAll('[data-hold]')]
  let move, swing, pinch
  let x=0, y=0, run=false, dx=0, dy=0, zoom=0
  let aimX=0, aimY=0, whip=0
  let locked=false, restore=false, exited=-Infinity, captureStart
  const captured = () => document.pointerLockElement === canvas
  function lock(event) {
    if (captured() || !canvas.requestPointerLock || state.paused) return
    captureStart = {x:event.clientX, y:event.clientY}
    // Request during the initiating mouse gesture. A denied request leaves
    // the existing drag path in place, including in embedded browsers.
    try { canvas.requestPointerLock()?.catch(()=>{}) } catch {}
  }
  function pauseChanged() {
    if (!state.paused) {
      restore = false
      return
    }
    if (captured()) {
      restore = true
      locked = false
      document.exitPointerLock()
    }
  }
  on(document,'pointerlockchange',()=>{
    if (captured()) {
      if (state.paused) return document.exitPointerLock()
      locked = true
      for (const p of active.values()) if (p.role === 'mouse') release(p)
    } else if (locked) {
      // Browsers often consume Escape and only report the capture loss.
      locked = false
      restore = true
      exited = performance.now()
      if (!state.paused) invoke('togglePause')
    }
  })
  on(window,'mousemove',e=>{
    if (!captured() || state.paused || !(e.movementX || e.movementY)) return
    // A browser can report the same warp either side of pointerlockchange,
    // even frames apart. Keep the origin until the first genuine turn.
    if (captureStart) {
      const {x,y} = captureStart
      const endX = x + e.movementX, endY = y + e.movementY
      const origin = Math.hypot(endX,endY) < 2
      const center = !locked && Math.hypot(endX-innerWidth/2,endY-innerHeight/2) < 2
      if ((origin || center) && Math.hypot(e.movementX,e.movementY) > 4) return
      captureStart = null
    }
    dx -= e.movementX * .0026
    dy += e.movementY * .00225
  })
  const prevent = e => e.preventDefault()
  canvas.classList.add('play-surface')
  // A press held anywhere on the game opens no menu, selects nothing and
  // drags nothing. Fields keep their own, and links their menu.
  const own = (e, links) => {
    const node = e.target?.nodeType === 1 ? e.target : e.target?.parentElement
    return !!node?.closest?.(links ? KEEPS+',a[href]' : KEEPS)
  }
  on(document,'contextmenu',e=>{ if (!own(e,true)) prevent(e) })
  on(document,'selectstart',e=>{ if (!own(e)) prevent(e) })
  on(document,'dragstart',e=>{ if (!own(e)) prevent(e) })
  // A phone starts its own long press from the touch, not the pointer:
  // cancel it where a thumb holds the game. Pointer events still arrive.
  // Buttons that act on a click (pause, the flag, the menus) are left be.
  for (const target of [canvas,...holds]) on(target,'touchstart',prevent,{passive:false})
  on(canvas,'wheel',e=>{
    if (state.paused) return
    prevent(e)
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
    zoom += Math.max(-2, Math.min(2, pixels * (e.ctrlKey ? .038 : .0075)))
  },{passive:false})

  // The race's arrow to a sphere out of view, when it shows: a target a
  // thumb can hit, at least 56 pixels each way.
  function onTip(x,y) {
    const r = document.querySelector('.ink-route .tip:not(.past)')?.getBoundingClientRect()
    return !!r?.width && Math.abs(x-(r.left+r.right)/2) <= Math.max(r.width,56)/2 &&
      Math.abs(y-(r.top+r.bottom)/2) <= Math.max(r.height,56)/2
  }

  // A thumb finds its button by feel. One that lands just off a button
  // still presses it: the nearest within SLOP pixels of its edge.
  function nearby(x,y) {
    let best = SLOP, found
    for (const button of holds) {
      const r = button.getBoundingClientRect()
      if (!r.width) continue
      const d = Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom))
      if (d < best) {
        best = d
        found = button
      }
    }
    return found
  }

  function down(e) {
    const touch = e.pointerType === 'touch'
    const id = e.pointerId
    if (state.paused || active.has(id) || !touch && e.button > 2) return
    const target = e.target.closest('[data-hold]') ?? (touch ? nearby(e.clientX,e.clientY) : null) ?? canvas
    const source = { target, id, x:e.clientX, y:e.clientY, ox:e.clientX, oy:e.clientY }
    const action = target.dataset.hold
    if (e.pointerType === 'mouse' && (captured() || action)) return
    if (action) {
      if (action === 'grip') {
        if (swing) return
        swing = source
      }
      source.role = action
      held[action].set(id,true)
      ui.press(action,true)
    } else if (!touch) {
      source.role = 'mouse'
      canvas.classList.add('looking')
    } else if (onTip(source.x,source.y)) {
      // A tap on the arrow turns the view to its sphere, and is neither
      // a walk nor a look. Dragged away, it becomes an ordinary look.
      source.role = 'tip'
    } else if (!move && source.x < innerWidth * .47 && source.y > innerHeight * .53) {
      move = source
      source.role = 'walk'
      ui.stick(source.x,source.y,0,0,false)
    } else {
      if (pinch) return
      orbit(source)
    }
    prevent(e)
    active.set(id,source)
    if (e.isTrusted) target.setPointerCapture(id)
    ui.activity(touch || action ? 'touch' : 'keys')
    if (e.pointerType === 'mouse' && e.button === 0) lock(e)
  }

  // A thumb that has stayed where it landed: a tap, so far.
  const still = p => Math.hypot(p.x-p.ox,p.y-p.oy) <= SLOP

  // A second finger turning the view makes a pinch with the first.
  function orbit(source) {
    source.role = 'orbit'
    for (const other of active.values()) {
      if (other !== source && other.role === 'orbit') pinch = [other, source]
    }
  }

  function stick(p) {
    const a = p.x-p.ox, b = p.y-p.oy
    const d = Math.hypot(a,b)
    const walking = p === move
    const dead = walking ? 4 : 9
    const radius = walking ? 46 : 44
    const unit = Math.min(1, Math.max(0, (d-dead)/(radius-dead)))
    const scale = unit / Math.max(1,d)
    if (walking) {
      // Let a long drag pull the centre along. Changing direction then
      // takes the same thumb travel, even after crossing the whole screen.
      if (d > radius+8) {
        p.ox = p.x - a*(radius+8)/d
        p.oy = p.y - b*(radius+8)/d
      }
      run = unit > (run ? .72 : .91)
      x = a*scale
      y = -b*scale
      ui.stick(p.ox,p.oy,x*radius,-y*radius,run)
    } else {
      // Gentle response near the centre for fine aim on a long swing.
      aimX = a*scale*unit
      aimY = b*scale*unit
      // Thrown hard to one side, the held button asks for a corner swing.
      // It stays thrown until the thumb comes most of the way back, so
      // one throw is one request however long it is held over.
      const side = Math.abs(a) > Math.abs(b)*1.5 ? Math.sign(a) : 0
      if (side && unit > THROW) whip = side
      else if (unit < SETTLE || side !== whip) whip = 0
      p.target.classList.toggle('thrown',!!whip)
      ui.aim(a*scale,b*scale)
    }
  }

  function motion(e) {
    const p = active.get(e.pointerId)
    if (!p) return
    const oldX = p.x, oldY = p.y
    p.x = e.clientX
    p.y = e.clientY
    if (p === move || p === swing) return stick(p)
    if (p.role === 'tip') {
      if (pinch || still(p)) return
      orbit(p)
    }
    if (p.role === 'orbit' && pinch) {
      const other = p === pinch[0] ? pinch[1] : pinch[0]
      const distance = (x,y)=>Math.hypot(other.x-x, other.y-y)
      zoom += (distance(oldX,oldY) - distance(p.x,p.y)) * .018
    } else if (p.role === 'mouse' || p.role === 'orbit') {
      const mouse = p.role === 'mouse'
      if (mouse && captured()) return
      if (mouse && !e.buttons) return up(e)
      dx -= (p.x-oldX) * (mouse ? .0026 : .008)
      dy += (p.y-oldY) * (mouse ? .00225 : .0056)
    }
  }

  function release(p) {
    active.delete(p.id)
    if (p.target.hasPointerCapture(p.id)) p.target.releasePointerCapture(p.id)
    if (p === move) {
      move = null
      x = y = 0
      run = false
      ui.stick()
    } else if (p.role === 'mouse') {
      canvas.classList.remove('looking')
    } else if (p.role === 'orbit') pinch = null
    else if (p.role !== 'tip') {
      if (p === swing) {
        swing = null
        aimX = aimY = whip = 0
        p.target.classList.remove('thrown')
        ui.aim(0,0)
      }
      held[p.role].set(p.id,false)
      ui.press(p.role,false)
    }
  }
  function up(e) {
    const p = active.get(e.pointerId)
    if (!p) return
    release(p)
    if (p.role === 'tip' && e.type === 'pointerup' && still(p)) invoke('face')
  }
  on(canvas,'pointerdown',down)
  on(ui.pad,'pointerdown',down)
  // Screen readers can activate a focused button without a pointer event.
  on(ui.pad,'click',e=>{
    const action = e.target.closest('[data-hold]')?.dataset.hold
    if (e.detail !== 0 || !action || state.paused) return
    held[action].set('click',true)
    held[action].set('click',false)
  })
  // With the mouse captured its buttons are free: hold the right one for
  // the wings, click the left one for the jets.
  on(document,'mousedown',e=>{
    if (!captured() || state.paused) return
    if (e.button === 2) held.glide?.set('mouse',true)
    else if (e.button === 0) held.jet?.set('mouse',true)
  })
  on(window,'mouseup',e=>{
    if (e.button === 2) held.glide?.set('mouse',false)
    else if (e.button === 0) held.jet?.set('mouse',false)
  })
  on(window,'pointermove',motion)
  on(window,'pointerup',up)
  on(window,'pointercancel',up)
  on(window,'lostpointercapture',up)

  function look(dt) {
    const delta = { dx:dx-aimX*2.75*dt, dy:dy+aimY*1.6*dt, zoom }
    if (captured()) delta.locked = true
    dx = dy = zoom = 0
    return delta
  }
  function reset() {
    for (const p of active.values()) release(p)
    dx = dy = zoom = 0
  }
  return {
    look, reset, get x(){return x}, get y(){return y}, get run(){return run}, get whip(){return whip},
    get aiming(){return !!swing},
    lock, pauseChanged, get restore(){return restore},
    get justExited(){return performance.now()-exited < 180},
    dispose(){
      if (captured()) document.exitPointerLock()
      canvas.classList.remove('play-surface')
    }
  }
}
