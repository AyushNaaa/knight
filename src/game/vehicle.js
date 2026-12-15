import {Vector3,MathUtils} from 'three'
import {body} from './motion/body.js'
import {chassis,ease,parking} from './vehicle/chassis.js'
import {loadBodywork} from './vehicle/paint.js'
export {engineSounds} from './vehicle/sound.js'

const {sin,cos,abs,max,min,PI}=Math
const {clamp,smoothstep}=MathUtils
const angle=a=>Math.atan2(sin(a),cos(a))

function chase(camera,lens,motor){
  const aim=new Vector3(),eye=new Vector3()
  let yaw,pitch,zoom,distance,manual,shock
  function reset(){
    yaw=lens.yaw
    pitch=clamp(lens.pitch,.15,.54)
    distance=zoom=7.35
    manual=shock=0
  }
  function update(car,dt,{dx=0,dy=0,zoom:change=0}={}){
    const pace=min(1,abs(car.speed)/49)
    manual=abs(dx)+abs(dy)>.0005?1.28:max(0,manual-dt)
    zoom=clamp(zoom+change,4.8,11.8)
    yaw+=dx
    pitch=clamp(pitch+dy,.02,1.1)
    if(!manual){
      const trail=angle(car.yaw+PI-yaw)
      yaw+=trail*(1-Math.exp(-dt*(5.7+pace*2.4)))
      pitch=ease(pitch,.282-.064*pace-car.pitch*.54,6,dt)
    }
    shock=max(shock*Math.exp(-dt*13),min(1,car.impact/28))
    aim.copy(car.position)
    aim.y+=1.21+.22*pace
    const span=zoom+pace*.96
    eye.set(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)).multiplyScalar(span).add(aim)
    const clear=max(.1,motor.cast(aim,eye,.17)-.027)
    distance=min(clear,ease(distance,span,6.8,dt))
    camera.position.lerpVectors(aim,eye,distance/span)
    camera.rotation.set(-pitch+.067+.025*shock,yaw,.41*car.lean,'YXZ')
    camera.fov=ease(camera.fov,51+pace*14+9*(1.-distance/span)+2.8*shock,7,dt)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    Object.assign(lens,{yaw,pitch,focus:distance,arm:distance,flight:0,speed:abs(car.speed)})
  }
  return {reset,update}
}

