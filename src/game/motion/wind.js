import { annex } from '../../world/street/map.js'
import { limits } from '../../world/atlas.js'

// Each inlet cuts a corner out of the total flight envelope. Resolve the
// short side of an incoming turn instead of pushing against the seam of
// two adjacent districts. Reuse the same four planes throughout a step.
function coast() {
  const [old,park,port,kiln]=limits
  const edges=[['x',0,1],['x',0,-1],['z',0,1],['z',0,-1]]
  function locate({x,z}){
    let west=old.west,east=kiln.east,north=old.north,south=park.south
    if(z<port.north && old.east-x>z-port.north)east=old.east
    else if(x>old.east)north=port.north
    if(z<kiln.north && port.east-x>z-kiln.north)east=Math.min(east,port.east)
    else if(x>port.east)north=kiln.north
    if(z>old.south && x-park.west>old.south-z)west=park.west
    else if(x<park.west)south=old.south
    if(z>kiln.south && park.east-x>kiln.south-z)east=park.east
    else if(x>park.east)south=kiln.south
    edges[0][1]=west
    edges[1][1]=east
    edges[2][1]=north
    edges[3][1]=south
    return edges
  }
  return locate
}

// Keep directional input intact at the shoreline and district edges.
// Slow the outward component without turning the player.
export function winds({expanded,borough,crossing,archipelago}) {
  const district=archipelago?coast():null
  const east = crossing || borough ? 953 : expanded ? 380 : 219
  const north = crossing || borough ? 1218 : expanded ? 553 : 260
  const base = [
    ['x',24-east,1], ['x',east,-1],
    ['z',crossing ? -1272 : -134,1], ['z',north,-1]
  ]
  // The inland quarter is a narrower rectangle joined to the far edge.
  // Together they form a T, so the edges that apply depend on where you are.
  const inland = borough ? {
    west:annex.avenues[0]+1, east:annex.avenues.at(-1)-1, end:annex.crossings.at(-1)-1
  } : null
  const far = ['z',inland?.end,-1]
  const within = [['x',inland?.west,1], ['x',inland?.east,-1], base[2], far]
  const mouth = [base[0], base[1], base[2], far]
  let edges = base

  function locate(p) {
    if(district){ edges=district(p); return }
    if (!inland) return
    const beside = Math.max(inland.west-p.x,p.x-inland.east)
    if (beside < 0) edges = p.z > north ? within : mouth
    // Past both rectangles by a step: hold to whichever is nearer.
    else edges = p.z-north > beside ? within : base
  }

  function leaving(p,s) {
    locate(p)
    return edges.some(([axis,limit,sign]) => {
      const speed = axis === 'x' ? s.vx : s.vz
      return speed*sign < -1.5 && (p[axis]+speed*1.55-limit)*sign < 0
    })
  }

  function boundary(p,heading) {
    locate(p)
    for (const [axis,limit,sign] of edges) {
      if ((p[axis]-limit)*sign < 8 && heading[axis]*sign < -.23) return true
    }
    return false
  }

  function wind(p,v,dt,air,heading) {
    locate(p)
    for (const [axis,limit,sign] of edges) {
      const distance = (p[axis]-limit)*sign
      const room = Math.max(0,distance)
      // A bow can push a swimmer beyond the current. Ease back in once
      // the hull has passed, preserving any faster inward stroke.
      if (distance < 0 && crossing && axis === 'x' && p.z < -135 && p.z > -662) {
        const speed = Math.min(5,-distance*3)
        v.x = sign*Math.max(v.x*sign,speed)
        continue
      }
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
    if (p.y > 480 && v.y > 0) v.y -= dt*(p.y-480)*3
  }
  return {leaving,wind,boundary}
}
