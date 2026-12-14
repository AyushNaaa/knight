import * as T from 'three'
import './style.css'
import { createStage } from './render/stage.js'
import { createSky } from './render/sky.js'
import { worldMaterial, streetLightMap } from './render/world.js'
import { buildCity } from './world/city.js'
import { createGame } from './game/play.js'
import { createInput } from './game/input.js'
import { createSound } from './audio/sound.js'
import { createLife } from './world/life.js'
import { createRace } from './game/race.js'
import { createShards } from './game/shards.js'

const canvas = document.getElementById('scene')
const loading = document.getElementById('loading')
const status = document.getElementById('loading-status')

const shared = {
  uTime: { value: 0 },
  uMoonDir: { value: new T.Vector3(.35, .3, -1).normalize() },
  uKeyDir: { value: new T.Vector3(.3, .32, -1).normalize() },
  uPlayer: { value: new T.Vector3() },
  uFogDensity: { value: 1 / 520 },
  uFogFalloff: { value: 1 / 260 },
  uStreetLight: { value: null },
  uStreetRect: { value: new T.Vector4() },
  uLit: { value: 1 },
  uFlash: { value: 0 }
}

const frame = () => new Promise(r => requestAnimationFrame(() => r()))

async function boot() {
  status.textContent = 'Raising the skyline'
  await frame()
  const stage = createStage(canvas, shared)
  const t0 = performance.now()
  const city = buildCity(7)
  const built = performance.now() - t0
  status.textContent = 'Lighting the streets'
  await frame()
  const light = streetLightMap(city)
  shared.uStreetLight.value = light.texture
  shared.uStreetRect.value.copy(light.rect)

  const material = worldMaterial(shared)
  for (const { key, geometry } of city.groups) {
    const mesh = new T.Mesh(geometry, material)
    mesh.name = 'chunk ' + key
    mesh.matrixAutoUpdate = false
    stage.scene.add(mesh)
  }
  stage.scene.add(createSky(shared))

  const handlers = {}
  const input = createInput(canvas, handlers)
  const sound = createSound()
  const life = createLife(stage.scene, city, shared)
  const race = createRace(stage.scene, city, shared, sound)
  const shards = createShards(stage.scene, city, shared, sound)
  const game = createGame({ stage, city, shared, input, canvas, sound, extras: { race, shards, world: life } })
  Object.assign(handlers, game.commands)

  function fit() {
    const w = innerWidth, h = innerHeight
    stage.resize(w, h, game.quality.scale, game.quality.msaa)
  }
  addEventListener('resize', fit)
  fit()

  status.textContent = 'Ready'
  console.log(`[vanta] city: ${city.shapes.length} shapes, ${city.groups.length} chunks, built in ${built.toFixed(0)} ms`)
  await frame()
  loading.classList.add('done')
  game.start()

  // Dynamic resolution: step down fast when frames run long, creep back up
  // after a stretch at full rate. MSAA goes first on a struggling GPU.
  const q = game.quality
  const maxScale = Math.min(1.25, devicePixelRatio || 1)
  // Settings from the pause card: look speed, invert, graphics and music.
  let mode = 'auto'
  const presets = { auto: [q.scale, q.msaa], high: [maxScale, 4], medium: [.85, 0], low: [.62, 0] }
  game.hud.onSetting((name, value, all) => {
    input.configure(all)
    sound.music(all.music)
    if (all.quality !== mode) {
      mode = all.quality
      if (presets[mode]) { [q.scale, q.msaa] = presets[mode]; q.msaa = Math.min(q.msaa, stage.maxSamples) }
      fit()
    }
  })
  let last = performance.now(), ema = 16.7, calm = 0, settle = 3
  function govern(ms, dt) {
    if (document.hidden || ms > 120) return
    ema += (ms - ema) * .06
    settle -= dt
    if (settle > 0 || game.paused || mode !== 'auto') return
    if (ema > 21.5) {
      if (q.msaa > 0) q.msaa = 0
      else q.scale = Math.max(.5, q.scale - .1)
      fit(); settle = 2.5; calm = 0
    } else if (ema < 17.6) {
      calm += dt
      if (calm > 8 && q.scale < maxScale - .01) { q.scale = Math.min(maxScale, q.scale + .1); fit(); settle = 3; calm = 0 }
    } else calm = 0
  }
  function loop(now) {
    const ms = now - last
    const dt = Math.min(.1, ms / 1000)
    last = now
    // Keep the loop alive whatever one frame throws; report it once.
    requestAnimationFrame(loop)
    try {
      game.frame(dt, now / 1000)
      govern(ms, dt)
    } catch (err) {
      if (!loop.failed) console.error('[vanta] frame failed', err)
      loop.failed = true
    }
  }
  requestAnimationFrame(loop)
  window.__vanta = { stage, city, game, shared, input }
}

boot().catch(err => {
  console.error(err)
  status.textContent = 'Something broke: ' + err.message
})
