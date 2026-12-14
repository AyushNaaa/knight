import { annex, avenue, grid, halfRoad, kiln, kilnRows, streetAt } from './street/map.js'

// All dimensions are world metres. This plan feeds the streets, water,
// camera map, vehicle spawn candidates and the limits of free flight.
const core=grid(true)
const annexWest=annex.avenues[0]+1, annexEast=annex.avenues.at(-1)-1
const annexEnd=annex.crossings.at(-1)-1
export const originalLimits=[
  {west:-929,east:953,north:-1272,south:1218},
  {west:annexWest,east:annexEast,north:1218,south:annexEnd}
]
export const limits=[...originalLimits,
  {west:953,east:1303,north:-999,south:-135},
  {west:953,east:2287,north:-135,south:1385},
  {west:annexEast,east:953,north:1218,south:1385}
]
export const bounds={west:-929,east:2287,north:-1272,south:annexEnd}
export const area=plan=>plan.reduce((sum,r)=>sum+(r.east-r.west)*(r.south-r.north),0)

export const islands=[
  {name:'Meridian',label:[40,634],outline:[
    [core.left,-135],[1016,-135],[1016,1280],[annex.right,1280],[annex.right,annex.bottom],
    [annex.left,annex.bottom],[annex.left,1280],[core.left,1280]
  ]},
  {name:'Vesper',label:[-55,-945],outline:[
    [-948,-1283],[972,-1283],[972,-999],[1303,-999],[1303,-662],[-948,-662]
  ]},
  {name:'Kiln',label:[1718,598],outline:[
    [1263,-135],[2287,-135],[2287,1163],[2205,1163],[2205,1311],
    [2123,1311],[2123,1385],[1181,1385],[1181,1311],[1099,1311],[1099,15],[1263,15]
  ]}
]

// Keep the hot path free of polygon allocations. The lower basin below the
// elevated railway stays wet even though the rails carry traffic above it.
export function waterAt(x,z){
  if(z<= -662) return x< -948 || z< -1283 || x>(z< -999?972:1303)
  if(z< -135) return true
  if(x<=1016) return x<core.left || z>1280 && (x<annex.left || x>annex.right || z>annex.bottom)
  return z>1385 || x<(z<15?1263:z>1311?1181:1099) || x>(z>1311?2123:z>1163?2205:2287)
}

export const roads=[]
function road(x1,z1,x2,z2,width=14,bridge=false){
  roads.push({x1,z1,x2,z2,width,bridge})
}
for(const x of core.avenues) road(x,-120,x,annex.avenues.includes(x)?1663:1219,18)
for(const z of core.crossings) road(-931,z,955,z,2*halfRoad(z))
for(const z of annex.crossings) road(annexWest-1,z,annexEast+1,z,12)
for(let i=0;i<=16;i++)road(-932+118*i,-1267,-932+118*i,-691)
for(let n=0;n<=6;n++){
  const z=-691-96*n
  // The two halves of the civic plaza share a pedestrian court.
  if(n===2){road(-932,z,602,z);road(720,z,956,z)}
  else road(-932,z,956,z)
}
// The extension opens east through the stone parapet.
for(const z of [-979,-883,-787,-691])road(956,z,1283,z)
for(const x of [1065,1174,1283])road(x,-979,x,-691)

for(const {left,right,first,last} of kiln){
  for(let k=left;k<=right;k++)
    road(avenue(k),streetAt(first),avenue(k),streetAt(last+1),18)
}
const last=kilnRows.at(-1)
for(const [i,row] of [...kilnRows,{...last,z:last.end}].entries()){
  const prev=kilnRows[i-1]??row
  road(avenue(Math.min(row.left,prev.left)),row.z,avenue(Math.max(row.right,prev.right)),row.z,2*halfRoad(row.z))
}

export const crossings=[
  {name:'West Arch',x1:-767,z1:-691,x2:-767,z2:-120,rise:23,style:'bow'},
  {name:'Gantry Sound',x1:1283,z1:-691,x2:1283,z2:-120,rise:24,style:'fan'},
  {name:'North Cut',x1:955,z1:109,x2:1119,z2:109,rise:5,style:'truss'},
  {name:'Glass Reach',x1:955,z1:479,x2:1119,z2:479,rise:5,style:'bow'},
  {name:'South Cut',x1:955,z1:997,x2:1119,z2:997,rise:5,style:'truss'}
]
for(const c of crossings)road(c.x1,c.z1,c.x2,c.z2,17.2,true)
// The diagonal heritage crossing carries trains of local traffic through
// sealed tunnels. Only the centre promenade connects to the streets.
road(-398,146,661,-883,31.72,true)
export const landmarks=[
  {x:94,z:294,name:'Summit'},
  {x:422,z:1450,name:'High Gardens'},
  {x:-165,z:-1123,name:'Exchange'},
  {x:661,z:-1050,name:'Radio Hall'},
  {x:1734,z:514,name:'Arc Works'},
  {x:1898,z:958,name:'Helix'},
  {x:1406,z:218,name:'Dry Dock'},
  {x:-657,z:-165,name:'Sail Loft'}
]
