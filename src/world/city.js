import * as T from 'three'
import { Builder, K } from './builder.js'

// The city of New Corvane: a procedural neo-noir downtown of setback towers,
// gothic spires and skybridges over a grid of neon streets.
// Everything here emits two things: collision shapes in the format the
// motor expects ({x,y,z,w,h,d,yaw,tag,grip}, y at the centre) and merged
// geometry, one mesh per 200 m chunk.

export const LIMIT = 780
const CHUNK = 200
const SPIRE = { x: -60, z: -90 }
const SECOND = { x: 430, z: 380 }

function mulberry(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
const hash2 = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const lerp = (a, b, t) => a + (b - a) * t

// How built-up a place is, 0 at the edges to 1 at the spire.
export function intensity(x, z) {
  const d1 = Math.hypot(x - SPIRE.x, z - SPIRE.z) / 600
  const d2 = Math.hypot(x - SECOND.x, z - SECOND.z) / 330
  const a = Math.max(0, 1 - d1 * d1)
  const b = .78 * Math.max(0, 1 - d2 * d2)
  return clamp(Math.max(a, b) + (noise(x * .006, z * .006) - .5) * .3, 0, 1)
}

// Palettes. Facades are near-black with a cast; light does the drawing.
const FACADES = [[.055, .05, .07], [.07, .06, .085], [.05, .055, .07], [.085, .065, .07], [.06, .05, .055], [.075, .07, .09]]
const BRICK = [[.16, .065, .05], [.12, .075, .065], [.1, .06, .07], [.14, .09, .07]]
const STONE = [.12, .1, .11], DARK = [.035, .032, .045], METAL = [.09, .09, .11], ROOF = [.055, .052, .06]
const NEONS = [[1, .07, .04], [1, .07, .04], [1, .12, .35], [.1, .8, 1], [1, .45, .08], [.6, .15, 1], [1, .07, .04], [.95, .2, .1]]

export function buildCity(seed = 7) {
  const rng = mulberry(seed)
  const R = (a = 0, b = 1) => a + (b - a) * rng()
  const pick = list => list[Math.floor(rng() * list.length)]
  const shapes = []
  const chunks = new Map()
  const towers = [], roofs = [], beacons = [], lamps = [], signs = []

  function chunk(x, z) {
    const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK)
    const key = i + ',' + j
    let b = chunks.get(key)
    if (!b) chunks.set(key, b = new Builder())
    return b
  }
  const far = new Builder()

  // A coarse height map (8 m cells) for line-of-sight questions.
  const HM = 8, HN = Math.ceil((LIMIT * 2 + 200) / HM), heights = new Float32Array(HN * HN)
  const hcell = v => Math.max(0, Math.min(HN - 1, Math.floor((v + LIMIT + 100) / HM)))
  function stamp(x, z, w, d, yaw, top) {
    const r = Math.abs(Math.cos(yaw)) * w / 2 + Math.abs(Math.sin(yaw)) * d / 2
    const q = Math.abs(Math.sin(yaw)) * w / 2 + Math.abs(Math.cos(yaw)) * d / 2
    for (let j = hcell(z - q); j <= hcell(z + q); j++) for (let i = hcell(x - r); i <= hcell(x + r); i++)
      heights[j * HN + i] = Math.max(heights[j * HN + i], top)
  }
  const heightAt = (x, z) => heights[hcell(z) * HN + hcell(x)]

  function solid(x, y0, z, w, h, d, yaw, tag, grip = true, extra) {
    const s = { x, y: y0 + h / 2, z, w, h, d, yaw, tag, grip }
    if (extra) Object.assign(s, extra)
    shapes.push(s)
    if (tag === 'building') stamp(x, z, w, d, yaw, y0 + h)
    return s
  }
  function round(x, y0, z, r, h, tag, grip = true) {
    shapes.push({ x, y: y0 + h / 2, z, r, h, tag, grip })
  }

  // --- the street grid -------------------------------------------------------
  function cuts() {
    const out = []
    let at = -LIMIT, n = 0
    while (at < LIMIT - 40) {
      const width = R(78, 128)
      const end = Math.min(LIMIT, at + width)
      out.push([at, end])
      n++
      // Every few blocks a broad avenue, for long runs down the canyon.
      const street = n % 4 === 2 ? 40 : n % 2 ? 26 : 22
      at = end + street
    }
    return out
  }
  const xs = cuts(), zs = cuts()
  const streetsX = [], streetsZ = []
  for (let i = 0; i < xs.length - 1; i++) streetsX.push([xs[i][1], xs[i + 1][0]])
  for (let j = 0; j < zs.length - 1; j++) streetsZ.push([zs[j][1], zs[j + 1][0]])

  // One slab of ground under everything; its top is the street at y = 0.
  solid(0, -2, 0, LIMIT * 2 + 1200, 2, LIMIT * 2 + 1200, 0, 'ground', false)

  // Roads: segments between intersections carry lane paint (p1 = 1).
  const asphalt = [.035, .035, .042]
  for (const [x0, x1] of streetsX) {
    for (const [z0, z1] of zs) {
      const b = chunk((x0 + x1) / 2, (z0 + z1) / 2)
      const w = x1 - x0
      // uv: along the street (z), across from the centreline (x).
      b.flat(x0, z0, x1, z1, 0, asphalt, [K.ROAD, rng(), 1, w], [z1, -w / 2, z1, w / 2, z0, w / 2, z0, -w / 2])
    }
  }
  for (const [z0, z1] of streetsZ) {
    for (const [x0, x1] of xs) {
      const b = chunk((x0 + x1) / 2, (z0 + z1) / 2)
      const w = z1 - z0
      b.flat(x0, z0, x1, z1, 0, asphalt, [K.ROAD, rng(), 1, w], [x0, w / 2, x1, w / 2, x1, -w / 2, x0, -w / 2])
    }
    for (const [x0, x1] of streetsX) {
      chunk((x0 + x1) / 2, (z0 + z1) / 2).flat(x0, z0, x1, z1, 0, asphalt, [K.ROAD, rng(), 0, 0])
    }
  }
  // Perimeter apron out to the limits and beyond.
  {
    const E = LIMIT + 3400, x0 = xs[0][0], x1 = xs.at(-1)[1], z0 = zs[0][0], z1 = zs.at(-1)[1]
    const g = [.03, .03, .036], s = [K.ROAD, 0, 0, 0]
    far.flat(-E, -E, E, z0, 0, g, s)
    far.flat(-E, z1, E, LIMIT + 40, 0, g, s)
    far.flat(-E, z0, x0, z1, 0, g, s)
    far.flat(x1, z0, E, z1, 0, g, s)
  }

  // --- building kit ---------------------------------------------------------
  const facade = (seedv, col, floor) => [K.FACADE, seedv, col, floor]
  const top = [K.ROOF, 0, 0, 0]
  const stone = [K.STONE, 0, 0, 0]
  const metal = [K.METAL, 0, 0, 0]
  const neon = (strength = 3, flick = 0) => [K.NEON, rng(), strength, flick]

  function beacon(x, y, z, rate = 1, size = .9) {
    chunk(x, z).box(x, y, z, size, size, size, 0, { color: [1, .05, .03], surf: [K.LAMP, rng(), 7, rate] })
    beacons.push(new T.Vector3(x, y + size / 2, z))
  }

  function antenna(x, y, z, h, b) {
    b.box(x, y, z, .5, h, .5, 0, { color: METAL, surf: metal })
    b.box(x, y + h * .55, z, 2.4, .25, .25, 0, { color: METAL, surf: metal })
    b.box(x, y + h * .75, z, .25, .25, 1.8, 0, { color: METAL, surf: metal })
    solid(x, y, z, .6, h, .6, 0, 'prop', true)
    beacon(x, y + h, z, .7 + rng() * .6)
  }

  // Stepped deco crown with a spire.
  function crown(x, y, z, w, d, yaw, color, b, tall = 1) {
    let cw = w, cd = d, cy = y
    const steps = 2 + Math.floor(rng() * 2)
    for (let i = 0; i < steps; i++) {
      cw *= .72; cd *= .72
      const h = Math.min(cw, cd) * R(.25, .45) + 3
      b.box(x, cy, z, cw, h, cd, yaw, { color, surf: stone, top })
      solid(x, cy, z, cw, h, cd, yaw, 'building', true)
      // A neon band at each step for the silhouette at night.
      if (rng() < .7) b.box(x, cy + h - .5, z, cw + .5, .35, cd + .5, yaw, { color: pick(NEONS), surf: neon(2.4) })
      cy += h
    }
    const sh = Math.min(w, d) * R(.6, 1.4) * tall + 12
    b.spire(x, cy, z, Math.min(cw, cd) * .6, sh, yaw, { color: METAL, surf: metal })
    solid(x, cy, z, Math.min(cw, cd) * .35, sh * .55, Math.min(cw, cd) * .35, yaw, 'prop', true)
    beacon(x, cy + sh - .4, z, .8)
    return cy + sh
  }

  // Corner piers and neon edge lines on a tier.
  function dress(x, y0, z, w, h, d, yaw, color, b, glow) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
    const pier = Math.min(w, d) * .07 + .6
    for (const [sx, sz] of corners) {
      const lx = sx * (w / 2), lz = sz * (d / 2)
      const px = x + lx * c + lz * s, pz = z - lx * s + lz * c
      b.box(px, y0, pz, pier, h, pier, yaw, { color: STONE.map(v => v * .8), surf: stone, top })
      if (glow) b.box(px + (sx * c + sz * s) * pier * .5, y0, pz + (-sx * s + sz * c) * pier * .5, .45, h, .45, yaw,
        { color: glow, surf: neon(3.2) })
    }
  }

  // Horizontal ledges every few floors: cheap, and they make a tower read.
  function ledges(x, y0, z, w, h, d, yaw, every, b) {
    for (let y = y0 + every; y < y0 + h - 2; y += every) b.box(x, y, z, w + .9, .55, d + .9, yaw, { color: STONE, surf: stone, top: stone, bottom: stone })
  }

  // Vertical fins along the long faces.
  function fins(x, y0, z, w, h, d, yaw, gap, b, color) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    for (let u = -w / 2 + gap; u < w / 2 - gap * .5; u += gap) {
      for (const sz of [1, -1]) {
        const lx = u, lz = sz * (d / 2 + .35)
        b.box(x + lx * c + lz * s, y0, z - lx * s + lz * c, .35, h, .7, yaw, { color, surf: stone })
      }
    }
  }

  function roofClutter(x, y, z, w, d, yaw, b, many = 1) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const at = (u, v) => [x + u * c + v * s, z - u * s + v * c]
    const n = Math.floor(R(1, 4) * many)
    for (let i = 0; i < n; i++) {
      const u = R(-.35, .35) * w, v = R(-.35, .35) * d
      const [px, pz] = at(u, v)
      const kind = rng()
      if (kind < .3 && w > 16) {
        // Water tank on legs.
        const r = R(2, 3), legs = 3.2
        for (const [a, bb] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.box(px + a * r * .6, y, pz + bb * r * .6, .3, legs, .3, 0, { color: METAL, surf: metal })
        b.prism(px, y + legs, pz, r, r, r * 1.6, 12, { color: [.16, .1, .08], surf: [K.METAL, 0, 0, 0] })
        b.spire(px, y + legs + r * 1.6, pz, r * 1.4, r * .7, Math.PI / 4, { color: [.12, .08, .07], surf: metal })
        round(px, y + legs, pz, r, r * 1.6, 'prop', true)
      } else if (kind < .65) {
        const aw = R(2, 4), ad = R(2, 4), ah = R(1.2, 2.4)
        b.box(px, y, pz, aw, ah, ad, yaw, { color: [.1, .1, .11], surf: metal, top: metal })
        solid(px, y, pz, aw, ah, ad, yaw, 'prop', false)
      } else if (kind < .85) {
        const bw = R(3.5, 5), bh = R(2.6, 3.4)
        b.box(px, y, pz, bw, bh, bw * .8, yaw, { color: STONE, surf: stone, top })
        solid(px, y, pz, bw, bh, bw * .8, yaw, 'building', true)
        // A small lamp over the door.
        const c = Math.cos(yaw), sn = Math.sin(yaw), dz = bw * .4 + .1
        b.box(px + sn * dz, y + 2.3, pz + c * dz, .5, .18, .18, yaw, { color: [1, .55, .2], surf: [K.LAMP, rng(), 2.2, 0] })
      } else if (w > 12) {
        antenna(px, y, pz, R(6, 14), b)
      }
    }
  }

  function parapet(x, y, z, w, d, yaw, b, color) {
    // Under the 0.54 m the runner steps onto: a sprint carries straight over.
    const c = Math.cos(yaw), s = Math.sin(yaw), t = .5, h = .52
    const sides = [[0, d / 2 - t / 2, w, t], [0, -d / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, d - 2 * t], [-w / 2 + t / 2, 0, t, d - 2 * t]]
    for (const [u, v, pw, pd] of sides) {
      const px = x + u * c + v * s, pz = z - u * s + v * c
      b.box(px, y, pz, pw, h, pd, yaw, { color, surf: stone, top: stone })
      solid(px, y, pz, pw, h, pd, yaw, 'parapet', false)
    }
  }

  // A blade sign: a vertical neon slab standing off a facade.
  function blade(x, y, z, nx, nz, b) {
    const h = R(6, 13), color = pick(NEONS)
    const w = .7, out = 1.6
    const px = x + nx * (out / 2 + .2), pz = z + nz * (out / 2 + .2)
    const yaw = Math.atan2(nx, nz)
    b.box(px, y, pz, w, h, out, yaw, { color: [.04, .04, .05], surf: stone, top: stone, bottom: stone })
    // Lit faces either side.
    const tx = nz, tz = -nx
    for (const side of [1, -1]) b.panel(px + tx * side * (w / 2 + .02), y + h / 2, pz + tz * side * (w / 2 + .02), out * .86, h * .92,
      tx * side, tz * side, color, [K.SCREEN, rng(), 3 + Math.floor(rng() * 2), rng()], 0)
    solid(px, y, pz, w, h, out, yaw, 'prop', true)
    signs.push({ x: px, y: y + h / 2, z: pz, color })
  }

  // A holographic billboard flat on a tall face.
  function billboard(x, y, z, nx, nz, w, h, b) {
    b.box(x + nx * .3, y - h / 2 - .5, z + nz * .3, Math.abs(nz) > .5 ? w + 1 : .6, h + 1, Math.abs(nx) > .5 ? w + 1 : .6, 0,
      { color: DARK, surf: stone, top: stone, bottom: stone })
    b.panel(x, y, z, w, h, nx, nz, [1, 1, 1], [K.SCREEN, rng(), Math.floor(rng() * 3), rng()], .65)
    signs.push({ x, y, z, color: [1, .2, .3] })
  }

  // --- archetypes -------------------------------------------------------------
  // Each returns the top height. lot = {x0,x1,z0,z1}.
  function lowrise(lot, H) {
    const x = (lot.x0 + lot.x1) / 2, z = (lot.z0 + lot.z1) / 2
    const w = lot.x1 - lot.x0, d = lot.z1 - lot.z0
    const b = chunk(x, z)
    const color = rng() < .55 ? pick(BRICK) : pick(FACADES)
    const sd = rng(), col = R(2.2, 3.2), floor = R(3.3, 3.8)
    const surf = facade(sd * .4, col, floor)
    b.box(x, 0, z, w, H, d, 0, { color, surf, top, topColor: ROOF })
    solid(x, 0, z, w, H, d, 0, 'building', true)
    // Cornice.
    b.box(x, H - 1.1, z, w + 1, .8, d + 1, 0, { color: STONE, surf: stone, top: stone, bottom: stone })
    parapet(x, H, z, w, d, 0, b, STONE)
    roofClutter(x, H, z, w, d, 0, b)
    roofs.push({ x, y: H, z, w, d })
    // Signs on the street faces.
    if (rng() < .55 && H > 12) {
      const face = Math.floor(rng() * 4)
      const [nx, nz, fx, fz] = [[1, 0, lot.x1, z], [-1, 0, lot.x0, z], [0, 1, x, lot.z1], [0, -1, x, lot.z0]][face]
      const along = (Math.abs(nx) ? d : w) * R(-.3, .3)
      blade(fx + Math.abs(nz) * along, R(5, Math.max(6, H - 15)), fz + Math.abs(nx) * along, nx, nz, b)
    }
    if (rng() < .22 && w > 18 && d > 14) {
      // Rooftop billboard on a steel frame.
      const bw = Math.min(w * .8, 22), bh = bw * .45
      const nz = rng() < .5 ? 1 : -1
      for (const u of [-.35, .35]) b.box(x + u * bw, H, z, .4, 4, .4, 0, { color: METAL, surf: metal })
      b.box(x, H + 4, z, bw, bh, .6, 0, { color: DARK, surf: stone, top: stone, bottom: stone })
      solid(x, H + 4, z, bw, bh, .6, 0, 'prop', true)
      b.panel(x, H + 4 + bh / 2, z + nz * .31, bw * .95, bh * .9, 0, nz, [1, 1, 1], [K.SCREEN, rng(), Math.floor(rng() * 3), rng()], 0)
    }
    return H
  }

  function deco(lot, H, opts = {}) {
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2
    let w = lot.x1 - lot.x0, d = lot.z1 - lot.z0
    const b = chunk(cx, cz)
    const color = pick(FACADES)
    const sd = .4 + rng() * .6, col = R(1.8, 3.6), floor = R(3.6, 4.4)
    const glass = rng() < .3
    const surf = glass ? [K.GLASS, sd, col, floor] : facade(sd, col, floor)
    const tiers = opts.tiers ?? (2 + Math.floor(rng() * 3))
    const glow = rng() < .45 ? pick(NEONS) : null
    const rotate = opts.rotate ?? (rng() < .18 && Math.abs(w - d) < 12)
    let y = 0, yaw = 0
    const fractions = [.5, .24, .14, .08, .04].slice(0, tiers)
    const sum = fractions.reduce((a, b) => a + b, 0)
    for (let t = 0; t < tiers; t++) {
      const h = H * fractions[t] / sum
      if (t > 0) {
        const inset = R(.12, .22)
        w *= 1 - inset; d *= 1 - inset
        if (rotate && t === 1) { yaw = Math.PI / 4; w = d = Math.min(w, d) * .68 }
      }
      b.box(cx, y, cz, w, h, d, yaw, { color, surf, top, topColor: ROOF, vBase: 0 })
      solid(cx, y, cz, w, h, d, yaw, 'building', true)
      if (t === 0 || rng() < .6) dress(cx, y, cz, w, h, d, yaw, color, b, glow)
      if (!glass && rng() < .55) ledges(cx, y, cz, w, h, d, yaw, floor * Math.floor(R(4, 9)), b)
      else if (rng() < .4 && w > 20) fins(cx, y, cz, w, h, d, yaw, R(4, 7), b, color.map(v => v * 1.5))
      // Setback terrace: parapet and a little clutter on each step.
      if (t < tiers - 1) {
        b.box(cx, y + h - .7, cz, w + .8, .7, d + .8, yaw, { color: STONE, surf: stone, top: stone, bottom: stone })
        if (glow && rng() < .5) b.box(cx, y + h - .9, cz, w + 1, .25, d + 1, yaw, { color: glow, surf: neon(2.6) })
        roofs.push({ x: cx, y: y + h, z: cz, w, d, ledge: true })
      }
      y += h
    }
    parapet(cx, y, cz, w, d, yaw, b, STONE)
    const roof = { x: cx, y, z: cz, w, d, yaw }
    roofs.push(roof)
    // Big screens on the face of mid-height towers.
    if (rng() < .35 && H > 70 && H < 260) {
      const face = Math.floor(rng() * 4), fw = lot.x1 - lot.x0, fd = lot.z1 - lot.z0
      const [nx, nz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][face]
      const bw = Math.min(nx ? fd : fw, 34) * .7, bh = bw * R(.5, 1.2)
      const by = R(25, Math.max(30, H * fractions[0] / sum - bh))
      billboard(cx + nx * (fw / 2 + .1), by, cz + nz * (fd / 2 + .1), nx, nz, bw, bh, b)
    }
    let peak = y
    if (opts.crown !== false && (rng() < .75 || opts.crown)) {
      peak = crown(cx, y, cz, w, d, yaw, color, b, opts.tall ?? 1)
      roof.busy = true
    } else if (rng() < .5) {
      roofClutter(cx, y, cz, w, d, yaw, b, 1.5)
      if (rng() < .6) antenna(cx, y, cz, R(12, 30), b)
      roof.busy = true
    } else {
      // A clear deck: a helipad ring and lamps on the corners.
      b.prism(cx, y, cz, Math.min(w, d) * .3, Math.min(w, d) * .3, .06, 32, { color: [1, .08, .04], surf: [K.NEON, .2, 1.3, 0], top: [K.NEON, .2, 1.3, 0] })
      b.prism(cx, y, cz, Math.min(w, d) * .29, Math.min(w, d) * .29, .08, 32, { color: ROOF, surf: top, top })
      for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const bx = cx + a * (w / 2 - 1.6), bz = cz + c * (d / 2 - 1.6)
        b.box(bx, y, bz, .12, 1.4, .12, 0, { color: METAL, surf: metal })
        beacon(bx, y + 1.4, bz, .5, .32)
      }
      roof.pad = true
    }
    towers.push({ x: cx, z: cz, lot, h: y, peak })
    return y
  }

  // Gothic: a shaft with four turrets and a lantern spire.
  function gothic(lot, H) {
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2
    const w = (lot.x1 - lot.x0), d = (lot.z1 - lot.z0)
    const b = chunk(cx, cz)
    const color = pick([[.07, .055, .06], [.06, .05, .055], [.08, .06, .055]])
    const col = R(1.6, 2.4), floor = R(4, 5)
    const surf = facade(.2 + rng() * .3, col, floor)
    const sw = w * .78, sd = d * .78
    // Base podium.
    const ph = Math.min(30, H * .15)
    b.box(cx, 0, cz, w, ph, d, 0, { color, surf, top, topColor: ROOF })
    solid(cx, 0, cz, w, ph, d, 0, 'building', true)
    parapet(cx, ph, cz, w, d, 0, b, STONE)
    roofs.push({ x: cx, y: ph, z: cz, w, d, ledge: true })
    b.box(cx, ph, cz, sw, H - ph, sd, 0, { color, surf, top, topColor: ROOF })
    solid(cx, ph, cz, sw, H - ph, sd, 0, 'building', true)
    ledges(cx, ph, cz, sw, H - ph, sd, 0, floor * 8, b)
    fins(cx, ph, cz, sw, H - ph, sd, 0, R(3, 5), b, color.map(v => v * 1.6))
    // Turrets at the corners, rising past the roof.
    const tw = Math.min(sw, sd) * .16
    const glow = rng() < .6 ? [1, .07, .04] : null
    for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const tx = cx + a * (sw / 2 - tw / 2), tz = cz + c * (sd / 2 - tw / 2)
      const th = H * R(.1, .18) + 6
      b.box(tx, H, tz, tw, th, tw, 0, { color, surf: stone, top })
      solid(tx, H, tz, tw, th, tw, 0, 'building', true)
      b.spire(tx, H + th, tz, tw * 1.05, tw * 2.2, 0, { color: METAL, surf: metal })
      if (glow) b.box(tx, H + th - 1, tz, tw + .4, .3, tw + .4, 0, { color: glow, surf: neon(3) })
    }
    parapet(cx, H, cz, sw, sd, 0, b, STONE)
    roofs.push({ x: cx, y: H, z: cz, w: sw, d: sd })
    const peak = crown(cx, H, cz, sw * .55, sd * .55, 0, color, b, 1.4)
    towers.push({ x: cx, z: cz, lot: { x0: cx - sw / 2, x1: cx + sw / 2, z0: cz - sd / 2, z1: cz + sd / 2 }, h: H, peak })
    return H
  }

  // A round tower ringed with balconies, capped with a dome and mast.
  function rotunda(lot, H) {
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2
    const r = Math.min(lot.x1 - lot.x0, lot.z1 - lot.z0) / 2
    const b = chunk(cx, cz)
    const color = pick(FACADES)
    const surf = [rng() < .5 ? K.GLASS : K.FACADE, .5 + rng() * .5, R(2, 3), R(3.6, 4.2)]
    const glow = pick(NEONS)
    b.prism(cx, 0, cz, r, r, H * .55, 24, { color, surf, top, topColor: ROOF })
    round(cx, 0, cz, r, H * .55, 'building', true)
    const r2 = r * .8
    b.prism(cx, H * .55, cz, r2, r2, H * .45, 24, { color, surf, top, topColor: ROOF, vBase: 0 })
    round(cx, H * .55, cz, r2, H * .45, 'building', true)
    for (let y = 30; y < H - 6; y += R(26, 44)) {
      const rr = y < H * .55 ? r : r2
      b.prism(cx, y, cz, rr + 1.2, rr + 1.2, .6, 24, { color: STONE, surf: stone, top: stone })
      b.prism(cx, y - .25, cz, rr + 1.25, rr + 1.25, .22, 24, { color: glow, surf: neon(2.2), top: false })
    }
    roofs.push({ x: cx, y: H * .55, z: cz, w: r * 1.2, d: r * 1.2, ledge: true })
    // Dome in rings, then the mast.
    let y = H, rr = r2
    for (let i = 0; i < 4; i++) {
      const nr = rr * .74, h = rr * .22
      b.prism(cx, y, cz, rr, nr, h, 24, { color: METAL, surf: metal, top })
      y += h; rr = nr
    }
    round(cx, H, cz, r2 * .7, y - H, 'building', true)
    roofs.push({ x: cx, y: H, z: cz, w: r2, d: r2, round: true })
    antenna(cx, y, cz, R(18, 40), b)
    towers.push({ x: cx, z: cz, lot, h: H, peak: y + 30, round: true })
    return H
  }

  // --- the spire: tallest tower, the city's landmark --------------------------
  function spire(lot) {
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2
    const b = chunk(cx, cz)
    const color = [.06, .05, .065]
    const surf = facade(.93, 2.4, 4.4)
    let w = Math.min(lot.x1 - lot.x0, 90), d = Math.min(lot.z1 - lot.z0, 90)
    const heights = [150, 140, 110, 90, 60]
    let y = 0
    for (let t = 0; t < heights.length; t++) {
      const h = heights[t]
      b.box(cx, y, cz, w, h, d, 0, { color, surf, top, topColor: ROOF, vBase: 0 })
      solid(cx, y, cz, w, h, d, 0, 'building', true)
      dress(cx, y, cz, w, h, d, 0, color, b, [1, .06, .03])
      fins(cx, y, cz, w, h, d, 0, 5.5, b, [.1, .08, .1])
      b.box(cx, y + h - .9, cz, w + 1.4, .9, d + 1.4, 0, { color: STONE, surf: stone, top: stone, bottom: stone })
      b.box(cx, y + h - 1.2, cz, w + 1.6, .3, d + 1.6, 0, { color: [1, .05, .03], surf: neon(3.5) })
      parapet(cx, y + h, cz, w, d, 0, b, STONE)
      roofs.push({ x: cx, y: y + h, z: cz, w, d, ledge: t < heights.length - 1, spire: true })
      y += h
      w *= .78; d *= .78
    }
    const peak = crown(cx, y, cz, w, d, 0, color, b, 3)
    towers.push({ x: cx, z: cz, lot, h: y, peak, spire: true })
    return { top: y, peak }
  }

  // --- blocks -------------------------------------------------------------------
  let spireTop = null
  const spireBlock = (() => {
    let best = null, bd = Infinity
    for (const [x0, x1] of xs) for (const [z0, z1] of zs) {
      const dd = Math.hypot((x0 + x1) / 2 - SPIRE.x, (z0 + z1) / 2 - SPIRE.z)
      if (dd < bd && x1 - x0 > 90 && z1 - z0 > 90) { bd = dd; best = { x0, x1, z0, z1 } }
    }
    return best
  })()

  function split(lot, max, out, depth = 0) {
    const w = lot.x1 - lot.x0, d = lot.z1 - lot.z0
    if ((w <= max && d <= max) || depth > 4) { out.push(lot); return }
    const gap = rng() < .4 ? R(3, 8) : 0
    if (w > d) {
      const m = lot.x0 + w * R(.35, .65)
      split({ ...lot, x1: m - gap / 2 }, max, out, depth + 1)
      split({ ...lot, x0: m + gap / 2 }, max, out, depth + 1)
    } else {
      const m = lot.z0 + d * R(.35, .65)
      split({ ...lot, z1: m - gap / 2 }, max, out, depth + 1)
      split({ ...lot, z0: m + gap / 2 }, max, out, depth + 1)
    }
  }

  const walkColor = [.07, .066, .075]
  for (const [bx0, bx1] of xs) for (const [bz0, bz1] of zs) {
    const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2
    const b = chunk(cx, cz)
    // Sidewalk slab.
    b.box(cx, 0, cz, bx1 - bx0, .18, bz1 - bz0, 0, { color: walkColor, surf: [K.WALK, 0, 0, 0], top: [K.WALK, rng(), 0, 0] })
    solid(cx, 0, cz, bx1 - bx0, .18, bz1 - bz0, 0, 'sidewalk', false)
    // Street lamps along the curb.
    for (const [x0, z0, x1, z1, nx, nz] of [[bx0, bz0, bx1, bz0, 0, -1], [bx0, bz1, bx1, bz1, 0, 1], [bx0, bz0, bx0, bz1, -1, 0], [bx1, bz0, bx1, bz1, 1, 0]]) {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 30)
      for (let i = 1; i < n; i++) {
        const t = i / n
        const px = lerp(x0, x1, t) - nx * .9, pz = lerp(z0, z1, t) - nz * .9
        b.box(px, .18, pz, .22, 7.5, .22, 0, { color: METAL, surf: metal })
        b.box(px + nx * 1.1, 7.6, pz + nz * 1.1, Math.abs(nx) * 2.2 + .25, .22, Math.abs(nz) * 2.2 + .25, 0, { color: METAL, surf: metal, bottom: metal })
        const hot = (i + Math.floor(cx)) % 5 === 0 ? [.25, .8, 1] : [1, .5, .16]
        b.box(px + nx * 2, 7.35, pz + nz * 2, .9, .25, .9, 0, { color: hot, surf: [K.LAMP, rng(), 4.5, 0], bottom: [K.LAMP, 0, 4.5, 0] })
        lamps.push({ x: px + nx * 2, y: 7.3, z: pz + nz * 2, c: hot })
      }
    }
    const inner = { x0: bx0 + 3.5, x1: bx1 - 3.5, z0: bz0 + 3.5, z1: bz1 - 3.5 }
    if (spireBlock && bx0 === spireBlock.x0 && bz0 === spireBlock.z0) {
      spireTop = spire(inner)
      continue
    }
    const I = intensity(cx, cz)
    const roll = rng()
    if (I < .5 && roll < .07) {
      plaza(inner, b)
      continue
    }
    if (I > .62 && roll < .45) {
      // One tower takes the whole block.
      const H = 140 + 330 * Math.pow(I, 2.2) * R(.55, 1.05)
      const kind = rng()
      if (kind < .2) gothic(inner, H)
      else if (kind < .34) rotunda(inner, H * .8)
      else deco(inner, H)
      continue
    }
    const lots = []
    split(inner, I > .55 ? 62 : I > .3 ? 48 : 36, lots)
    for (const lot of lots) {
      const w = lot.x1 - lot.x0, d = lot.z1 - lot.z0
      if (w < 9 || d < 9) continue
      const j = clamp(I + (rng() - .5) * .35, 0, 1)
      if (j > .5 && Math.min(w, d) > 22) {
        const H = 60 + 280 * Math.pow(j, 2) * R(.5, 1.1)
        const kind = rng()
        if (kind < .12 && Math.min(w, d) > 28) rotunda(lot, H)
        else if (kind < .22) gothic(lot, H)
        else deco(lot, H)
      } else {
        const H = j > .3 ? R(26, 62) : R(12, 34)
        lowrise(lot, H)
      }
    }
  }

  function plaza(lot, b) {
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2
    const w = lot.x1 - lot.x0, d = lot.z1 - lot.z0
    b.box(cx, .18, cz, w, .3, d, 0, { color: [.05, .05, .06], surf: [K.WALK, 0, 0, 0], top: [K.WALK, rng(), 0, 0] })
    // A monument: stepped plinth and a needle of light.
    let y = .48
    for (let i = 0; i < 3; i++) {
      const s = 14 - i * 4
      b.box(cx, y, cz, s, 1.2, s, 0, { color: STONE, surf: stone, top: stone })
      solid(cx, y, cz, s, 1.2, s, 0, 'prop', true)
      y += 1.2
    }
    b.box(cx, y, cz, 2, 34, 2, Math.PI / 4, { color: [.06, .05, .06], surf: stone })
    solid(cx, y, cz, 2, 34, 2, Math.PI / 4, 'prop', true)
    b.box(cx, y, cz, 2.3, 34, .2, Math.PI / 4, { color: [1, .07, .04], surf: neon(3) })
    b.spire(cx, y + 34, cz, 2.6, 6, Math.PI / 4, { color: METAL, surf: metal })
    beacon(cx, y + 40, cz, 1.2)
    // Trees: dark crowns.
    for (let i = 0; i < 8; i++) {
      const tx = cx + R(-.4, .4) * w, tz = cz + R(-.4, .4) * d
      if (Math.hypot(tx - cx, tz - cz) < 12) continue
      b.box(tx, .48, tz, .5, 3, .5, 0, { color: [.05, .04, .03], surf: stone })
      b.prism(tx, 3, tz, 2.6, .6, 6, 7, { color: [.03, .05, .045], surf: [K.STONE, 0, 0, 0], top: stone })
    }
  }

  // --- skybridges between towers facing across a street -------------------------
  const big = towers.filter(t => t.h > 110 && !t.round)
  for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
    const a = big[i], c = big[j]
    const A = a.lot, C = c.lot
    const ox = Math.min(A.x1, C.x1) - Math.max(A.x0, C.x0)
    const oz = Math.min(A.z1, C.z1) - Math.max(A.z0, C.z0)
    let gapX = Math.max(A.x0, C.x0) - Math.min(A.x1, C.x1)
    let gapZ = Math.max(A.z0, C.z0) - Math.min(A.z1, C.z1)
    const lo = Math.min(a.h, c.h)
    if (rng() > .45) continue
    const y = R(45, lo * .7)
    const bw = R(7, 10), bh = R(4.5, 6.5)
    let built = null
    if (oz > 16 && gapX > 14 && gapX < 48) {
      const z = (Math.max(A.z0, C.z0) + Math.min(A.z1, C.z1)) / 2
      const x0 = Math.min(A.x1, C.x1), x1 = Math.max(A.x0, C.x0)
      // Reach in to the actual faces (towers step back above the base).
      const len = x1 - x0 + 14
      built = { x: (x0 + x1) / 2, z, w: len, d: bw }
    } else if (ox > 16 && gapZ > 14 && gapZ < 48) {
      const x = (Math.max(A.x0, C.x0) + Math.min(A.x1, C.x1)) / 2
      const z0 = Math.min(A.z1, C.z1), z1 = Math.max(A.z0, C.z0)
      built = { x, z: (z0 + z1) / 2, w: bw, d: z1 - z0 + 14 }
    }
    if (!built) continue
    const b = chunk(built.x, built.z)
    b.box(built.x, y, built.z, built.w, bh, built.d, 0, { color: [.05, .05, .06], surf: [K.GLASS, .95, 2.2, bh], top, bottom: stone })
    b.box(built.x, y - .4, built.z, built.w + .2, .4, built.d + .2, 0, { color: STONE, surf: stone, top: stone, bottom: stone })
    b.box(built.x, y - .7, built.z, built.w * (built.w > built.d ? .96 : .1), .2, built.d * (built.d > built.w ? .96 : .1), 0,
      { color: pick(NEONS), surf: neon(3), bottom: neon(3) })
    solid(built.x, y - .4, built.z, built.w, bh + .4, built.d, 0, 'building', true)
    roofs.push({ x: built.x, y: y + bh, z: built.z, w: built.w, d: built.d, bridge: true })
  }

  // --- the far city: silhouettes past the limits ----------------------------------
  for (let i = 0; i < 1300; i++) {
    const a = rng() * Math.PI * 2
    const r = LIMIT + 140 + 2700 * Math.pow(rng(), 1.6)
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (z > LIMIT + 120 && Math.abs(x) < 2600) continue // the bay
    const near = 1 - (r - LIMIT) / 2600
    const w = R(30, 90), d = R(30, 90), H = R(40, 160) + 380 * Math.pow(rng(), 3) * (0.4 + near)
    const color = [.05, .045, .06]
    far.box(x, 0, z, w, H, d, 0, { color, surf: facade(rng() * .4, R(2, 4), R(4, 6)), top })
    if (rng() < .5) far.box(x, H, z, w * .6, H * .2, d * .6, 0, { color, surf: facade(rng() * .4, R(2, 4), R(4, 6)), top })
    if (rng() < .3) {
      far.box(x, H, z, 1.2, H * .25 + 20, 1.2, 0, { color: METAL, surf: metal })
      far.box(x, H + H * .25 + 20, z, 2, 2, 2, 0, { color: [1, .05, .03], surf: [K.LAMP, rng(), 7, .8] })
    }
  }
  // The bay to the south and the long bridge across it.
  far.flat(-6000, LIMIT + 40, 6000, 6000, -1.5, [.02, .02, .03], [K.WATER, 0, 0, 0])
  {
    const bz = LIMIT + 700, deck = 32
    far.box(0, deck, bz, 5200, 2.5, 22, 0, { color: [.04, .04, .05], surf: stone, top, bottom: stone })
    far.box(0, deck - 1.4, bz, 5200, .3, 22.4, 0, { color: [1, .45, .15], surf: [K.NEON, .3, 2, 0] })
    for (const tx of [-1100, 1100]) {
      for (const side of [-1, 1]) {
        far.box(tx, -1.5, bz + side * 10, 6, 210, 6, 0, { color: [.05, .04, .05], surf: stone, top })
        far.box(tx, 200, bz + side * 10, 2, 8, 2, 0, { color: [1, .05, .03], surf: [K.LAMP, .5, 8, .6] })
      }
      far.box(tx, 150, bz, 6, 6, 26, 0, { color: [.05, .04, .05], surf: stone, top, bottom: stone })
    }
    // Cables as chains of thin boxes: a parabola across the main span,
    // straight runs down to the anchorages.
    const cable = x => Math.abs(x) <= 1100 ? deck + 6 + 194 * (x / 1100) ** 2 : deck + 6 + 194 * (1 - (Math.abs(x) - 1100) / 1300)
    for (const side of [-1, 1]) for (let i = 0; i < 80; i++) {
      const xa = -2400 + i * 60, xb = xa + 60
      const ya = cable(xa), yb = cable(xb)
      const len = Math.hypot(60, yb - ya), mid = (xa + xb) / 2
      // A thin box tilted along the run: build it from a yawed box per step.
      far.box(mid, (ya + yb) / 2 - .3, bz + side * 10, len, .6, .6, 0, { color: [1, .3, .1], surf: [K.NEON, .1, 1.4, 0] })
    }
  }

  // Build meshes.
  const groups = []
  for (const [key, b] of chunks) if (b.count) groups.push({ key, geometry: b.geometry() })
  groups.push({ key: 'far', geometry: far.geometry() })

  // Spawn on a high deck with open air ahead and a clear view of the spire.
  let candidates = roofs.filter(r => r.pad && !r.yaw && r.y > 170 && r.y < 360 && r.w > 18 && r.d > 18)
  if (!candidates.length) candidates = roofs.filter(r => !r.ledge && !r.bridge && !r.spire && r.y > 150 && r.y < 380 && r.w > 18 && r.d > 18)
  const spireH = spireTop ? spireTop.top : 500
  function vista(r) {
    const dx = SPIRE.x - r.x, dz = SPIRE.z - r.z, dist = Math.hypot(dx, dz)
    if (dist < 160 || dist > 520) return -1
    let blocked = 0
    for (let k = 1; k < 40; k++) {
      const u = k / 40
      const x = r.x + dx * u, z = r.z + dz * u
      if (Math.hypot(x - SPIRE.x, z - SPIRE.z) < 60) break
      const sight = r.y + 2 + (spireH * .75 - r.y) * u
      if (heightAt(x, z) > sight) blocked++
    }
    // Room to fall: nothing near roof height in the first 90 m ahead.
    let room = 0
    for (let k = 1; k <= 12; k++) {
      const u = (Math.min(r.w, r.d) / 2 + 2 + k * 7.5) / dist
      if (heightAt(r.x + dx * u, r.z + dz * u) < r.y - 25) room++
    }
    return room * 3 - blocked * 5 + r.y * .02 - Math.abs(dist - 300) * .01
  }
  let spawn = candidates[0] || roofs.filter(r => !r.spire && r.y < 400).sort((a, b) => b.y - a.y)[0]
  let best = -Infinity
  for (const r of candidates) {
    const score = vista(r)
    if (score > best) { best = score; spawn = r }
  }
  const sdx = SPIRE.x - spawn.x, sdz = SPIRE.z - spawn.z
  // Stand near the edge that faces the spire, clear of anything mid-roof.
  const sl = Math.hypot(sdx, sdz) || 1
  const reach = Math.min(spawn.w, spawn.d) / 2 - 3.2
  const sx = spawn.x + sdx / sl * reach, sz = spawn.z + sdz / sl * reach

  return {
    shapes, groups, towers, roofs, beacons, lamps, signs, bounds: { x0: -LIMIT - 10, x1: LIMIT + 10, z0: -LIMIT - 10, z1: LIMIT + 10 },
    spawn: { position: [sx, spawn.y + .05, sz], heading: Math.atan2(sdx, sdz), view: Math.atan2(-sdx, -sdz) },
    spire: { x: SPIRE.x, z: SPIRE.z, ...spireTop },
    streets: { xs, zs, streetsX, streetsZ }
  }
}
