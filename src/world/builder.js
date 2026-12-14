import * as T from 'three'

// Surface kinds understood by the world shader (see render/world.glsl.js).
export const K = {
  FACADE: 0,   // walls with procedural windows (p1 = column width, p2 = floor height)
  ROOF: 1,     // tar and concrete tops
  NEON: 2,     // emissive tube, colour = light, p1 = strength, p2 = flicker seed
  STONE: 3,    // cornices, fins, trim: no windows
  METAL: 4,    // spires, masts, tanks, rails
  ROAD: 5,     // asphalt with lane paint (uv = along, across)
  WALK: 6,     // sidewalk
  GLASS: 7,    // curtain wall: all glass, mullion grid (p1, p2 as facade)
  LAMP: 8,     // pure light (beacons, lamp heads); p1 = strength, p2 = blink rate
  SCREEN: 9,   // animated billboard, uv 0..1, p1 = program, p2 = hue
  WATER: 10,
  STORE: 11    // street-level shopfront band (uv like facade)
}

const v3 = new T.Vector3(), n3 = new T.Vector3()

// Accumulates one merged, indexed mesh per city chunk. Every vertex carries
// a base colour and a surface record that the shader decodes.
export class Builder {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.surf = []; this.idx = []
    this.count = 0
  }

  vertex(p, n, u, v, c, s) {
    this.pos.push(p.x, p.y, p.z)
    this.nor.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.col.push(c[0], c[1], c[2])
    this.surf.push(s[0], s[1], s[2], s[3])
    return this.count++
  }

  // Four corners counter-clockwise seen from the front, with uvs.
  quad(a, b, c, d, n, uvs, color, surf) {
    const i = this.vertex(a, n, uvs[0], uvs[1], color, surf)
    this.vertex(b, n, uvs[2], uvs[3], color, surf)
    this.vertex(c, n, uvs[4], uvs[5], color, surf)
    this.vertex(d, n, uvs[6], uvs[7], color, surf)
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  // An oriented box. y0 is the base, yaw as in three.js (local +X -> (cos,0,-sin)).
  // opts: color, surf (side record), top (record for the top face, or false),
  // bottom (record or false), uvBase: v origin for facade floors, faces: mask.
  box(x, y0, z, w, h, d, yaw, opts) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const hw = w / 2, hd = d / 2, y1 = y0 + h
    const P = (lx, y, lz) => new T.Vector3(x + lx * c + lz * s, y, z - lx * s + lz * c)
    const N = (lx, ly, lz) => new T.Vector3(lx * c + lz * s, ly, -lx * s + lz * c)
    const color = opts.color, side = opts.surf
    const vb = opts.vBase ?? y0
    const faces = opts.faces ?? 63
    const v0 = y0 - vb, v1 = y1 - vb
    // Centre the window grid on each face so columns never split at a corner.
    const col = side[0] === K.FACADE || side[0] === K.GLASS || side[0] === K.STORE ? side[2] : 0
    const off = len => col > 0 ? -((len % col) / 2) : 0
    // +X face (spans local z from +hd to -hd seen from outside)
    if (faces & 1) {
      const o = off(d)
      this.quad(P(hw, y0, hd), P(hw, y0, -hd), P(hw, y1, -hd), P(hw, y1, hd), N(1, 0, 0),
        [o, v0, d + o, v0, d + o, v1, o, v1], color, side)
    }
    if (faces & 2) {
      const o = off(d)
      this.quad(P(-hw, y0, -hd), P(-hw, y0, hd), P(-hw, y1, hd), P(-hw, y1, -hd), N(-1, 0, 0),
        [o, v0, d + o, v0, d + o, v1, o, v1], color, side)
    }
    if (faces & 4) {
      const o = off(w)
      this.quad(P(-hw, y0, hd), P(hw, y0, hd), P(hw, y1, hd), P(-hw, y1, hd), N(0, 0, 1),
        [o, v0, w + o, v0, w + o, v1, o, v1], color, side)
    }
    if (faces & 8) {
      const o = off(w)
      this.quad(P(hw, y0, -hd), P(-hw, y0, -hd), P(-hw, y1, -hd), P(hw, y1, -hd), N(0, 0, -1),
        [o, v0, w + o, v0, w + o, v1, o, v1], color, side)
    }
    if ((faces & 16) && opts.top !== false) {
      const t = opts.top || side
      const a = P(-hw, y1, hd), b = P(hw, y1, hd), cc = P(hw, y1, -hd), dd = P(-hw, y1, -hd)
      this.quad(a, b, cc, dd, N(0, 1, 0), [a.x, a.z, b.x, b.z, cc.x, cc.z, dd.x, dd.z], opts.topColor || color, t)
    }
    if ((faces & 32) && opts.bottom) {
      const a = P(-hw, y0, -hd), b = P(hw, y0, -hd), cc = P(hw, y0, hd), dd = P(-hw, y0, hd)
      this.quad(a, b, cc, dd, N(0, -1, 0), [a.x, a.z, b.x, b.z, cc.x, cc.z, dd.x, dd.z], color, opts.bottom)
    }
  }

  // A vertical prism with `sides` faces (a cylinder when sides is large).
  // r1 at the base, r2 at the top. cap: record for the top or false.
  prism(x, y0, z, r1, r2, h, sides, opts) {
    const color = opts.color, side = opts.surf
    const vb = opts.vBase ?? y0
    const y1 = y0 + h, rot = opts.rot ?? 0
    const circumference = 2 * Math.PI * Math.max(r1, r2)
    for (let i = 0; i < sides; i++) {
      const a0 = rot + i / sides * Math.PI * 2, a1 = rot + (i + 1) / sides * Math.PI * 2
      const am = (a0 + a1) / 2
      const slope = (r1 - r2) / h
      n3.set(Math.cos(am), slope, Math.sin(am)).normalize()
      const p0 = new T.Vector3(x + Math.cos(a0) * r1, y0, z + Math.sin(a0) * r1)
      const p1 = new T.Vector3(x + Math.cos(a1) * r1, y0, z + Math.sin(a1) * r1)
      const p2 = new T.Vector3(x + Math.cos(a1) * r2, y1, z + Math.sin(a1) * r2)
      const p3 = new T.Vector3(x + Math.cos(a0) * r2, y1, z + Math.sin(a0) * r2)
      const u0 = i / sides * circumference, u1 = (i + 1) / sides * circumference
      // Faces wind clockwise around +Y here, so emit them reversed.
      this.quad(p1, p0, p3, p2, n3.clone(), [u1, y0 - vb, u0, y0 - vb, u0, y1 - vb, u1, y1 - vb], color, side)
    }
    if (opts.top !== false && r2 > 0.01) {
      const t = opts.top || side
      const centre = new T.Vector3(x, y1, z)
      const up = new T.Vector3(0, 1, 0)
      for (let i = 0; i < sides; i++) {
        const a0 = rot + i / sides * Math.PI * 2, a1 = rot + (i + 1) / sides * Math.PI * 2
        const p0 = new T.Vector3(x + Math.cos(a0) * r2, y1, z + Math.sin(a0) * r2)
        const p1 = new T.Vector3(x + Math.cos(a1) * r2, y1, z + Math.sin(a1) * r2)
        const i0 = this.vertex(centre, up, x, z, opts.topColor || color, t)
        this.vertex(p1, up, p1.x, p1.z, opts.topColor || color, t)
        this.vertex(p0, up, p0.x, p0.z, opts.topColor || color, t)
        this.idx.push(i0, i0 + 1, i0 + 2)
      }
    }
  }

  // A pyramid / spire: square base w, apex at height h.
  spire(x, y0, z, w, h, yaw, opts) {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2
    const P = (lx, y, lz) => new T.Vector3(x + lx * c + lz * s, y, z - lx * s + lz * c)
    const apex = new T.Vector3(x, y0 + h, z)
    const base = [P(hw, y0, hw), P(hw, y0, -hw), P(-hw, y0, -hw), P(-hw, y0, hw)]
    for (let i = 0; i < 4; i++) {
      const a = base[i], b = base[(i + 1) % 4]
      const e1 = v3.subVectors(b, a).clone(), e2 = n3.subVectors(apex, a).clone()
      const n = e2.cross(e1).normalize().negate()
      const i0 = this.vertex(a, n, 0, 0, opts.color, opts.surf)
      this.vertex(b, n, w, 0, opts.color, opts.surf)
      this.vertex(apex, n, w / 2, h, opts.color, opts.surf)
      this.idx.push(i0, i0 + 1, i0 + 2)
    }
  }

  // A flat quad facing direction n (unit, horizontal), centred at (x,y,z).
  panel(x, y, z, w, h, nx, nz, color, surf, lift = 0.05) {
    const tx = -nz, tz = nx
    const cx = x + nx * lift, cz = z + nz * lift
    const a = new T.Vector3(cx - tx * w / 2, y - h / 2, cz - tz * w / 2)
    const b = new T.Vector3(cx + tx * w / 2, y - h / 2, cz + tz * w / 2)
    const c = new T.Vector3(cx + tx * w / 2, y + h / 2, cz + tz * w / 2)
    const d = new T.Vector3(cx - tx * w / 2, y + h / 2, cz - tz * w / 2)
    this.quad(b, a, d, c, new T.Vector3(nx, 0, nz), [0, 0, 1, 0, 1, 1, 0, 1], color, surf)
  }

  // A horizontal quad (roads, walks), uv supplied per corner.
  flat(x0, z0, x1, z1, y, color, surf, uvs) {
    const a = new T.Vector3(x0, y, z1), b = new T.Vector3(x1, y, z1)
    const c = new T.Vector3(x1, y, z0), d = new T.Vector3(x0, y, z0)
    this.quad(a, b, c, d, new T.Vector3(0, 1, 0), uvs || [x0, z1, x1, z1, x1, z0, x0, z0], color, surf)
  }

  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3))
    g.setAttribute('surf', new T.Float32BufferAttribute(this.surf, 4))
    g.setIndex(this.count > 65535 ? new T.Uint32BufferAttribute(this.idx, 1) : new T.Uint16BufferAttribute(this.idx, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