// B calls the Sable up to the nearest clear stretch of street. It only
// collects the pilot when the pilot is on the ground and in easy reach.
// The same geometry grid drives the tyres, boarding paths and chase boom.
export function createVehicle(ctx,motor,actor,lens,load=loadBodywork){
  const geo=motor.geo, car=chassis(geo,ctx.waterAt)
  const feet=body(geo,ctx.waterAt)
  const {position:p,velocity:v,action:a}=motor
  const {position:at,velocity:velocity}=car
  const view=chase(ctx.camera,lens,motor)
  const pilot=new Vector3(),from=new Vector3(),to=new Vector3(),last=new Vector3()
  const fromRoad=new Vector3(),toRoad=new Vector3()
  let model,mode,age,notice,until,auto,request,arrival,roam,impactAt
  const collider={w:2.364,h:1.35,d:5.348,tag:'sable',id:90000000,grip:false}
  const movers=ctx.movers
  ctx.movers=(t,pos)=>{
    const fleet=movers?.(t,pos)??[]
    if(mode!=='parked'||!pos||Math.abs(at.x-pos.x)>12||Math.abs(at.z-pos.z)>12)return fleet
    Object.assign(collider,{x:at.x,y:at.y+.675,z:at.z,yaw:car.yaw})
    return fleet.concat(collider)
  }

  // Keep model I/O off the critical path. A call during download stays
  // queued, and a failed request may be retried from the same button.
  let loading
  function preload(){
    loading=load(ctx).then(result=>{model=result},error=>{
      request=false
      loading=null
      console.warn('Vehicle model unavailable',error)
    })
    return loading
  }
  function reset(){
    mode='absent'
    age=arrival=roam=until=0
    auto=request=false
    impactAt=-Infinity
    notice=''
    actor.root.visible=true
    if(model)model.root.visible=false
    car.reset()
  }
  function message(text,duration=2.55){
    notice=text
    until=duration
  }
  function enter(state){
    mode=state
    age=0
  }
  const nearby=()=>at.distanceTo(p)<7.45&&abs(at.y-p.y)<1.83
  const grounded=()=>a.mode==='ground'||a.mode==='land'

  function dispatch(t){
    // Clear the old parked collider before looking for a new site.
    const old=mode
    enter('absent')
    geo.update(t,p)
    for(const spot of parking(p,lens.yaw+PI)){
      // When summoning from far above, include traffic at the destination.
      if(Math.hypot(spot.x-p.x,spot.z-p.z)>75)geo.update(t,spot)
      if(!car.place(spot))continue
      toRoad.copy(at)
      const fx=sin(car.yaw),fz=cos(car.yaw)
      let d=0
      // Enter under power from behind, shortening the run-in wherever
      // traffic, the requesting player or a kerb cuts across its path.
      for(let i=1;i<=14;i++){
        const x=spot.x-i*fx,z=spot.z-i*fz
        if(abs(p.y-spot.y)<2.1&&Math.hypot(x-p.x,z-p.z)<3.21)break
        if(!car.canPark({x,y:spot.y,z,yaw:spot.yaw}))break
        d=i
      }
      fromRoad.set(spot.x-fx*d,at.y,spot.z-fz*d)
      auto=grounded()&&nearby()
      arrival=.24+.065*d
      at.copy(fromRoad)
      enter('approach')
      message('Sable inbound',arrival)
      geo.update(t,p)
      return
    }
    enter(old)
    geo.update(t,p)
    message('No clear street nearby')
  }

  function board(t){
    if(!grounded()||!nearby())return false
    const was=mode
    enter('boarding')
    geo.update(t,p)
    from.copy(p)
    from.y+=1.13
    to.copy(at)
    to.y+=1.1
    if(geo.cast(from,to,.31,false)<from.distanceTo(to)-.05){
      enter(was)
      message('Move closer to the canopy')
      return false
    }
    pilot.copy(p)
    view.reset()
    message('Boarding Sable',.7)
    return true
  }

  // The canopy animation lasts .76 s. Leave enough time to step clear
  // after landing, even if a passing car has not reached the door yet.
  const exitPoint=new Vector3(),relativeEnd=new Vector3(),traffic=[]
  function crossingExit(x,y,z){
    const seconds=3
    exitPoint.set(x,y,z)
    for(const s of geo.query(x-.35,z-.35,x+.35,z+.35,traffic,y,y+1.69,seconds)){
      if(!s.dynamic||!s.player)continue
      relativeEnd.set(x-s.vx*seconds,y-s.vy*seconds,z-s.vz*seconds)
      if(geo.sweep(s,exitPoint,relativeEnd,.35,1.69))return true
    }
    return false
  }

  // Prefer the driver's side. Check both sides and both ends for an
  // unobstructed dismount, including the pilot's head and capsule.
  function findExit(){
    const fx=sin(car.yaw),fz=cos(car.yaw)
    from.copy(at)
    from.y+=1.34
    for(const [u,w] of [[2.11,0],[-2.11,0],[2.28,-1.15],[-2.28,-1.15],[0,-3.52],[0,3.52]]){
      const x=at.x+fz*u+fx*w,z=at.z-fx*u+fz*w
      const floor=feet.below(x,at.y+.57,z,1.16)
      if(!floor||floor.s?.dynamic||!feet.clear(x,floor.y,z)||crossingExit(x,floor.y,z))continue
      to.set(x,floor.y+1.35,z)
      if(geo.cast(from,to,.39,false)<from.distanceTo(to)-.025)continue
      pilot.set(x,floor.y,z)
      return true
    }
    return false
  }

  function launchPath(){
    from.copy(at)
    from.y+=1.52
    to.copy(from)
    to.y+=6.4
    return geo.cast(from,to,.49,false)>6.38
  }

  function release(t,launch){
    const fuel=motor.fuel
    const yaw=car.yaw
    if(launch){
      pilot.copy(at)
      pilot.y+=1.66
    }
    motor.reset(pilot,yaw,t)
    motor.fuel=fuel
    if(launch){
      v.copy(velocity)
      v.y=20+max(0,car.speed)*.19
      a.speed=v.length()
      ctx.flourish?.('burst',p,.78)
      message('Canopy clear',.73)
    }
    actor.root.position.copy(p)
    actor.root.visible=true
    lens.reset({yaw:launch?yaw+PI:lens.yaw,pitch:launch?-.086:.13,zoom:6.15})
    enter(launch?'coast':'parked')
    auto=false
  }

  function show(){
    from.copy(at)
    from.y+=.51
    to.set(sin(car.yaw),sin(car.pitch),cos(car.yaw)).multiplyScalar(12).add(from)
    car.reach=geo.cast(from,to,.066,false)
    model.pose(car)
  }

  function step(t,dt,input={},look){
    until-=dt
    age+=dt
    const pressed=!!input.carDown||request
    if(!model){
      if(pressed){
        request=true
        if(!loading)preload()
        message('Connecting to Sable',1.42)
      }
      return false
    }
    request=false
    if(pressed&&(mode==='absent'||mode==='parked'||mode==='coast')){
      if(mode==='parked'&&grounded()&&nearby())board(t)
      else dispatch(t)
    }
    if(mode==='absent')return false

    if(mode==='approach'){
      last.copy(at)
      const progress=min(1,age/arrival)
      at.lerpVectors(fromRoad,toRoad,progress*(2-progress))
      car.spin+=at.distanceTo(last)/.465
      car.brake=smoothstep(progress,.38,.97)
      if(progress>=1){
        enter('parked')
        if(!auto||!board(t))message('Sable ready')
      }
    }
    if(mode==='coast'){
      car.opening=ease(car.opening,0,5.2,dt)
      car.drive(dt,{jump:true})
      if(velocity.length()<.1&&car.opening<.01)enter('parked')
    }
    if(!active()){
      if(mode==='parked'){
        car.brake=ease(car.brake,0,6,dt)
        car.opening=ease(car.opening,0,8,dt)
        if(until<=0){
          const gap=at.distanceTo(p)
          if(grounded()&&nearby())message('Enter Sable',.28)
          else if(gap<145||roam>0)message('Sable · '+Math.round(gap)+' m',.28)
        }
      }
      roam=max(0,roam-dt)
      if(mode!=='parked'||car.brake>.002||car.opening>.002||age<=dt)show()
      return false
    }

    geo.update(t,at,dt)
    if(mode==='drive'&&pressed){
      if(input.glide){
        if(launchPath())enter('launch')
        else message('Low clearance above')
      }else{
        enter('stopping')
        message('Braking',1.27)
      }
    }

    if(mode==='drive'||mode==='stopping'||mode==='launch'){
      car.drive(dt,mode==='stopping'?{jump:true}:input)
      if(car.impact>5&&t-impactAt>.32){
        ctx.flourish?.('impact',at,min(1.14,car.impact/33))
        impactAt=t
      }
      if(mode==='stopping'&&velocity.length()<.24){
        if(findExit()){
          enter('leaving')
          message('Exiting Sable',.61)
        }else{
          enter('drive')
          message('Move to a clear exit')
        }
      }else if(mode==='launch'){
        car.opening=smoothstep(age,0,.18)
        if(age>=.18){
          if(launchPath()){
            release(t,true)
            show()
            return true
          }
          car.opening=0
          message('Low clearance above')
          enter('drive')
        }
      }
    }

    if(mode==='boarding'||mode==='leaving'){
      const entering=mode==='boarding'
      const progress=min(1,age/.76)
      const lift=entering?progress:1-progress
      const arc=smoothstep(lift,.1,.85)
      car.opening=smoothstep(lift,0,.29)*(1-smoothstep(lift,.72,1))
      p.lerpVectors(pilot,at,arc)
      p.y+=sin(PI*arc)*1.24
      actor.root.visible=arc<.88
      a.mode='jump'
      a.age=progress*.55
      v.set(0,cos(PI*arc)*(entering?1:-1)*6,0)
      if(progress>=1){
        if(!entering){
          release(t,false)
          show()
          return true
        }
        enter('drive')
        message('Sable online',1.19)
      }
    }else{
      actor.root.visible=false
      p.copy(at)
      v.copy(velocity)
      a.mode='ground'
      a.age+=dt
    }
    a.speed=v.length()
    motor.yaw=car.yaw
    motor.runSpeed=0
    actor.root.position.copy(p)
    show()
    view.update(car,dt,look)
    return true
  }

  function active(){
    return mode!=='absent'&&mode!=='approach'&&mode!=='parked'&&mode!=='coast'
  }
  reset()
  preload()
  return {
    step,reset,
    get mode(){return mode},
    get ready(){return loading},
    get active(){return active()},
    get position(){return mode==='absent'?null:at},
    get notice(){return until>0?notice:''},
    get speed(){return car.speed},
    get gear(){return car.gear},
    get yaw(){return car.yaw},
    get rpm(){return car.rpm},
    get impact(){return car.impact},
    get throttle(){return car.throttle},
    get slip(){return car.slip},
    get opening(){return car.opening}
  }
}
