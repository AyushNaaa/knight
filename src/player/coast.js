import {mix, sat, smooth} from './atelier.js'

// A long release can carry the body upward for two seconds. Let the
// shoulder finish its pull, draw one knee across the turn, then open out
// through the crest. Each track is timed against the loss of upward speed.
// The wrist, heel and hip can travel through a pose at different times.
function curve(phase,a,b,c,d,e,f) {
  const keys=[a,b,c,d,e,f]
  const x=5*sat(phase)
  const i=Math.min(4,Math.floor(x))
  const t=x-i
  const p=keys[i], q=keys[i+1]
  const before=i ? .5*(q-keys[i-1]) : 0
  const after=i<4 ? .5*(keys[i+2]-p) : 0
  return mix(p,q,t*t*(3-2*t))+t*(1-t)*((1-t)*before-t*after)
}

export function coast({spine,pelvis,leg,arm,pitch,yaw,roll}) {
  const face={}
  function weight(beat,v) {
    const power=smooth(26,57,Math.hypot(beat.speed,beat.vy))*smooth(12,29,beat.vy)
    return power*smooth(.27,.63,beat.age)*smooth(-23,-7,v.y)
  }
  function draw(beat,v,bank) {
    // The reaching arm on a cross-body release is opposite the old grip.
    const cross=beat.style===3 || beat.style===2
    const s=cross ? -beat.hand : beat.hand
    const tilt=beat.variation*2-1
    const rise=(beat.vy-v.y)/Math.max(23,beat.vy)
    const drive=cross ? .19*smooth(.12,.68,rise)*smooth(1.56,.8,rise) : 0
    const phase=(rise+drive-.16)/1.43
    const body=phase+.01*tilt
    const step=body-.041
    const push=body+.044
    const pull=body-.024
    const cant=s*curve(body,16,38,4,-43,-15,12)-17*bank
    const turn=s*curve(body,-13,18,34,6,-31,-8)
    const lean=curve(body,24,15,39,55,67,70)
    const hinge=curve(step,12,-7,12,40,59,60)
    const twist=s*curve(step,13,-12,9,29,-8,-3)
    const base=roll(cant*.74).multiply(pitch(hinge)).multiply(yaw(.62*twist))
    const hip=base.clone().multiply(yaw(.38*twist))
    const chest=roll(cant).multiply(pitch(lean)).multiply(yaw(turn+12*bank))
    const head=roll(.48*cant).multiply(pitch(lean*.65-21)).multiply(yaw(.55*turn+16*bank))
    pelvis.set(s*curve(body,-.03,.052,-.021,-.07,-.024,-.02),
      curve(body,.9,.914,.849,.942,.911,.89),curve(body,-.064,.012,-.074,-.142,-.117,-.16))
    spine(hip,chest,head)

    leg(s,base,curve(step,21,49,57,-7,-9,7),
      curve(step,18,27,16,10,22,17),16,
      curve(step,57,86,73,31,19,31),curve(step,16,5,8,25,34,28),5)
    leg(-s,base,curve(step,51,24,-8,42,37,24),
      curve(step,19,16,25,33,18,24),13,
      curve(step,79,43,22,72,57,46),curve(step,11,27,33,17,6,13),-8)

    arm(s,curve(push,128,96,23,-51,-36,-13),
      curve(push,28,51,45,33,55,47),curve(push,18,4,15,-4,21,9),
      curve(pull,14,11,78,31,12,20),.09,21,curve(pull,-11,-18,14,7,-19,-12))
    arm(-s,curve(pull,-32,-42,16,57,18,-35),
      curve(pull,37,33,57,31,47,41),curve(pull,11,-9,4,21,5,17),
      curve(body,29,24,42,19,12,26),.14,16,curve(step,-13,-21,3,-9,-23,-11))

    face.aimX=.43*bank+.007*turn
    face.aimY=curve(push,.33,.26,.1,-.14,-.32,-.37)
    face.furrow=curve(body,-.18,-.11,-.3,-.15,-.08,-.28)
    face.drag=-.011*cant+.006*turn
    face.jolt=curve(step,-.51,-.2,.21,-.31,.12,.44)
    return face
  }

  return {weight,draw}
}
