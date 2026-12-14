import { Vector3, MathUtils } from 'three'
import { createNib } from './fiber/nib.js'
import { createMarks } from './fiber/marks.js'
import { clutches } from './fiber/clutch.js'

const {PI, sin, cos, abs, min, max, exp} = Math
const V=()=>new Vector3()
const ramp=(a,b,x)=>MathUtils.smoothstep(x,a,b)
const bell=x=>max(0,1-x*x)**2
const windup=.048, flight=.166, recoil=.176

// Each cuff has an independent spool, so one can be winding in while the
// other is thrown. Work in the plane normal to the wrist-to-anchor chord.
function spool(nib,marks,side,hook) {
  const tip=V(), hand=V(), tangent=V(), aside=V(), up=V()
  const speed=V(), change=V(), pull=V(), point=V()
  const ink=[0,0,0]
  const modes=[{p:V(),v:V()},{p:V(),v:V()}]
  let active=false, reach=0, age=0, free=0, tension=0, seed=0, travel=0

  function reset(){ active=false; reach=0; hook.hide() }

  // The first two transverse harmonics respond to impulses at the moving
  // end. The high, taut notes settle quickly. No iterative length solve.
  function bend(dt,wind,length) {
    const frequency=22+20*tension
    const drag=.041*(1-.88*tension)
    pull.set(1.4*wind,-9,.49*wind).addScaledVector(speed,-drag*frequency)
    pull.addScaledVector(tangent,-pull.dot(tangent))
    change.addScaledVector(tangent,-change.dot(tangent)).clampLength(0,12)
    for(let i=0;i<2;i++) {
      const {p,v}=modes[i], n=i+1
      const rate=frequency*n
      v.addScaledVector(change,-2/(PI*n))
      const h=dt*.5
      for(let j=0;j<2;j++) {
        if(!i) v.addScaledVector(pull,h*4/PI)
        v.addScaledVector(p,-rate*rate*h).multiplyScalar(exp(-rate*.62*h))
        p.addScaledVector(v,h)
      }
      p.addScaledVector(tangent,-p.dot(tangent)).clampLength(0,min(length*.046,.22)/n)
      v.addScaledVector(tangent,-v.dot(tangent))
    }
  }

  // `glow` runs from 0 to 1 while the run is at its peak: the line is
  // painted brighter and a little bolder.
  function step(t,dt,wrist,target,action,yaw,u,glow=0) {
    const cast=target && (!active || tip.distanceToSquared(target)>.0001)
    if(cast) {
      active=true; age=free=travel=0
      tip.copy(target)
      hand.copy(wrist)
      seed=side*1.73+t*7.1
      speed.copy(action.velocity)
      tension=0
      aside.set(side*cos(yaw),0,-side*sin(yaw))
      for(const {p,v} of modes) { p.setScalar(0); v.setScalar(0) }
      reach=0
    } else if(!target && active) {
      active=false
      free=0
      if(reach) marks.flick(wrist,tip,speed,'release')
    }
    if(!active && !reach) return

    const d=cast?0:dt
    change.copy(speed).negate()
    if(d>0) speed.subVectors(wrist,hand).multiplyScalar(1/d)
    change.add(speed)
    hand.copy(wrist)
    tangent.subVectors(tip,hand)
    const length=tangent.length()
    if(length<.08) return reset()
    tangent.multiplyScalar(1/length)
    // Parallel transport prevents the cable twisting as the line goes
    // over the vertical at the bottom of the arc.
    aside.addScaledVector(tangent,-aside.dot(tangent))
    if(aside.lengthSq()<.002) aside.set(0,1,0).cross(tangent).multiplyScalar(side)
    aside.normalize()
    up.crossVectors(tangent,aside).multiplyScalar(side)

    const was=age
    if(active) {
      age+=dt
      if(abs(age-flight)<1e-6) age=flight
      tension+=(action.tension-tension)*(1-exp(-29*dt))
      if(!was) marks.flick(wrist,tip,speed,'cast')
      // A short tap should still unseat the hook during the wrist lift.
      const p=.12*min(1,age/windup)+.88*max(0,min(1,(age-windup)/(flight-windup)))
      const kick=min(1,.274/length)*ramp(0,.024,age)
      reach=kick+(1-kick)*p*p*(1.38-.38*p)
      if(was<flight && age>=flight) marks.flick(tip,hand,speed,'catch')
    } else {
      const from=free
      free=min(1,free+dt/recoil)
      reach*=((1-free*free)/(1-from*from))**2
      if(free>=1) return reset()
      tension*=exp(-21*dt)
    }
    if(reach===0) return hook.hide()
    travel+=dt
    bend(dt,u.wind.value,length)
    const span=reach*length
    const opacity=1-ramp(.68,.99,free)
    const castTime=age/flight
    const throwBend=min(.21,.009*length)*reach*(1-ramp(.45,1.,castTime))
    const curl=sin(PI*free)*min(.43,.03*span)*(1-free*free)
    const load=max(0,age-flight)
    const snap=min(1,length/13)*ramp(0,.035,load)*exp(-load*14)
    const close=min(1,span/2.6)
    const wave=seed+travel*3.7
    const light=u.lit.value*(1-u.night.value)
    const tint=light*.12
    const off=1-tension
    function path(q) {
      const f=reach*q, angle=PI*q
      const loose=sin(angle)
      const arc=4*q*(1-q)*throwBend
      const twist=angle*(1.12+.81*free)-3.2*free
      const pulse=snap*bell((q-1+load*6)/.67)
      const flutter=.009*off*loose*close
      return point.copy(hand).addScaledVector(tangent,span*q)
        .addScaledVector(modes[0].p,sin(PI*f))
        .addScaledVector(modes[1].p,sin(2*PI*f))
        .addScaledVector(aside,.91*arc+curl*q*sin(twist)+.39*pulse*loose+flutter*sin(8*angle-wave))
        .addScaledVector(up,.35*arc+curl*q*.57*(.43+cos(twist))+flutter*cos(7*angle+wave))
    }

    // Carry the rigid clutch at the actual moving end of the cable. The
    // jaws fan out on approach and fold back against the swivel on return.
    const deploy=ramp(.44,.94,castTime)*(1-ramp(0,.38,free))
    hook.point(path(1),tangent,span,deploy)
    const catchLight=(1-ramp(.05,.21,load))*ramp(.84,1,castTime)
    const glint=1-load/.16
    nib.begin()
    for(let i=0;i<=104;i++) {
      const s=i/104, q=s*(.19+.81*s), m=span*q
      const phase=2.3*m+.3*sin(1.8*m)+wave*.42
      const facet=.5+.34*sin(phase)+.16*sin(phase*3+1.7)
      const shine=bell((facet-.92)/.16)*.31+catchLight*bell((q-glint)/.14)*.7
      const ferrule=1-ramp(.13,.15,m)
      const steel=.16+.24*facet+shine
      const red=ferrule*.89+.14*glow+.35*catchLight
      ink[0]=steel+.13+tint+red
      ink[1]=steel*.89+.02*red
      ink[2]=steel*.96+.043*red
      const radius=.009+.003*facet+.004*ferrule
      path(q)
      nib.point(point,radius,ink,opacity,.83+.12*facet,.53,95*m+phase)
    }
    nib.end()
  }
  return {step,reset}
}

export function createFiber(ctx) {
  const nib=createNib(ctx)
  const marks=createMarks(nib)
  const reels=clutches(ctx).map((hook,i)=>spool(nib,marks,i?-1:1,hook))
  function reset() {
    for(const reel of reels) reel.reset()
    marks.reset()
    nib.flush()
  }
  function step(t,dt,motor,player,camera) {
    const {action}=motor
    if(t===0) reset()
    if(dt<=0) return
    for(let i=0;i<2;i++) {
      const anchor=action.hand===(i?-1:1)?action.anchor:null
      reels[i].step(t,dt,player.wrists[i],anchor,action,motor.yaw??0,ctx.u,player.pace?.peak??0)
    }
    marks.step(t,dt,motor,player)
    nib.flush()
  }
  return {step,reset}
}
