import {Vector3, MathUtils} from 'three'
import {limits,roads,waterAt} from '../../world/atlas.js'
import {asphalt} from '../../world/street/map.js'

const {min,max,abs,cos,sin,sign,hypot,exp}=Math
const {clamp}=MathUtils
export const ease=(a,b,rate,dt)=>b+(a-b)*exp(-rate*dt)
const halfWidth=1.182,halfLength=2.674,axle=1.57,track=.913
const gears=[17.3,27.6,39.8,51.6,65,81.5]
const inside=(x,z,pad=0)=>limits.some(b=>x>=b.west+pad&&x<=b.east-pad&&z>=b.north+pad&&z<=b.south-pad)

// A street may be above the player or on the far side of a building.
// The caller still checks the final path before allowing an entry.
export function parking(p,yaw){
  const result=[]
  const ux=sin(yaw), uz=cos(yaw)
  for (const r of roads) {
    if(r.bridge)continue
    const x=r.x2-r.x1,z=r.z2-r.z1,d=hypot(x,z)
    const dx=x/d,dz=z/d
    const t=clamp((p.x-r.x1)*dx+(p.z-r.z1)*dz,4,d-4)
    const a=r.x1+dx*t,b=r.z1+dz*t
    const forward=dx*ux+dz*uz
    result.push({r,a,b,dx,dz,t,d,forward,score:hypot(a-p.x,b-p.z)+2.5*(1-abs(forward))})
  }
  result.sort((a,b)=>a.score-b.score)
  const points=[]
  for (const {r,a,b,dx,dz,t,d,forward} of result.slice(0,7)) {
    const lane=min(2.2,r.width*.158)
    const direction=forward>=0 ? 1 : -1
    for (const shift of [0,3.45,-3.45,7,-7,12,-12,18,-18]) {
      if(t+shift<3 || t+shift>d-3)continue
      for(const side of [-direction,direction,0]){
        const x=a+dx*shift+dz*side*lane,z=b+dz*shift-dx*side*lane
        if(!inside(x,z,5))continue
        const gap=hypot(p.x-x,p.z-z)
        // Keep at least a pilot's width between the request and the body.
        const longitudinal=abs((p.x-x)*dx+(p.z-z)*dz)
        const lateral=abs((p.x-x)*dz-(p.z-z)*dx)
        if(longitudinal<halfLength+.54&&lateral<halfWidth+.54)continue
        points.push({x,y:asphalt,z,yaw:Math.atan2(dx*direction,dz*direction),
          score:gap+(side!==-direction?.8:0)+3*(1-abs(forward))})
      }
    }
  }
  return points.sort((a,b)=>a.score-b.score)
}

// Separating-axis test in the horizontal plane. Return the minimum
// translation vector so a glancing collision leaves tangent speed intact.
function obstacle(s,p,fx,fz,side=0) {
  // Above the canopy, only the swept tips at the rear occupy space.
  const W=side?.13:halfWidth,D=side?.21:halfLength
  const x=p.x-s.x+(side?side*1.064*fz-2.414*fx:0)
  const z=p.z-s.z-(side?side*1.064*fx+2.414*fz:0)
  let depth=Infinity,nx=0,nz=0
  if(s.r) {
    const u=x*fz-z*fx,v=x*fx+z*fz
    const du=u-clamp(u,-W,W),dv=v-clamp(v,-D,D)
    const d=hypot(du,dv)
    if(d>=s.r)return null
    if(d>1e-8)return {depth:s.r-d,nx:(du*fz+dv*fx)/d,nz:(dv*fz-du*fx)/d}
    // The centre of a thin post is inside the rectangle.
    if(W-abs(u)<D-abs(v))return {depth:W-abs(u)+s.r,nx:fz*(sign(u)||1),nz:-fx*(sign(u)||1)}
    return {depth:D-abs(v)+s.r,nx:fx*(sign(v)||1),nz:fz*(sign(v)||1)}
  }
  function axis(a,b){
    const support=W*abs(fz*a-fx*b)+D*abs(fx*a+fz*b)
    const other=.5*(s.w*abs(s.cos*a-s.sin*b)+s.d*abs(s.sin*a+s.cos*b))
    const offset=x*a+z*b
    const gap=support+other-abs(offset)
    if(gap<=0)return false
    if(gap<depth){
      depth=gap
      nx=offset>=0?a:-a
      nz=offset>=0?b:-b
    }
    return true
  }
  if(axis(fz,-fx)&&axis(fx,fz)&&axis(s.cos,-s.sin)&&axis(s.sin,s.cos))return {depth,nx,nz}
  return null
}

