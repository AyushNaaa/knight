import { Batch } from '../batch.js'
import { crossings } from '../atlas.js'
import { asphalt } from '../street/map.js'
import { landmarkAir } from './wires.js'
import { watch } from './visibility.js'

const steel={kind:'iron', color:0x384156}, alloy={kind:'zinc',color:0xb4a2a5}
const red={kind:'paint',color:0xad213b}, girder={kind:'iron',color:0x201b31}
const basalt={kind:'stone',color:0x68576a}, tar={kind:'asphalt',color:0x403848}
const edge={kind:'light',color:0xff132d,glow:1.65}
const ice={kind:'light',color:0xffeff4,glow:1.35}
const white={kind:'paint',color:0xdacac2}, yellow={kind:'paint',color:0xffab5f}
const sides=[-1,1]

// Local +Z goes from the first shore to the second. A straight approach
// leaves turning room at every junction. The same sampled sine curve
// forms the pavement, its climbable collision and both guard rails.
export function profile({x1,z1,x2,z2,rise}) {
  const length=Math.hypot(x2-x1,z2-z1), run=length-22
  const dx=(x2-x1)/length,dz=(z2-z1)/length
  const y=s=>asphalt+.018+rise*Math.sin(Math.PI*s/run)**2
  const point=(x,s)=>[x1+dx*(11+s)+dz*x,z1+dz*(11+s)-dx*x]
  return {run,dx,dz,y,point,yaw:Math.atan2(dx,dz),count:Math.ceil(run/7.5)}
}

export function span(ctx,road,b,trim){
  const {run,dx,dz,y,point,yaw,count}=profile(road)
  const [x0,z0]=point(0,0)
  b.push(x0,0,z0,yaw)
  trim.push(x0,0,z0,yaw)
  const at=(x,s,h=0)=>[x,y(s)+h,s]
  function box(x,h,s,w,height,d,style,tag='bridge',grip=true){
    b.box(x,h,s,w,height,d,style)
    const [cx,cz]=point(x,s)
    ctx.solid(cx,h,cz,w,height,d,{yaw,tag,grip})
  }
  function track(x,start,end,lo,hi,w,h,grip=true){
    const [cx,cz]=point(x,(start+end)/2)
    ctx.solid(cx,(lo+hi)*.5,cz,w,h,end-start+.003,{slope:(hi-lo)/(end-start),yaw,tag:'bridge',grip})
  }
  function stripe(a,s,t,width,offset,color){
    const w=width/2
    b.quad(at(a-w,t,offset),at(a+w,t,offset),at(a+w,s,offset),at(a-w,s,offset),color)
  }
  for(let i=0;i<count;i++){
    const a=run*i/count,c=run*(i+1)/count
    stripe(0,a,c,17.2,0,tar)
    stripe(0,a,c,17.2,-1.25,girder)
    track(0,a,c,y(a)-.625,y(c)-.625,17.2,1.25)
    b.box(0,y(a)-1.34,a,17.5,.41,.48,red)
    for(const sign of sides){
      const x=8.24*sign
      b.quad(at(sign*8.6,a),at(sign*8.6,c),at(sign*8.6,c,-1.25),at(sign*8.6,a,-1.25),steel)
      stripe(sign*.16,a,c,.093,.017,yellow)
      stripe(sign*3.85,a+.42,c-2.61,.139,.019,white)
      stripe(sign*7.36,a,c,.16,.022,white)
      track(x,a,c,y(a)+.64,y(c)+.64,.66,1.28,false)
      b.beam(at(x,a,.33),at(x,c,.33),.67,.65,basalt)
      b.beam(at(x,a,1.18),at(x,c,1.18),.24,.22,alloy)
      b.beam(at(x,a,-.84),at(x,c,-.84),1.27,.73,steel)
      b.beam(at(x+sign*.6,a,-.84),at(x+sign*.6,c,-.84),.22,.22,edge)
      b.box(x,y(a)+.92,a,.19,.56,.23,alloy)
      trim.beam(at(x,a,.83),at(x,c,.83),.068,.084,steel)
      trim.beam(at(x-sign*.34,a,.49),at(x-sign*.34,c,.49),.048,.049,white)
      for(let j=0;j<5;j++){
        const s=a+j*(c-a)/5
        trim.box(x,y(s)+.84,s,.079,.6,.091,steel)
        trim.box(x-sign*.345,y(s)+.4,s,.026,.157,.286,j%2?edge:ice)
      }
      if(i%4===2){
        const top=y(a)+7.5
        box(x,top-3.23,a,.17,6.46,.17,steel,'pole',false)
        b.beam([x,top-.98,a],[x-sign*2.2,top,a],.17,.19,steel)
        b.box(x-sign*2.33,top,a,1.54,.18,.39,alloy)
        b.box(x-sign*2.33,top-.13,a,1.46,.11,.32,ice)
        trim.box(x+sign*.237,top-1.15,a,.47,2.32,.06,red)
        trim.box(x+sign*.237,top-1.15,a,.152,1.79,.079,edge)
        ctx.light?.(x0+dx*a+dz*(x-sign*2.3),top-.21,z0+dz*a-dx*(x-sign*2.3),10,0xffdbe9,.78)
      }
    }
  }
  // The dry docks have shorter lattice draw spans. On the two long
  // crossings the bearings sit well outside all the passenger ship lanes.
  const long=run>300
  const foot=run*(long?.095:.145)
  for(const s of [foot,run-foot]){
    const h=y(s)-1.47
    box(0,(h-26)/2,s,22,h+26,7.4,basalt,'pier')
    box(0,h-.54,s,23.2,1.08,8.37,alloy,'pier')
    for(const sign of sides){
      const x=sign*10.11
      b.box(x,h-1,s,1.1,2,9.11,steel)
      b.box(x,h-1.01,s,1.27,.23,9.27,edge)
    }
  }
  if(road.style==='fan'){
    // The red fans are doubled. Their offset silhouettes read separately
    // on approach from either shore and create a changing moiré in flight.
    for(const u of [.21,.79]){
      const s=run*u,top=119
      for(const sign of sides){
        const x=sign*12.9
        box(x,(top-25)/2,s,5.32,top+25,7.23,steel)
        box(x,-19,s,7.1,12,10,basalt,'pier')
        box(x,top+1,s,5.66,2.04,8.04,red)
        b.rod([x,top+2,s],[x,top+7,s],.54,ice,8,.21)
        for(const t of sides){
          b.box(x+2.38*sign,57,s+t*3.62,.51,127,.45,edge)
          for(let k=1;k<=11;k++){
            const q=s+t*(t*(u-.5)>0?.192:.283)*run*k/11
            b.rod([x,top-24+k*2,s+3.45*t],at(9*sign,q),.193,k%3?alloy:red,5,.174,false)
          }
        }
      }
      for(const h of [51,92,112]){
        box(0,h,s,22.67,3,4.22,steel)
        b.box(0,h,s,21.44,.52,4.58,ice)
      }
    }
  }else if(road.style==='bow'){
    const steps=long?48:22, height=long?81:23
    const crown=s=>y(s)+.59+height*(1-((s-run*.5)/(.5*run-foot))**2)
    for(let j=0;j<steps;j++){
      const a=foot+(run-2*foot)*j/steps,t=foot+(run-2*foot)*(j+1)/steps
      const lo=crown(a),hi=crown(t),r=long?1.67:.92
      for(const sign of sides){
        const x=sign*10.03
        b.beam([x,lo,a],[x,hi,t],r,r,red)
        track(x,a,t,lo,hi,r,r)
        b.beam([x,lo+r*.52,a],[x,hi+r*.52,t],.25,.26,edge)
        b.rod(at(8.6*sign,a),[x,lo,a],.121,alloy,5,.118,false)
        if(j%2===1) b.beam([x,lo,a],[x,hi-3.6,t],.51,.51,steel)
      }
      if(j%3===0 && lo>y(a)+13){
        box(0,lo,a,19.89,1.31,.94,steel)
        b.box(0,lo-.72,a,10.39,.16,.43,ice)
      }
    }
  }else{
    for(const sign of sides){
      const x=9.51*sign
      for(let j=0;j<12;j++){
        const a=foot+(run-2*foot)*j/12,c=foot+(run-2*foot)*(j+1)/12
        const [h,k]=j%2?[12,0]:[0,12]
        b.beam(at(x,a,h),at(x,c,k),.68,.69,red)
        b.beam(at(x,a,12),at(x,c,12),.84,.92,steel)
        track(x,a,c,y(a)+12,y(c)+12,.84,.92)
        if(j%2===1){
          box(0,y(a)+12,a,19.7,.93,.74,steel)
          b.box(0,y(a)+11.5,a,12.7,.16,.35,edge)
        }
      }
    }
  }
  b.pop()
  trim.pop()
}

