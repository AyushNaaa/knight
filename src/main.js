import * as T from 'three'
import './style.css'
import { createStage } from './render/stage.js'
import { createSky } from './render/sky.js'
import { worldMaterial, streetLightMap } from './render/world.js'
import { buildCity } from './world/city.js'
import { createGame } from './game/play.js'
import { createInput } from './game/input.js'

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
  const game = createGame({ stage, city, shared, input, canvas })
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

  let last = performance.now()
  function loop(now) {
    const dt = Math.min(.1, (now - last) / 1000)
    last = now
    game.frame(dt, now / 1000)
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  window.__vanta = { stage, city, game, shared, input }
}

boot().catch(err => {
  console.error(err)
  status.textContent = 'Something broke: ' + err.message
})