export function chassis(geo,isWater=waterAt) {
  const p=new Vector3(), v=new Vector3(), candidate=new Vector3()
  const nearby=[],heights=[0,0,0,0],travel=[0,0,0,0]
  const car={position:p,velocity:v,travel,drive,place,canPark,reset}
  let ratio,shift,yawRate,reversing,spring,rollRate,pitchRate

  function reset(){
    Object.assign(car,{yaw:0,speed:0,gear:'1',rpm:920,brake:0,throttle:0,slip:0,steer:0,spin:0,
      squat:0,lean:0,heave:0,pitch:0,roll:0,impact:0,reach:12,opening:0})
    v.set(0,0,0)
    travel.fill(0)
    ratio=shift=yawRate=reversing=spring=rollRate=pitchRate=0
  }

  function around(point){
    const {x,y,z}=point
    geo.query(x-3,z-3,x+3,z+3,nearby,y-.83,y+2.18)
  }

  // The base street is implicit in the walking motor too. Sample the four
  // tyre contact patches against kerbs and *actual* pitched bridge panels.
  function ground(x,y,z){
    if(!inside(x,z))return -Infinity
    let h=isWater(x,z)?-Infinity:asphalt
    for(const s of nearby){
      if(s.dynamic||!s.player||s.maxY<h||s.minX>x||s.maxX<x||s.minZ>z||s.maxZ<z)continue
      if(s.tag!=='bridge'&&s.maxY>asphalt+.196)continue
      const hit=geo.top(s,x,z)
      if(hit<=h||hit>y+.46)continue
      const dx=x-s.x,dz=z-s.z
      if(abs(dx*s.cos-dz*s.sin)>s.w*.5+.002||abs(dx*s.sin+dz*s.cos)>s.d*.5+.002)continue
      h=hit
    }
    return h
  }

  function support(at,fx,fz){
    const {x,y,z}=at
    for(let i=0;i<4;i++){
      const a=i%2===0?track:-track,b=i<2?axle:-axle
      const height=ground(x+fx*b+fz*a,y,z+fz*b-fx*a)
      // Stop at an open quay, the map edge, or an unsupported drop.
      if(abs(height-y)>.49)return false
      heights[i]=height
    }
    at.y=(heights[0]+heights[1]+heights[2]+heights[3])*.25
    return true
  }

  function sit(){
    const slope=(heights[0]+heights[1]-heights[2]-heights[3])/(4*axle)
    const cant=(heights[0]-heights[1]+heights[2]-heights[3])/(4*track)
    car.pitch=Math.atan(slope)
    car.roll=Math.atan(cant)
    for(let i=0;i<4;i++){
      const along=i<2?axle:-axle,across=i%2===0?track:-track
      travel[i]=clamp(heights[i]-p.y-along*slope-across*cant,-.12,.12)
    }
  }

  function blocked(at,fx,fz){
    let deepest=null
    for(const s of nearby){
      if(!s.player||s.maxY<at.y+.191||s.minY>at.y+1.62)continue
      const top=geo.top(s,at.x,at.z)
      // The next ramp begins under the nose before the centre of the
      // chassis reaches its seam. Compare the ramp with the pitched body
      // at that seam. A raised guard still stands above this clearance.
      // Only driveable bridge panels carry the wheels up the grade.
      // Applying that allowance to stoops lets the nose clip into steps.
      const reach=s.tag==='bridge'&&s.slope ? Math.max(0,abs((at.x-s.x)*s.sin+(at.z-s.z)*s.cos)-s.d*.5) : 0
      const underside=geo.bottom(s,at.x,at.z)-at.y
      if(top<=at.y+.195+abs(s.slope)*reach||underside>1.62)continue
      const normal=underside<=1.35?obstacle(s,at,fx,fz):
        obstacle(s,at,fx,fz,1)??obstacle(s,at,fx,fz,-1)
      if(normal&&(!deepest||normal.depth>deepest.depth)){
        normal.vx=s.vx
        normal.vz=s.vz
        deepest=normal
      }
    }
    return deepest
  }

  function canPark(point) {
    const fx=sin(point.yaw),fz=cos(point.yaw)
    candidate.copy(point)
    around(candidate)
    return support(candidate,fx,fz)&&!blocked(candidate,fx,fz)
  }

  function place(point){
    if(!canPark(point))return false
    reset()
    p.copy(candidate)
    car.yaw=point.yaw
    sit()
    return true
  }

  function move(dt,turn){
    const yaw=car.yaw+turn,fx=sin(yaw),fz=cos(yaw)
    candidate.copy(p).addScaledVector(v,dt)
    around(candidate)
    for(let i=0;i<5;i++){
      if(!support(candidate,fx,fz))break
      const collision=blocked(candidate,fx,fz)
      if(!collision){
        car.yaw=yaw
        spring-=clamp((candidate.y-p.y)*32,-.74,.74)
        p.copy(candidate)
        sit()
        return
      }
      const {nx,nz,depth,vx,vz}=collision
      candidate.x+=nx*(depth+.002)
      candidate.z+=nz*(depth+.002)
      const normal=(v.x-vx)*nx+(v.z-vz)*nz
      if(normal<0){
        const bounce=normal< -7?1.09:1.
        v.x-=bounce*normal*nx
        v.z-=bounce*normal*nz
        car.impact=max(car.impact,-normal)
        yawRate*=.54
      }
      around(candidate)
    }
    // A quay, or a vehicle pinned between solids. Preserve the last
    // supported pose rather than correcting up a wall or into the water.
    car.impact=max(car.impact,hypot(v.x,v.z))
    v.set(0,0,0)
    yawRate=0
  }

  function drive(dt,input={}){
    const x=clamp(input.x||0,-1,1), y=clamp(input.y||0,-1,1)
    const fx=sin(car.yaw),fz=cos(car.yaw)
    const speed=car.speed, pace=abs(speed), drift=!!input.jump
    const slowing=y*speed<-.025
    if(slowing)reversing=.23
    else reversing=max(0,reversing-dt)
    const braking=drift||slowing||reversing>0
    const gas=braking?0:y
    car.throttle=ease(car.throttle,gas,13,dt)
    car.brake=ease(car.brake,+braking,21,dt)
    car.impact=0
    const steerLimit=.612/(1+.0029*speed*speed)
    car.steer=ease(car.steer,-x*steerLimit*(drift?1.38:1.),x?9:13,dt)
    // Bicycle kinematics + limited tyre force. The rear slips under
    // handbrake, leaving the velocity vector behind the steered chassis.
    const lock=drift?1.69:min(1.29,20/max(1,pace))
    yawRate=ease(yawRate,clamp(Math.tan(car.steer)*speed/(2*axle),-lock,lock),drift?6.6:10,dt)
    shift=max(0,shift-dt)
    if(!shift){
      if(pace>gears[ratio]&&ratio<gears.length-1){ratio++;shift=.12}
      else if(ratio&&pace<gears[ratio-1]*.76){ratio--;shift=.08}
    }
    const demand=braking?0:car.throttle
    const power=demand<0 ? 6.7 : min(10.5,(input.run?335:249)/max(1,pace))
    const grade=9.81*sin(car.pitch)
    const drag=.39+.030*pace+.00089*pace*pace
    const resistance=drag+(slowing?16*abs(y):drift?9.2:0)
    const force=power*demand*(shift?.39:1.)-grade*min(1,pace)
    let forward=clamp(speed+force*dt,-12.6,74.)
    forward=sign(forward)*max(0,abs(forward)-resistance*dt)
    const slide=v.x*fz-v.z*fx
    // Locked tyres retain lateral friction as a slide comes to a stop.
    // A purely speed-proportional force lets a parked car creep sideways.
    const grip=drift?clamp(abs(slide)*2.4,1.2,5.6):min(19.5,abs(slide)*11.8)
    const lateral=sign(slide)*max(0,abs(slide)-grip*dt)
    v.set(fx*forward+fz*lateral,0,fz*forward-fx*lateral)
    const steps=max(1,Math.ceil(v.length()*dt/.4))
    for(let j=0;j<steps;j++)move(dt/steps,yawRate*dt/steps)
    car.speed=v.x*sin(car.yaw)+v.z*cos(car.yaw)
    car.gear=car.speed<-.035?'R':String(ratio+1)
    const revs=abs(car.speed)*6430/gears[ratio]+810+abs(demand)*720
    car.rpm=ease(car.rpm,clamp(revs,920,7850),11,dt)
    car.spin=(car.spin+car.speed*dt/.465)%(2*Math.PI)
    car.slip=clamp((abs(slide)-.65)/4+(drift?pace*.035:0),0,1)
    const thrust=clamp((car.speed-speed)/dt,-27,14)
    // Damped pitch/roll springs and a short independent heave stroke.
    spring+=(-295*car.heave-23*spring)*dt
    car.heave=clamp(car.heave+spring*dt,-.095,.082)
    pitchRate+=(203*(thrust*.0023-car.squat)-21*pitchRate)*dt
    car.squat+=pitchRate*dt
    rollRate+=(164*(clamp(yawRate*speed*.0023,-.06,.06)-car.lean)-18*rollRate)*dt
    car.lean+=rollRate*dt
  }
  reset()
  return car
}
