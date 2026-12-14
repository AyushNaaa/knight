// The inland elevated line. It runs east and west above the cross street
// south of the raised park, through the row houses and the towers, from
// one car barn to the other. Kept high, so the street beneath is clear.
export const line = {
  z: 1589,
  bay: 82/3,
  // Underside of every girder and cap beam: fourteen metres over the road.
  under: -5.2,
  deck: -2.5,
  floor: -2.45,
  columns: 6.6,
  truss: 5,
  tracks: 2.25,
  speed: 15
}

// Bents stand every third of a block, one pair either side of each avenue.
const first = 82*-8+39+1/3, count = 59
export const bents = Array.from({length:count},(_,i) => first+i*line.bay)
export const west = bents[0], east = bents.at(-1)

// Two services, each two trains on a fixed clock. A train between the car
// barns is visible; one inside them is parked far below the street, so the
// number of moving supports never changes.
const cars = [6,5], period = 120, gap = 60
export function schedule(t) {
  const boxes = []
  for (let s = 0; s < 2; s++) {
    const direction = s ? -1 : 1, w = cars[s]*18.6
    const z = line.z+direction*line.tracks
    const run = east-west+w, loop = line.speed*period
    for (let i = 0; i < 2; i++) {
      const travelled = ((t+i*gap+s*37)*line.speed%loop+loop)%loop
      const inside = travelled < run
      const centre = direction > 0 ? west-w*.5+travelled : east+w*.5-travelled
      boxes.push({
        x:centre, y:inside ? line.floor+1.8 : -400, z, w, h:3.6, d:3.05,
        vx:inside ? direction*line.speed : 0, vz:0, yaw:0, r:0,
        line:s, direction, inside,
        tag:'train', roof:true, grip:false, camera:true, player:true
      })
    }
  }
  return boxes
}
