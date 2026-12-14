import { Vector3 } from 'three'
import { version, legs, rings as plan, facing, margin, start } from './routes/course.js'
import { columns } from './routes/columns.js'
import { spheres } from './routes/spheres.js'
import { hud } from './routes/hud.js'
import { footprints } from './routes/minimap.js'
import { snapshot } from './routes/share.js'

const key = 'rook-race-'+version
const hintKey = 'rook-race-hint'
const length = plan.length
// Leave the course for this long, this far past the next checkpoint, and the run ends.
const strayTime = 3.5, strayRoom = 170, quietTime = 80, fadeTime = 2.6

function stored(name) {
  try { return localStorage.getItem(name) } catch { return null }
}
function store(name,value) {
  try { localStorage.setItem(name,value) } catch { /* Private browsing: this page only. */ }
}

export function savedBest() {
  try {
    const splits = JSON.parse(stored(key))
    if (Array.isArray(splits) && splits.length === length &&
        splits.every((n,i)=>Number.isSafeInteger(n) && n > (splits[i-1] || 0))) return splits
  } catch { /* No record yet. */ }
  return null
}

export function createRoutes(ctx) {
  // Each checkpoint's point is what the pointer and the camera look at: a
  // ring's centre, the finish roof, or a column's axis at the player's height.
  const course = plan.map(([x,y,z,r,kind='column',top=Infinity],i)=>{
    // Rings stand upright: the way through is level.
    const [nx,nz] = facing(i), ny = 0
    return {point:new Vector3(x,y,z),x,y,z,r,nx,ny,nz,kind,top,ground:kind === 'ring' || kind === 'sphere' ? -6 : y,
      span:i ? Math.hypot(x-plan[i-1][0],z-plan[i-1][2]) : Math.hypot(x-start.x,z-start.z)}
  })
  const run = {course,legs,state:'idle',hint:false}
  // The city's footprints for the map, while its shapes are still here,
  // and where its water is.
  const blocks = footprints(ctx.shapes), water = ctx.waterAt
  const last = new Vector3()
  // Free roam after a finish: no course at all until a restart.
  let trail, panel, best, moved = false, away = 0, hinted, shown = 0, roaming = false
  let result = null, frame = null, framed = false
  const news = []

  function clear(state='idle') {
    Object.assign(run,{state,mark:0,t:run.t||0,elapsed:0,passed:-Infinity,left:-Infinity,missed:-Infinity,
      splits:[],best,record:false,motor:null})
    away = 0
  }

  // A teleport must not read as a flight through whatever lay between.
  // A restart, or the first arrival, makes ready a course again.
  function reset() {
    clear()
    moved = false
    roaming = false
  }
  // Free roam after a finish: the course is off, and only a reset brings it back.
  function roam() {
    clear()
    roaming = true
  }

  // On the summit roof: within its edge and not dropped below it. Hopping
  // or turning on the spot stays on it.
  const onRoof = p=>Math.hypot(p.x-start.x,p.z-start.z) < start.r && p.y > start.y-8

  // Where along this step, from 0 to 1, the body passed the checkpoint,
  // or -1. A ring is flown through: across its plane, inside its rim and a
  // little grace. A column is entered at any height, seen from above; a low
  // one only beneath the deck or track it stops under. The finish is a
  // landing on its roof.
  function passing(ring,p,motor) {
    if (ring.kind === 'sphere') {
      // A sphere is entered from any side: the nearest the body's middle
      // came to its centre along this step, within its shell and a little grace.
      const ax = last.x-ring.x, ay = last.y+1-ring.y, az = last.z-ring.z
      const dx = p.x-last.x, dy = p.y-last.y, dz = p.z-last.z
      const d2 = dx*dx+dy*dy+dz*dz
      const s = d2 ? Math.max(0,Math.min(1,-(ax*dx+ay*dy+az*dz)/d2)) : 1
      return Math.hypot(ax+dx*s,ay+dy*s,az+dz*s) <= ring.r+margin ? s : -1
    }
    if (ring.kind === 'ring') {
      // The body's middle is a metre above its feet.
      const a = (last.x-ring.x)*ring.nx+(last.y+1-ring.y)*ring.ny+(last.z-ring.z)*ring.nz
      const b = (p.x-ring.x)*ring.nx+(p.y+1-ring.y)*ring.ny+(p.z-ring.z)*ring.nz
      if (a === b || a*b > 0) return -1
      const s = a/(a-b)
      const x = last.x+(p.x-last.x)*s-ring.x, z = last.z+(p.z-last.z)*s-ring.z
      const y = last.y+(p.y-last.y)*s+1-ring.y
      const off = Math.hypot(x,y,z)
      if (off <= ring.r+margin) {
        // Taken through the middle feeds the flow of the swing.
        ctx.actor?.pace?.reward(1-Math.min(1,off/ring.r))
        return s
      }
      // Through the ring's plane but outside it: say so at once, so the
      // turn back starts now. Either way through counts.
      if (off < 140 && run.state === 'run') { run.missed = run.t; news.push({type:'missed'}) }
      return -1
    }
    if (ring.kind === 'finish') {
      const mode = motor.action.mode
      return (mode === 'ground' || mode === 'land') && Math.abs(p.y-ring.y) < 4 &&
        Math.hypot(p.x-ring.x,p.z-ring.z) <= ring.r+margin ? 1 : -1
    }
    const s = crossing(ring,p)
    return s >= 0 && ring.kind === 'low' && p.y > ring.top ? -1 : s
  }

  function crossing(ring,p) {
    const reach = ring.r+margin
    const ax = last.x-ring.x, az = last.z-ring.z
    const dx = p.x-last.x, dz = p.z-last.z
    const a = dx*dx+dz*dz, b = ax*dx+az*dz, c = ax*ax+az*az-reach*reach
    if (c <= 0) return 0
    if (b >= 0 || !a) return -1
    const disc = b*b-a*c
    return disc < 0 ? -1 : (-b-Math.sqrt(disc))/a
  }

  function finish() {
    const previous = best
    run.state = 'done'
    run.record = !previous || run.splits.at(-1) < previous.at(-1)
    if (run.record) {
      best = run.splits.slice()
      store(key,JSON.stringify(best))
    }
    result = {version,time:run.splits.at(-1),splits:run.splits.slice(),previous,record:run.record}
    framed = false
    news.push({type:'finish'})
  }

  function step(t,dt,motor,input) {
    if (dt <= 0) return
    const p = motor.position
    run.t = t
    run.motor = motor
    if (roaming) return last.copy(p)
    if (!moved) {
      last.copy(p)
      moved = true
      // Arriving on the summit, by any way, makes ready a run: the first
      // column lights and the clock waits for you to leave the roof.
      if (onRoof(p)) {
        best ??= savedBest()
        clear('ready')
        run.passed = t
      }
      return
    }
    if (run.state === 'left' && t-run.left > fadeTime) clear()
    if (run.state === 'ready' && !onRoof(p)) {
      clear('run')
      run.passed = t
      if (!hinted) store(hintKey,'1')
      hinted = true
      news.push({type:'start'})
    }
    if (run.state === 'run') {
      run.elapsed += dt
      const ring = course[run.mark]
      const s = passing(ring,p,motor)
      if (s >= 0 && s <= 1) {
        run.splits.push(Math.max((run.splits.at(-1)||0)+1,Math.round((run.elapsed-dt*(1-s))*100)))
        run.passed = t
        run.mark++
        away = 0
        ctx.flourish?.('burst',p,run.mark === length ? 1.3 : .8)
        news.push({type:'pass',index:run.mark-1,last:run.mark === length})
        if (run.mark === length) finish()
      } else {
        // Chasing a missed column is part of the race. Leaving the course is not.
        const far = Math.hypot(p.x-ring.x,p.z-ring.z) > ring.span+strayRoom
        away = far ? away+dt : 0
        if (away > strayTime || t-run.passed > quietTime) {
          run.state = 'left'
          run.left = t
          news.push({type:'left'})
        }
      }
    }
    last.copy(p)
    // The pointer and the camera look across at a column, never up or down it.
    for (const ring of course)
      if (ring.kind === 'column' || ring.kind === 'low') ring.point.y = Math.min(ring.top-2,Math.max(ring.ground+2,p.y+1))
  }

  function draw(camera,{paused,hide:hidden}={}) {
    if (hidden) {
      trail?.hide()
      panel?.hide()
      return
    }
    trail ??= course[0].kind === 'sphere' ? spheres(ctx) : columns(ctx)
    panel ??= hud(blocks,water)
    trail.draw(camera,run)
    if (paused) return panel.hide()
    // One line, once, for a player who has never started a run.
    hinted ??= !!stored(hintKey)
    run.hint = !hinted && run.state === 'ready' && shown < 14
    panel.draw(camera,run)
  }

  // After each painted frame. Keep the picture of the finish for the share
  // card, and time the first-visit line while it is up.
  function painted(dt,canvas) {
    if (run.state === 'done' && !framed && run.t-run.passed > .2) {
      framed = true
      try { frame = snapshot(canvas,frame) } catch { frame = null }
    }
    if (!run.hint) return
    shown += dt
    if (shown >= 14) { hinted = true; store(hintKey,'1') }
  }

  const poll = ()=>news.shift()

  reset()
  return {reset,roam,step,draw,painted,poll,
    get roaming(){return roaming},
    get state(){return run.state},
    get active(){return run.state === 'run' || run.state === 'done'},
    get ready(){return run.state === 'ready'},
    get mark(){return run.mark},
    get finished(){return run.state === 'done'},
    get result(){return result},
    get frame(){return framed ? frame : null},
    get best(){return best ??= savedBest()},
    // The point on the next column's axis at the player's height, while a
    // run is on. The same vector every frame; read only.
    get target(){return (run.state === 'run' || run.state === 'ready') && course[run.mark] ? course[run.mark].point : null}}
}
