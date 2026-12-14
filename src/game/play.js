import * as T from 'three'
import { createMotor } from './motor.js'
import { createLens } from './camera.js'
import { createCable } from './cable.js'
import { createHero } from '../player/hero.js'
import { createHud } from '../hud.js'

export const BEAT = 1 / 60
const { smoothstep } = T.MathUtils
const ss = (x, a, b) => smoothstep(x, a, b)

export function createGame({ stage, city, shared, input, canvas, sound, extras = {} }) {
  const { scene, camera } = stage
  const hero = createHero(shared)
  scene.add(hero.root)
  for (const w of hero.wings) scene.add(w)
  for (const t of hero.trails) scene.add(t)
  const cable = createCable(scene, shared)
  const hud = createHud(document.getElementById('hud'))
  const marks = {
    burst: { at: new T.Vector3(), start: -9, life: .34, power: 0, u: stage.finish.burst },
    dash: { at: new T.Vector3(), start: -9, life: .2, power: 0, u: stage.finish.dash },
    impact: { at: new T.Vector3(), start: -9, life: .4, power: 0, u: stage.finish.impact },
    boost: { at: new T.Vector3(), start: -9, life: .45, power: 0, u: stage.finish.boost }
  }
  let t = 0, acc = 0, paused = true, started = false, hold = 0
  const ctx = {
    shapes: city.shapes, bounds: city.bounds, actor: hero, crossing: false,
    flourish(kind, position, strength = 1) {
      const m = marks[kind === 'lines' ? 'dash' : kind]
      if (!m || !(strength > 0)) return
      if (position) m.at.copy(position)
      else camera.getWorldDirection(m.at).multiplyScalar(30).add(camera.position)
      m.start = t
      m.power = Math.min(1.5, strength)
      if (kind === 'impact' && strength > .9) hold = .05
    }
  }
  const motor = createMotor(ctx)
  ctx.action = motor.action
  const lens = createLens(camera, motor, ctx)
  const quality = { scale: Math.min(1, 1.7e6 / (innerWidth * innerHeight)), msaa: Math.min(4, stage.maxSamples) }

  // --- style: a chain of moves builds a multiplier ---------------------------
  const style = { score: 0, chain: 0, mult: 1, best: +(localStorage.getItem('vanta.best') || 0) }
  // Punch: camera shake, a kick of the lens and moments of slow motion.
  const punch = { shake: 0, fov: 0, slow: 0, slowScale: 1, applied: 0 }
  function kick(shake = 0, fov = 0, slow = 0, scale = .45) {
    punch.shake = Math.max(punch.shake, shake)
    punch.fov = Math.max(punch.fov, fov)
    if (slow > punch.slow) { punch.slow = slow; punch.slowScale = scale }
  }

  function award(points, text, kind = '', fill = .25) {
    style.score += points * style.mult
    style.chain = Math.min(1, style.chain + fill)
    if (style.chain >= 1 && style.mult < 8) {
      style.mult++
      style.chain = .45
      hud.call('x' + style.mult + ' CHAIN', 'big')
      sound?.chain(style.mult)
    }
    if (text) hud.call(text, kind)
  }

  function spawn() {
    const [x, y, z] = city.spawn.position
    motor.reset([x, y, z], city.spawn.heading, t)
    hero.root.position.copy(motor.position)
    hero.root.rotation.y = motor.yaw
    lens.reset({ yaw: city.spawn.view, pitch: .3, zoom: 6.2 })
    style.chain = 0
    style.mult = 1
    extras.race?.cancel?.()
  }

  // Accents the picture draws on its own (after swing's look.js, MIT).
  let was = 'ground', fall = 0, sweep = 0, lastMove = null, lastAscent = false, swooped = false, lastRelease = Infinity
  let lastBoost = Infinity, wasGlide = false, airTime = 0
  function watch(dt) {
    const a = motor.action, p = hero.root.position
    const speed = a.velocity.length()
    if (a.mode === 'swing' && was !== 'swing') {
      if (fall > 22) ctx.flourish('burst', a.anchor || p, ss(fall, 22, 58) * .75 + .35)
      kick(.12 + .35 * ss(fall, 25, 70), 2 * ss(fall, 25, 70))
      award(40, '', '', .08)
      sound?.catch(Math.min(1, speed / 60))
    }
    if (a.mode === 'land' && was !== 'land') {
      if (a.impact > 17) ctx.flourish('impact', p, ss(a.impact, 17, 44) * .9 + .3)
      kick(.2 + .9 * ss(a.impact, 12, 45))
      sound?.land(Math.min(1, (a.impactSpeed || 0) / 40))
      if ((a.impactSpeed > 26 || a.impact > 24)) award(250, 'HERO LANDING', 'big', .35)
      else if (airTime > 2.5) award(60, '', '', .05)
    }
    // A release: quality grades the timing of the let-go.
    if (a.releaseAge < lastRelease && a.releaseAge < .05) {
      const q = a.releaseQuality || 0
      if (a.move !== 'launch') {
        if (q > .8) { award(160, 'PERFECT RELEASE', '', .3); kick(.1, 5, .2, .5) }
        else if (q > .5) award(80, 'CLEAN RELEASE', '', .18)
        else award(20, '', '', .05)
      }
      sound?.release(q)
    }
    lastRelease = a.releaseAge
    if (a.move !== lastMove) {
      if (a.move === 'corner') award(180, 'CORNER WHIP', '', .3)
      if (a.move === 'launch') award(120 + 160 * (a.releaseQuality || 0), (a.releaseQuality || 0) > .8 ? 'PERFECT LAUNCH' : 'LAUNCH', '', .25)
      if (a.move === 'roll') award(50, 'ROLL', '', .1)
      if (a.move === 'zip' || a.move === 'point') sound?.zip()
      lastMove = a.move
    }
    if (a.ascent && !lastAscent) award(80, 'WALL RUN', '', .15)
    lastAscent = !!a.ascent
    if (a.glide && !wasGlide) { sound?.wings(true); swooped = false }
    if (!a.glide && wasGlide) sound?.wings(false)
    if (a.glide && !swooped && speed > 68) { swooped = true; award(220, 'SWOOP', 'cool', .3); kick(.15, 6, .18, .6) }
    wasGlide = a.glide
    if (a.boostAge < lastBoost && a.boostAge < .05) {
      ctx.flourish('boost', hero.root.position.clone().add(new T.Vector3(0, .2, 0)), 1)
      kick(.35, 9)
      hero.boost()
      sound?.boost()
    }
    lastBoost = a.boostAge
    airTime = (a.mode === 'ground' || a.mode === 'land' || a.wall) ? 0 : airTime + dt
    const aloft = a.mode === 'air' || a.mode === 'jump'
    const diving = a.dive && aloft && a.velocity.y < -24
    const flying = aloft || a.mode === 'swing'
    const pace = diving ? ss(speed, 30, 70) : flying ? .65 * ss(speed, 40, 72) : 0
    const rush = Math.max(pace, flying && speed > 12 ? .85 * hero.pace.peak : 0)
    sweep += (rush - sweep) * (1 - Math.exp(-dt * (rush > sweep ? 5 : 9)))
    if (sweep > .02) {
      const m = marks.dash
      m.at.copy(a.velocity).normalize().multiplyScalar(60).add(camera.position)
      m.start = t
      m.power = sweep
    }
    was = a.mode
    fall = a.mode === 'swing' ? 0 : Math.max(0, -a.velocity.y) * .6 + speed * .4
    // The chain drains on the ground and slowly in the air.
    const grounded = a.mode === 'ground' || a.mode === 'land'
    style.chain = Math.max(0, style.chain - dt * (grounded && motor.runSpeed < 4 ? .45 : .07))
    if (style.chain <= 0 && style.mult > 1) style.mult = 1
  }

  const projected = new T.Vector3()
  function placeMarks() {
    for (const m of Object.values(marks)) {
      const age = (t - m.start) / m.life
      const live = age >= 0 && age < 1
      m.u.value.z = live ? age : 1
      m.u.value.w = live ? m.power : 0
      if (live) {
        projected.copy(m.at).project(camera)
        const behind = projected.z > 1
        m.u.value.x = behind ? .5 : projected.x * .5 + .5
        m.u.value.y = behind ? .5 : projected.y * .5 + .5
      }
    }
  }

  // The rope's own grading of a let-go now (strand.js launch, manual).
  function releaseWindow(a, v) {
    const speed = v.length(), across = Math.hypot(v.x, v.z)
    const angle = Math.atan2(v.y, across)
    const loaded = ss(a.age, .102, .285) * ss(a.tension || 0, .08, .54) * ss(speed, 13, 31) * ss(across, 8, 19)
    const timing = ss(angle, .02, .2) * (1 - .45 * ss(angle, .8, 1.2))
    return loaded * timing
  }

  let lastIntent = {}
  function tick() {
    t += BEAT
    const intent = input.read()
    lastIntent = intent
    const look = input.look(BEAT)
    lens.look(look)
    if (look.locked) intent.locked = true
    motor.step(t, BEAT, intent, lens.yaw, lens.pitch)
    if (motor.action.swivel) lens.look({ dx: motor.action.swivel, locked: look.locked })
    hero.root.position.copy(motor.position)
    hero.root.rotation.y = motor.yaw
    lens.update(BEAT, intent, hero.root.position, extras.race?.target ?? null)
    hero.update(t, BEAT, motor, { glide: motor.action.glide })
    const grip = motor.action.anchor && (motor.action.mode === 'swing' || motor.action.move)
    // The line flares white-hot inside the perfect release window.
    const window_ = motor.action.mode === 'swing' ? releaseWindow(motor.action, motor.velocity) : 0
    cable.step(BEAT, hero.hands[motor.action.hand >= 0 ? 0 : 1], grip ? motor.action.anchor : null, motor.action.tension || 0, camera, window_)
    watch(BEAT)
    extras.race?.step(t, BEAT, motor, hud, award)
    extras.shards?.step(t, BEAT, motor, hud, award)
    sound?.update(BEAT, motor, lens)
    if (motor.position.y < -30) spawn()
  }

  let hudTime = 0
  const storm = { next: 12, t: 9 }
  const debug = { freeze: false, storm, punch }
  function frame(dt) {
    // Take back last frame's lens kick before the lens eases its own FOV.
    if (punch.applied) { camera.fov -= punch.applied; punch.applied = 0; camera.updateProjectionMatrix() }
    if (!paused && !debug.freeze) {
      if (hold > 0) { hold -= dt; dt = 0 }
      if (punch.slow > 0) { punch.slow -= dt; dt *= punch.slowScale }
      acc += dt
      let steps = 0
      while (acc >= BEAT && steps < 4) { tick(); acc -= BEAT; steps++ }
      if (steps === 4) acc = 0
    }
    shared.uTime.value = t
    shared.uPlayer.value.copy(motor.position)
    const speed = motor.action.speed || 0
    stage.finish.speed.value = ss(speed, 40, 100) * .85
    stage.finish.focus.value = lens.focus
    stage.finish.paused.value += ((paused && started ? 1 : 0) - stage.finish.paused.value) * Math.min(1, dt * 8)
    placeMarks()
    // Shake and lens kick, applied over the lens's own placement.
    punch.shake *= Math.exp(-dt * 7)
    punch.fov *= Math.exp(-dt * 5)
    if (punch.shake > .005 && !paused) {
      const k = punch.shake * .5
      camera.position.x += (Math.random() - .5) * k
      camera.position.y += (Math.random() - .5) * k
      camera.position.z += (Math.random() - .5) * k
      camera.rotation.z += (Math.random() - .5) * k * .04
    }
    if (punch.fov > .05) { camera.fov += punch.fov; punch.applied = punch.fov; camera.updateProjectionMatrix() }
    // Lightning now and then: a double flicker, thunder a moment later.
    if (!paused) {
      storm.next -= dt
      if (storm.next < 0) {
        storm.next = 18 + Math.random() * 30
        storm.t = 0
        sound?.thunder?.(1.2 + Math.random() * 2)
      }
      storm.t += dt
      const f = storm.t < .08 ? 1 : storm.t < .16 ? .2 : storm.t < .26 ? .8 : Math.max(0, 1 - (storm.t - .26) * 3)
      shared.uFlash.value = f * (storm.t < 1 ? 1 : 0)
    }
    // Opening shot: the camera swoops in from the skyline to the shoulder.
    if (intro.t < intro.length) {
      intro.t += dt
      const k = Math.min(1, intro.t / intro.length)
      const e = 1 - Math.pow(1 - k, 3)
      intro.to.copy(camera.position)
      intro.q2.copy(camera.quaternion)
      camera.position.lerpVectors(intro.from, intro.to, e)
      camera.quaternion.slerpQuaternions(intro.q1, intro.q2, e)
      camera.updateMatrixWorld()
    }
    extras.world?.update?.(t, dt, camera, motor)
    extras.race?.draw?.(camera)
    stage.render()
    hudTime += dt
    if (hudTime > 1 / 30) {
      hudTime = 0
      hud.update({
        kmh: speed * 3.6, altitude: motor.position.y, boosts: motor.boosts, boostMax: motor.boostMax,
        score: style.score, mult: style.mult, chain: style.chain, locked: input.locked
      })
    }
  }

  function setPaused(on) {
    paused = on
    input.paused = on
    hud.showCard(on, started)
    if (on) input.unlock()
    sound?.pause(on)
  }

  const intro = { t: 9, length: 2.6, from: new T.Vector3(), to: new T.Vector3(), q1: new T.Quaternion(), q2: new T.Quaternion() }
  function startIntro() {
    // From high over the canyon in front of the hero, looking back at them.
    const p = motor.position
    const ahead = new T.Vector3(Math.sin(motor.yaw), 0, Math.cos(motor.yaw))
    intro.from.copy(p).addScaledVector(ahead, 70).add(new T.Vector3(25, 38, 0))
    const look = new T.Matrix4().lookAt(intro.from, p.clone().add(new T.Vector3(0, 1.2, 0)), new T.Vector3(0, 1, 0))
    intro.q1.setFromRotationMatrix(look)
    intro.t = 0
  }

  hud.go.addEventListener('click', () => {
    if (!started) startIntro()
    started = true
    setPaused(false)
    if (input.touch) document.documentElement.requestFullscreen?.().catch?.(() => {})
    input.lock()
    sound?.start()
    if (!localStorage.getItem('vanta.seen')) {
      localStorage.setItem('vanta.seen', '1')
      setTimeout(() => hud.hint('Run off the edge holding SHIFT to glide. Hold E or left mouse to swing.', 6), 600)
    }
  })

  const commands = {
    pause() {
      // Escape also drops pointer lock, which already paused us.
      if (!started || performance.now() - lockLost < 300) return
      setPaused(!paused)
    },
    reset() { spawn() },
    mute() { sound?.toggle() },
    hide() { hudHidden = !hudHidden; hud.hide(hudHidden) },
    race() { if (!paused) extras.race?.toggle(motor, lens, spawnAt) },
    lock(locked) {
      if (!locked && started && !paused) { lockLost = performance.now(); setPaused(true) }
    }
  }
  let hudHidden = false, lockLost = -1e9

  function spawnAt(position, heading, view, pitch = .3) {
    motor.reset(position, heading, t)
    hero.root.position.copy(motor.position)
    lens.reset({ yaw: view, pitch, zoom: 6.2 })
  }

  function start() {
    spawn()
    hud.showCard(true, false)
    // Render one still frame behind the card.
    hero.update(t, 0, motor, {})
    lens.update(0, {}, hero.root.position, null)
  }

  return { start, frame, commands, quality, motor, lens, hero, hud, style, spawnAt, debug, get t() { return t }, get paused() { return paused }, setPaused }
}
