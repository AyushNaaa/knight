// Each sailing keeps its own slot while crossing x=0 and both boundaries
// of the playable district. Reset a slot only out past the headlands.
export const routes = [
  {name:'Evening ferry', x:38, z:-298, halfLength:20.8, vx:4.53, scale:1, spacing:983, count:7},
  {name:'Express ferry', x:341, z:-437, halfLength:18, vx:-6.24, scale:1, spacing:1114, count:7},
  {name:'Harbor tug', x:-13, z:-240, halfLength:13.6, vx:-2.16, scale:1, spacing:3020, count:3},
  {name:'Crane tender', x:-257, z:-365, halfLength:10.8, vx:2.89, scale:.8, spacing:3020, count:3},
  {name:'Water taxi', x:-304, z:-570, halfLength:9.3, vx:6.86, scale:1, spacing:1575, count:3, taxi:true}
]

// Audio, riders and the drawn boats share one absolute clock. Callers
// stepping every simulation tick can recycle their own array of records.
export function sailings(t, out = []) {
  let id = 0
  for (let index = 0; index < routes.length; index++) {
    const {x,z,vx,scale,halfLength,spacing,count} = routes[index]
    const span = spacing*count
    for (let k=0; k<count; k++,id++) {
      const ship = out[id] ??= {id,index,z,vx,scale,halfLength,ferry:index<2 || !!routes[index].taxi}
      const offset = x + t*vx + k*spacing
      ship.x = offset - span*Math.floor(offset/span+.5)
    }
  }
  return out
}
