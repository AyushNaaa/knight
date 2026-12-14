import {sin,cos,mix,smooth} from './atelier.js'

// A long drop lets the pilot settle into the relative wind. Gravity
// changes the pitch continuously, even as a boosted dive is released.
// Clearance and time to contact give the landing solver priority.
export function descent({spine,pelvis,arm,leg,pitch,roll,yaw}) {
  const face={}
  let now=0, bank=0, angle=0, force=0, weight=0
  function step(t,dt,reset,action,v,lean) {
    const down=Math.max(0,-v.y)
    if(reset || action.mode!=='air' || down<1 || action.glide){
      angle=force=weight=0
      return 0
    }
    now=t
    bank=lean
    const gap=action.clearance??0
    const room=smooth(7,38,gap)*smooth(.19,.39,action.touchdown??Infinity)
    const aim=Math.atan2(down,Math.max(8,Math.hypot(v.x,v.z)))*180/Math.PI
    angle=mix(angle,aim,1-Math.exp(-dt*8))
    force=mix(force,smooth(16,84,down),1-Math.exp(-dt*8))
    const stream=action.dive ? smooth(9,18,down) : smooth(12,32,down)
    weight=mix(weight,stream*room,1-Math.exp(-dt*(room<.6?19:6)))
    return weight
  }
  function draw(beat) {
    const h=beat.foot
    const flow=sin(2.37*now+beat.variation)
    const chin=cos(2.37*now)
    const cant=6*flow-bank*22
    const lean=83+angle+4*force
    const frame=roll(cant).multiply(pitch(lean))
    const hip=frame.clone().multiply(yaw(h*5))
    const back=frame.clone().multiply(pitch(-7+3*force)).multiply(yaw(-h*6))
    const head=roll(cant*.65).multiply(pitch(lean-47+2*chin)).multiply(yaw(14*bank))
    pelvis.set(.024*flow,.94+.017*chin,-.11+.078*force)
    spine(hip,back,head)
    for(const side of [1,-1]){
      const lead=side*h>0?1:0
      const stroke=side*flow
      leg(side,frame,-5+lead*12+4*stroke,5+3*(1-force),5,14+lead*14-6*stroke-6*force,35,side*4)
      const spread=14+37*(1-force)+7*stroke+5*bank*side
      arm(side,-24+lead*11-7*stroke,spread,5,17+9*lead,.59+.26*force,13,-5)
    }
    face.aimX=.37*bank
    face.aimY=-.28-.22*force
    face.furrow=-.53*force
    face.drag=-.47*bank+.18*h*flow
    face.jolt=.23+.7*force-.22*chin
    return face
  }
  return {step,draw}
}
