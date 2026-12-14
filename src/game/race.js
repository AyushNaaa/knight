import * as T from 'three'
import { glowBlend } from '../world/life.js'

// Night Run: a course of holo-gates from the start tower through the canyons.
// The clock starts when you leave the roof; touch each gate in order.

const GATES = 12, RADIUS = 9

function course(city) {
  // Walk from the spawn tower along streets, turning at intersections,
  // alternating altitude so the run needs lines, dives and glides.
  const rnd = (() => { let s = 4242; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
  const { streetsX, streetsZ } = city.streets
  const cx = streetsX.map(([a, b]) => (a + b) / 2), cz = streetsZ.map(([a, b]) => (a + b) / 2)
  const [sx, sy, sz] = city.spawn.position
  const near = (list, v) => list.reduce((best, x, i) => Math.abs(x - v) < Math.abs(list[best] - v) ? i : best, 0)
  let i = near(cx, sx), j = near(cz, sz)
  const pts = []
  let dir = Math.abs(cx[i] - sx) < Math.abs(cz[j] - sz) ? 'z' : 'x'
  const heights = [120, 60, 32, 80, 45, 140, 38, 70, 100, 28, 60, 160]
  for (let k = 0; k < GATES; k++) {
    const steps = 2 + Math.floor(rnd() * 2)
    for (let s = 0; s < steps; s++) {
      if (dir === 'z') j = Math.max(1, Math.min(cz.length - 2, j + (rnd() < .5 || j < 3 ? 1 : -1)))
      else i = Math.max(1, Math.min(cx.length - 2, i + (rnd() < .5 || i < 3 ? 1 : -1)))
    }
    // Gates sit over the middle of a street, between intersections.
    const along = .5
    const p = dir === 'z'
      ? new T.Vector3(cx[i], heights[k], cz[j] + (cz[Math.min(cz.length - 1, j + 1)] - cz[j]) * along)
      : new T.Vector3(cx[i] + (cx[Math.min(cx.length - 1, i + 1)] - cx[i]) * along, heights[k], cz[j])
    pts.push(p)
    dir = dir === 'z' ? 'x' : 'z'
  }
  return pts
}

export function createRace(scene, city, shared, sound) {
  const gates = course(city)
  const ringGeo = new T.TorusGeometry(RADIUS, .45, 8, 64)
  const ringMat = glowBlend(new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { uTime: shared.uTime, uState: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; uniform float uState; varying vec2 vUv;
      void main(){ float dash=step(.35,fract(vUv.x*24.-uTime*1.5));
        vec3 c=uState>1.5?vec3(.15,.8,1.3):vec3(2.2,.25,.1);
        float a=uState>.5?1.:.25;
        gl_FragColor=vec4(c*(.4+.9*dash)*a,0.); }`
  }))
  const pillarMat = glowBlend(new T.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    vertexShader: `varying float vY; void main(){ vY=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; varying float vY; void main(){ float s=.6+.4*sin(vY*80.-uTime*6.); gl_FragColor=vec4(vec3(1.,.15,.05)*s*.35*(1.-vY*.6),0.); }`
  }))
  const group = new T.Group()
  scene.add(group)
  const rings = gates.map((p, k) => {
    const mat = ringMat.clone()
    mat.uniforms.uTime = shared.uTime
    const m = new T.Mesh(ringGeo, mat)
    m.position.copy(p)
    const next = gates[k + 1] || gates[k - 1]
    m.lookAt(next.x, p.y, next.z)
    group.add(m)
    return m
  })
  const pillar = new T.Mesh(new T.CylinderGeometry(1.2, 1.2, 1, 12, 1, true), pillarMat)
  pillar.geometry.translate(0, .5, 0)
  group.add(pillar)
  group.visible = false

  // Off-screen arrow.
  const arrow = document.createElement('div')
  arrow.className = 'gate-arrow'
  arrow.innerHTML = '<i></i><span></span>'
  document.getElementById('hud').appendChild(arrow)
  const arrowLabel = arrow.querySelector('span')

  const state = { active: false, running: false, next: 0, start: 0, time: 0, splits: [], best: null, target: null }
  try { state.best = JSON.parse(localStorage.getItem('vanta.race') || 'null') } catch {}
  const startPos = new T.Vector3(...city.spawn.position)
  const prev = new T.Vector3(), tmp = new T.Vector3()
  let results = null

  function show(k) {
    rings.forEach((r, i) => {
      r.visible = i >= k && i <= k + 1
      r.material.uniforms.uState.value = i === k ? 1 : 0
      r.scale.setScalar(i === k ? 1 : .5)
    })
    if (k < gates.length) {
      pillar.position.set(gates[k].x, 0, gates[k].z)
      pillar.scale.set(1, gates[k].y - RADIUS, 1)
      state.target = gates[k]
    } else state.target = null
  }

  function toggle(motor, lens, spawnAt) {
    if (state.active) return cancel()
    state.active = true
    state.running = false
    state.next = 0
    state.time = 0
    state.splits = []
    group.visible = true
    results?.remove(); results = null
    show(0)
    const g = gates[0]
    spawnAt(city.spawn.position, Math.atan2(g.x - startPos.x, g.z - startPos.z), Math.atan2(-(g.x - startPos.x), -(g.z - startPos.z)), .35)
    prev.copy(motor.position)
  }

  function cancel() {
    state.active = state.running = false
    group.visible = false
    state.target = null
    arrow.classList.remove('on')
    results?.remove(); results = null
  }

  function finish(hud, award) {
    state.running = false
    const time = state.time
    const better = !state.best || time < state.best.time
    if (better) {
      state.best = { time, splits: state.splits }
      try { localStorage.setItem('vanta.race', JSON.stringify(state.best)) } catch {}
    }
    award(1000, better ? 'NEW BEST' : 'FINISH', 'big', .5)
    results = document.createElement('div')
    results.className = 'results'
    results.innerHTML = `<b>NIGHT RUN</b><strong>${hud.fmt(time)}</strong><span>${better ? 'New best time' : 'Best ' + hud.fmt(state.best.time)}</span><em>T to run again · R to free roam</em>`
    document.getElementById('hud').appendChild(results)
    group.visible = false
    state.active = false
    state.target = null
    arrow.classList.remove('on')
  }

  function step(t, dt, motor, hud, award) {
    if (!state.active) { hud.race(false); return }
    const p = motor.position
    if (!state.running) {
      // The clock starts the moment you leave the roof.
      if (p.distanceTo(startPos) > 4 || p.y < startPos.y - 2) { state.running = true; state.start = t }
    } else state.time = t - state.start
    if (state.next < gates.length) {
      // Touch the sphere of the gate from any side; sweep the tick's path.
      const g = gates[state.next]
      const seg = tmp.subVectors(p, prev)
      const len2 = seg.lengthSq()
      const u = len2 > 0 ? Math.max(0, Math.min(1, tmp.copy(g).sub(prev).dot(seg) / len2)) : 0
      const closest = prev.clone().addScaledVector(seg, u)
      if (closest.distanceTo(g) < RADIUS + .8) {
        state.splits.push(state.time)
        sound?.gate(state.next)
        const best = state.best?.splits?.[state.next]
        const delta = best != null ? state.time - best : null
        hud.call(`GATE ${state.next + 1}/${gates.length}` + (delta != null ? `  ${delta < 0 ? '−' : '+'}${Math.abs(delta).toFixed(2)}` : ''), delta != null && delta < 0 ? 'cool' : '')
        award(150, '', '', .2)
        state.next++
        if (state.next >= gates.length) { finish(hud, award); prev.copy(p); return }
        show(state.next)
      }
    }
    prev.copy(p)
    const remaining = state.target ? Math.round(state.target.distanceTo(p)) : 0
    hud.race(true, state.time, state.running ? `GATE ${state.next + 1} / ${gates.length} · ${remaining} M` : 'LEAVE THE ROOF TO START')
  }

  // Edge-of-screen arrow toward the active gate.
  const ndc = new T.Vector3()
  function draw(camera) {
    if (!state.active || !state.target) { arrow.classList.remove('on'); return }
    ndc.copy(state.target).project(camera)
    const behind = ndc.z > 1
    let x = ndc.x, y = ndc.y
    if (behind) { x = -x; y = -y }
    const inside = !behind && Math.abs(x) < .85 && Math.abs(y) < .85
    arrow.classList.toggle('on', !inside)
    if (inside) return
    const a = Math.atan2(y, x)
    const r = .86
    const k = Math.min(r / Math.abs(Math.cos(a)), r / Math.abs(Math.sin(a)))
    const px = (Math.cos(a) * k * .5 + .5) * innerWidth, py = (-Math.sin(a) * k * .5 + .5) * innerHeight
    arrow.style.transform = `translate(${px}px, ${py}px)`
    arrow.firstChild.style.transform = `rotate(${-a}rad)`
    arrowLabel.textContent = Math.round(camera.position.distanceTo(state.target)) + ' M'
  }

  return {
    toggle, cancel, step, draw, gates,
    get target() { return state.target },
    get active() { return state.active }
  }
}
