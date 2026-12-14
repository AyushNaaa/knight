// City limits for the motor. Adapted from swing's wind.js (MIT, Thompson Labs LLC):
// the same soft edges, on a plain rectangle taken from ctx.bounds.
// Directional input stays intact at the edge; only the outward component slows.
export function winds({bounds={x0:-900,x1:900,z0:-900,z1:900},ceiling=820}={}) {
  const edges = [
    ['x',bounds.x0,1], ['x',bounds.x1,-1],
    ['z',bounds.z0,1], ['z',bounds.z1,-1]
  ]

  function leaving(p,s) {
    return edges.some(([axis,limit,sign]) => {
      const speed = axis === 'x' ? s.vx : s.vz
      return speed*sign < -1.5 && (p[axis]+speed*1.55-limit)*sign < 0
    })
  }

  function boundary(p,heading) {
    for (const [axis,limit,sign] of edges) {
      if ((p[axis]-limit)*sign < 8 && heading[axis]*sign < -.23) return true
    }
    return false
  }

  function wind(p,v,dt,air,heading) {
    for (const [axis,limit,sign] of edges) {
      const distance = (p[axis]-limit)*sign
      const room = Math.max(0,distance)
      const out = -v[axis]*sign
      if (out <= 0) continue
      const speed = air ? Math.sqrt(2*54*room) : room/dt
      const target = Math.min(out,speed,room/dt)
      if (target < out && heading[axis]*sign < -.23) {
        const k = target/out
        v.x *= k
        v.z *= k
      } else v[axis] = -sign*target
    }
    if (p.y > ceiling && v.y > 0) v.y -= dt*(p.y-ceiling)*3
  }
  return {leaving,wind,boundary}
}
