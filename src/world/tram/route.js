// Manhattan-bound chainage s is positive. In the local frame a point
// at chainage s has coordinates [u,y,-s]. Heights use the world datum.
export const start=[231,21,-130], end=[400,62,-720]
export const pylons=[[-265,84],[-511,84]] // world z and cable height
export const sags=[2,13,6]
export const yaw=Math.atan2(start[0]-end[0],start[2]-end[2])
const c=Math.cos(yaw),q=Math.sin(yaw)
export const length=(start[2]-end[2])/c
export const tracks=[-4.25,4.25], wires=tracks.flatMap(u=>[u-.48,u+.48])
export const diameter=.18
export const flat=9
export const towers=pylons.map(([z,y])=>({s:(start[2]-z)/c,y}))
export const stations=[{s:0,y:start[1]},{s:length,y:end[1]}]
export const knots=[{s:flat,y:start[1]},...towers,{s:length-flat,y:end[1]}]
export const world=(u,y,s)=>[start[0]+u*c-s*q,y,start[2]-u*q-s*c]
export const chords=[]
function add(a,b){
  const d=b.s-a.s
  chords.push({s:(a.s+b.s)*.5,y:(a.y+b.y)*.5,d,slope:(a.y-b.y)/d,a,b})
}
add(stations[0],knots[0])
for(let i=0;i<sags.length;i++){
  const a=knots[i],b=knots[i+1],count=Math.ceil((b.s-a.s)/7)
  let last=a
  for(let j=1;j<=count;j++){
    const t=j/count
    const to={s:a.s+(b.s-a.s)*t,y:a.y+(b.y-a.y)*t-4*sags[i]*t*(1-t)}
    add(last,to)
    last=to
  }
}
add(knots.at(-1),stations[1])
// The cabin head follows the same straight segments as the strands.
export function height(s){
  const ch=chords.find(v=>s<=v.b.s)||chords.at(-1)
  return ch.y+ch.slope*(ch.s-s)
}
export function cableSolids(ctx){
  for(const ch of chords)for(const u of wires)
    ctx.solid(...world(u,ch.y,ch.s),diameter,diameter,ch.d+.008,
      {yaw,slope:ch.slope,grip:true,tag:'bridge'})
}
