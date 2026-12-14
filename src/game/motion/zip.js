import { Vector3, MathUtils } from 'three'

const { clamp, smoothstep } = MathUtils

// How far a zip line reaches, and the burst it gives.
export const ZIP = {
  time:.3, wait:.85, charges:2, reach:72,
  // A straight zip adds a little pace. Turning with one spends some.
  floor:36, gain:6, cap:66, surge:.32, fall:.6,
  // Perches: how far and how steep a point can be, and the launch off it.
  near:9, far:64, above:17, below:30, window:.3, late:.2, brisk:30,
  haulReach:112, haulHeight:119
}

// Things too low or too slight to perch on, and street dressing.
const skip = new Set(['ground','sidewalk','paving','park','yard','awning','canopy','parked','threshold',
  'stoop','step','tread','stairs','trim','casing','chair','seat','bench','table','planter','basket','case',
  'cargo','tripod','telescope','freight','vessel','ship','barge','buoy','spar'])

// Two cable moves share the same collision checks. A cast looks for a high
// lip. A second jump aims for a short, flatter pull to an actual surface.
export function zipline(geo,body,p,v,action) {
  const origin = new Vector3(), dir = new Vector3(), to = new Vector3(), perch = new Vector3()
  const near = [], spot = new Vector3(), from = new Vector3()
  let charges = ZIP.charges, wait = 0, age = 0, burst = 0, pace = 0, hand = 1
  let press = Infinity, span = 0, spring = 0, arrival = 0, target = null, entry = 0

  function reset() {
    charges = ZIP.charges
    wait = spring = 0
    press = Infinity
    target = null
  }

  // A line, the ground or a wall gives the zips back.
  function restore() { charges = ZIP.charges }
  function tick(dt) {
    wait -= dt
    spring -= dt
  }
  const ready = () => wait <= 0 && charges > 0

  function standable(x,y,z) {
    const floor = body.below(x,y+.4,z,.8)
    return !!floor && Math.abs(floor.y-y) < .05 && body.clear(x,y,z)
  }

  // The point on a solid's top nearest to where the line of sight
  // crosses it, a boot's width in from the edge.
  function top(s,ox,oz,dx,dz) {
    const {cos:c,sin:q} = s
    if (s.r) {
      const inset = Math.max(0,s.r-.42)
      const rx = ox-s.x, rz = oz-s.z, d = Math.hypot(rx,rz)
      spot.set(s.x+rx/d*inset,0,s.z+rz/d*inset)
    } else {
      // Clip the sight line against the footprint in its own frame.
      const w = Math.max(0,s.w*.5-.42), d = Math.max(0,s.d*.5-.42)
      const u = (ox-s.x)*c-(oz-s.z)*q, n = (ox-s.x)*q+(oz-s.z)*c
      const du = dx*c-dz*q, dn = dx*q+dz*c
      let t = Math.max(0,-(u*du+n*dn))
      let enter = -Infinity
      if (Math.abs(du) > 1e-6) enter = Math.max(enter,((du > 0 ? -w : w)-u)/du)
      if (Math.abs(dn) > 1e-6) enter = Math.max(enter,((dn > 0 ? -d : d)-n)/dn)
      if (enter > 0 && Math.abs(u+du*enter) <= w+1e-6 && Math.abs(n+dn*enter) <= d+1e-6) t = enter
      const pu = clamp(u+du*t,-w,w), pn = clamp(n+dn*t,-d,d)
      spot.set(s.x+pu*c+pn*q,0,s.z-pu*q+pn*c)
    }
    spot.y = geo.top(s,spot.x,spot.z)
    return spot
  }

  // Look along the heading for a place to stand: the near edge of a
  // roof, a tank, a mast, the top of a ledge.
  function find(heading,fast,haul=false,pitch=0) {
    const {x,y,z} = p
    const dx = heading.x, dz = heading.z, reach = haul ? ZIP.haulReach : ZIP.far
    const above = haul ? ZIP.haulHeight : ZIP.above, below = haul ? -5 : ZIP.below
    const ax = x+dx*reach, az = z+dz*reach
    let best = Infinity
    target = null
    for (const s of geo.query(Math.min(x,ax)-14,Math.min(z,az)-14,Math.max(x,ax)+14,Math.max(z,az)+14,
      near,y-below,y+above)) {
      if (s.dynamic || !s.player || !s.roof || s.slope || s.stairs || skip.has(s.tag)) continue
      if (s.maxY < -12.5 || s.maxY > y+above || s.maxY < y-below) continue
      const slim = Math.min(s.w,s.d)
      // A mast or post has to stand clear of what it is fixed to.
      if (slim < .8 && Math.max(s.w,s.d) < 1.6 && s.h < 2.4) continue
      const at = top(s,x,z,dx,dz)
      const rx = at.x-x, rz = at.z-z
      const ahead = rx*dx+rz*dz, across = Math.abs(rx*dz-rz*dx)
      if (ahead < (haul ? 2.2 : ZIP.near) || ahead > reach || across > (haul ? 3.2+.095*ahead : 1.4+.06*ahead)) continue
      const rise = at.y-y
      // Too steep a pull, up or down, is a climb or a dive instead.
      if (!haul && (rise > 4+.55*ahead || rise < -(6+.9*ahead))) continue
      // At speed the line is wanted for the burst. Only a point near the
      // level of the flight is worth giving that up for.
      if (fast && rise < -(4+.12*ahead)) continue
      const cost = haul ? across*.6+Math.hypot(ahead,rise)*.035+
        14*Math.abs(Math.atan2(rise,ahead)-clamp(.4-pitch,.15,1.42)) :
        across*.5+ahead*.08+Math.abs(rise+4)*.11+(slim < .8 ? -1.5 : 0)
      if (cost >= best || !standable(at.x,at.y,at.z)) continue
      // An edge has open air in front of it. A step in a wall does not.
      if (!body.clear(at.x-dx*1.5,at.y+.1,at.z-dz*1.5)) continue
      origin.set(x,y+1.28,z)
      to.set(at.x,at.y+1.2,at.z)
      if (geo.occluded(origin,to,s.id)) continue
      best = cost
      perch.copy(at)
      target = s
    }
    return target
  }

  function engage() {
    age = 0
    press = Infinity
    hand = -hand
    action.hand = hand
    wait = ZIP.wait
    --charges
  }

  function start(heading,haul=false,pitch=0) {
    const speed = Math.hypot(v.x,v.z)
    const along = speed > 1 ? (v.x*heading.x+v.z*heading.z)/speed : 1
    dir.set(heading.x,0,heading.z).normalize()
    entry = speed
    if (find(dir,speed > ZIP.brisk,haul,pitch)) {
      engage()
      to.subVectors(perch,p)
      span = to.length()
      pace = clamp(Math.max(v.length(),40)+8,48,78)
      arrival = span/pace+.18
      action.anchor = perch.clone()
      return 'point'
    }
    if (haul) return null
    // Keep most of the pace through a turn. A straight zip adds a little,
    // and the line turns part of a fall into travel as it levels out.
    const carried = Math.hypot(speed*(.75+.25*Math.max(0,along)),ZIP.fall*Math.max(0,-v.y))
    burst = clamp(Math.max(ZIP.floor,carried)+ZIP.gain,0,ZIP.cap)
    // No surface means no thrust and no spent charge.
    origin.copy(p).y += 1.28
    to.copy(origin).addScaledVector(dir,ZIP.reach)
    to.y += 7
    const hit = geo.cast(origin,to,.1,false)
    const length = origin.distanceTo(to)
    if (hit >= length-.001 || hit < 4) return null
    engage()
    span = Math.min(hit,length)
    to.sub(origin).multiplyScalar(span/length).add(origin)
    action.anchor = to.clone()
    return 'zip'
  }

  // The burst: swing the travel onto the line and level off the fall.
  function pull(dt) {
    age += dt
    // Snap onto the line, surge, and ease back to the pace it leaves.
    const k = 1-Math.exp(-dt*26)
    const surge = burst*(1+ZIP.surge*Math.sin(Math.PI*Math.min(1,age/ZIP.time)))
    v.x += (dir.x*surge-v.x)*k
    v.z += (dir.z*surge-v.z)*k
    v.y += clamp(2.5-v.y,-dt*240,dt*300)
    origin.copy(p).y += 1.28
    // The line is spent when its time is up or its end is near.
    return age < ZIP.time && (span >= ZIP.reach || origin.distanceTo(action.anchor) > 7)
  }

  // Travel to the perch: fast and nearly straight, rising over its lip.
  function travel(dt,jumped) {
    age += dt
    if (jumped && age > .09) press = age
    to.subVectors(perch,p)
    const left = Math.hypot(to.x,to.z)
    // Come in above the edge, then settle onto it. A perch overhead is
    // climbed to first, clear of the face below its lip.
    to.y += Math.min(left*.5,1.3+.5*Math.max(0,to.y))
    const distance = to.length()
    const reel = pace*(.24+.76*smoothstep(age,0,.23))
    if (distance <= reel*dt*1.05 || age > arrival+.5) return false
    v.copy(to).multiplyScalar(reel/distance)
    return true
  }

  // Did the jump come as the feet reached the point? Timing within the
  // window grades the spring, best at the moment of contact.
  function timing() {
    if (press === Infinity) return 0
    return 1-.5*smoothstep(age-press,.1,ZIP.window)
  }
  const armed = () => press !== Infinity && age-press <= ZIP.window

  // Set the feet on the point. The caller decides between perch and spring.
  function arrive() {
    if (p.distanceToSquared(perch)>4) return false
    from.copy(p)
    p.copy(perch)
    if (!body.clear(p.x,p.y,p.z)) {
      p.copy(from)
      return false
    }
    spring = ZIP.late
    return true
  }

  // Spring off the point along the heading, graded by timing.
  function launch(heading,quality) {
    // Never less than the pace brought to the point.
    const carry = clamp(Math.max(pace*(.35+.3*quality)+10+14*quality,entry*(.9+.25*quality)),26,70)
    v.set(heading.x*carry,13+11*quality,heading.z*carry)
    spring = 0
    press = Infinity
    charges = ZIP.charges
    wait = Math.min(wait,.35)
    return carry
  }

  return {reset,restore,tick,ready,start,pull,travel,timing,armed,arrive,launch,
    get late() { return spring > 0 }, get point() { return perch }, get age() { return age }}
}