export function interchange(ctx){
  const b=new Batch()
  // Quay caps support the street mesh at the same elevation as the bridge ramps.
  const quay=(left,right,north,south)=>{
    const x=(left+right)/2,z=(north+south)/2,w=right-left,d=south-north
    ctx.solid(x,asphalt-2,z,w,4,d,{tag:'ground',grip:false})
    b.box(x,asphalt-2.035,z,w,4,d,basalt)
  }
  // Vesper's streets normally use the motor's implicit floor. Give the
  // short quay approach a physical slab too, for casts and wheel probes.
  quay(-776,-758,-701,-678)
  quay(972,1303,-999,-662)
  quay(1263,2287,-135,15)
  quay(1099,2287,15,1163)
  quay(1099,2205,1163,1311)
  quay(1181,2123,1311,1385)
  for(const road of crossings){
    const trim=new Batch()
    span(ctx,road,b,trim)
    const mesh=trim.build(ctx,{name:road.name+' · guard fittings',shadow:false})
    const {boundingSphere:bound}=mesh.geometry
    if(!bound)mesh.geometry.computeBoundingSphere()
    const {center,radius}=mesh.geometry.boundingSphere
    ctx.tick((t,dt,camera)=>{mesh.visible=camera.position.distanceToSquared(center)<(radius+170)**2})
  }
  const steelwork=b.build(ctx,{name:'Gantry Sound · inter-island crossings',aerial:landmarkAir})
  steelwork.userData.bridgeReflection=true
  watch(ctx,steelwork)
}
