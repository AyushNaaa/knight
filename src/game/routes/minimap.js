const tiers = [30,80,150,250]
// The street, in metres: heights on the map count from here.
const street = -19.2

// Which band of the roofs a height above the street falls in.
export function band(height) {
  let i = 0
  while (i < tiers.length && height >= tiers[i]) i++
  return i
}

// The buildings' footprints, taken once from the collision shapes while the
// city still holds them: x, z, half width, half depth, the turn of each and
// its height above the street, lowest first, so a tower is painted over
// the podium it stands on.
export function footprints(shapes=[]) {
  const out = []
  for (const s of shapes) {
    if (s.player === false || s.dynamic || s.vx || s.vz) continue
    const h = s.h || 0, top = (s.y || 0)+h/2
    const w = s.w ?? 2*(s.r||0), d = s.d ?? 2*(s.r||0)
    // Solid blocks that stand up out of the street, not props, decks or trim.
    if (h < 6 || top < -12 || w*d < 60 || /^(trim|prop|sign|pier|rail|bridge|awning|canopy|pole|spar|ship)$/.test(s.tag||'')) continue
    out.push([s.x,s.z,w/2,d/2,s.yaw||0,top-street])
  }
  out.sort((a,b)=>a[5]-b[5])
  return new Float32Array(out.flat())
}
