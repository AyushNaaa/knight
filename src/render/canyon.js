// A dimmer neighbourhood under the cornices. Measure the cover of the
// largest roofs in overlapping directions so turning a corner or passing
// under a narrow antenna cannot flick a light switch.
import {MathUtils} from 'three'
const {min,max,sqrt,exp}=Math
const {smoothstep}=MathUtils

export function canyon(shapes){
  const towers=[]
  for(const s of shapes){
    if(s.tag!=='building'||s.w*s.d<180||s.h<10)continue
    const top=s.y+s.h*.5
    if(top<44)continue
    towers.push({x:s.x,z:s.z,top,r:min(39,sqrt(s.w*s.d)*.5)})
  }
  let print=0,fall=0
  return function shade(p,velocity,dt){
    let e=0,w=0,n=0,s=0
    const lead=min(45,max(0,-velocity.y)*.44)
    for(let i=0;i<towers.length;i++){
      const b=towers[i],dx=b.x-p.x,dz=b.z-p.z
      const h=b.top-p.y+lead
      if(h<0)continue
      const d2=dx*dx+dz*dz
      if(d2>22500)continue
      const d=sqrt(4+d2)
      const a=smoothstep(h,0,24+.51*d)*(1-smoothstep(d-b.r,26,133))
      const x=dx/d,z=dz/d
      e=max(e,a*x)
      w=max(w,-a*x)
      n=max(n,a*z)
      s=max(s,-a*z)
    }
    const cover=smoothstep(e+w+n+s,.45,3.28)
    // A long drop puts the luminous signs on the key side of the figure.
    // Hold that key a moment as the line comes tight.
    const draw=smoothstep(-velocity.y,49,96)
    fall=dt?draw+(fall-draw)*exp(-dt*(draw<fall?1.43:4.5)):draw
    // Under the cornices the evening drops toward night, and a long drop
    // between towers takes it most of the way: light and dark by turns.
    const key=cover*(.31+.52*fall)+.115*fall
    print=dt?key+(print-key)*exp(-dt*(key>print?4.3:3.25)):key
    return print
  }
}
