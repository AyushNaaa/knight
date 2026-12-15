import {coast} from './coast.js'
import {freeFlight} from './performance.js'
import {swimming} from './swim.js'
import {descent} from './descent.js'
import {hang,hangShapes} from './hang.js'
import * as T from 'three'
import { V, X, Y, Z, PI, TAU, sin, cos, min, max, smooth, sat, mix } from './atelier.js'

// Pose angles in degrees. Side +1 is the left arm or leg.
const D = PI / 180
const Q = () => new T.Quaternion()
const turn = (axis,degrees) => Q().setFromAxisAngle(axis,degrees*D)
const pitch = angle => turn(X,angle)
const yaw = angle => turn(Y,angle)
const roll = angle => turn(Z,angle)
const key = side => side>0?'_l':'_r'
const clamp = T.MathUtils.clamp
// Open curl, grip curl and spread of each digit.
const digits = [
  ['index',-.035,.88,-5], ['middle',.045,.945,-1], ['ring',.121,.955,3],
  ['pinky',.07,.946,8], ['thumb',.012,.267,4]
]
const knuckles = [0,30,62,40]
// Flatten the pads on contact, preserving a slight arch in each digit.
const pressFingers={index:[0,-4,-8],middle:[1,-10,-13],ring:[2,-13,-17],pinky:[8,-5,-10]}

// Global rotations are in the player's frame. Use the rest lengths and bend
// of the actual arm, so a reach can go through the zenith without an elbow flip.
export function acrobat({rig,root,uniforms}) {
  const {joints,pose,legs} = rig
  const pelvis=joints.hip.b.position
  const shoulder=V()
  const chest=Q()
  const arms={}
  const offset=(from,to)=>joints[to].p.clone().sub(joints[from].p)
  for(const side of [1,-1]) {
    const k=key(side)
    const upper=offset('upperarm'+k,'lowerarm'+k)
    const fore=offset('lowerarm'+k,'hand'+k)
    const level=roll(-side*45)
    const bend=pitch(Math.asin(fore.z/fore.length())/D).multiply(level)
    arms[side]={
      upper:upper.length(), fore:fore.length(), level, bend,
      clavicle:offset('spine_03','shoulder'+k),
      socket:offset('shoulder'+k,'upperarm'+k)
    }
  }

  // Twist through the waist. The chin can lead a change of course while
  // the hips and trailing leg are still following the old one.
  function spine(hip,shoulders,head) {
    chest.copy(shoulders)
    pose('hip',hip)
    const low=hip.clone().slerp(chest,.36)
    const mid=hip.clone().slerp(chest,.76)
    pose('spine_01',low)
    pose('spine_02',mid)
    pose('spine_03',chest)
    pose('neck',chest.clone().slerp(head,.61))
    pose('head',head)
    shoulder.copy(pelvis)
      .add(offset('hip','spine_01').applyQuaternion(hip))
      .add(offset('spine_01','spine_02').applyQuaternion(low))
      .add(offset('spine_02','spine_03').applyQuaternion(mid))
  }

  // Counter-rotate the sole with the shin. The toe joint on this rig has a
  // translated pivot in the walking solver, so restore it on leaving the floor.
  function leg(side,frame,lift,open,out,knee,point,bank=0) {
    const k=key(side)
    const thigh=frame.clone().multiply(yaw(side*out)).multiply(pitch(-lift)).multiply(roll(side*open))
    const shin=thigh.clone().multiply(pitch(knee))
    const ankle=shin.clone().multiply(pitch(point)).multiply(roll(side*bank))
    pose('upperleg'+k,thigh)
    pose('lowerleg'+k,shin)
    pose('foot'+k,ankle)
    pose('ball'+k,ankle)
    joints['ball'+k].b.position.copy(offset('foot'+k,'ball'+k))
      .applyQuaternion(joints['foot'+k].q.clone().invert())
  }

  function fingers(side,grip) {
    const k=key(side)
    for(const [digit,open,closed,spread] of digits) {
      const curl=mix(open,closed,grip)
      for(let j=1;j<=3;j++) {
        const {b,local}=joints[digit+'_0'+j+k]
        b.quaternion.copy(local).multiply(roll(curl*knuckles[j]))
        if(j===1) b.quaternion.multiply(yaw((1-sat(grip))*spread))
      }
    }
  }
  function clavicle(side,lift,reach) {
    const k=key(side), bone=arms[side]
    const axis=chest.clone().multiply(yaw(-side*reach)).multiply(roll(side*lift))
    pose('shoulder'+k,axis)
    return bone.clavicle.clone().applyQuaternion(chest).add(shoulder)
      .add(bone.socket.clone().applyQuaternion(axis))
  }
  function elbow(side,axis,bend,grip,twist,wrist,flat,away=0) {
    const k=key(side), bone=arms[side]
    pose('upperarm'+k,axis.clone().multiply(bone.level))
    const fore=axis.clone().multiply(pitch(-bend))
    pose('lowerarm'+k,fore.clone().multiply(bone.bend))
    const hand=flat || fore.multiply(yaw(-side*twist)).multiply(pitch(-wrist))
    if(away) hand.multiply(roll(side*away))
    pose('hand'+k,hand.multiply(bone.bend))
    fingers(side,grip)
  }
  // A raised arm can travel over 180 degrees on the way out of a dive.
  // Blend the actual reach angles to avoid a sudden reversal at that point.
  let armWeight=1
  function arm(side,...angles) {
    const bone=arms[side]
    if(armWeight<1 && bone.angles) {
      for(let i=0;i<angles.length;i++) angles[i]=mix(bone.angles[i],angles[i],armWeight)
    }
    bone.angles=angles
    const [lift,open,cross,bend,grip,twist,wrist]=angles
    clavicle(side,.15*open+.114*max(lift,0)-3,10*sin(lift*D))
    const axis=chest.clone().multiply(pitch(-lift)).multiply(roll(side*open)).multiply(yaw(-side*cross))
    elbow(side,axis,bend,grip,twist,wrist)
  }
  function pull(side,anchor,bend) {
    const {upper,fore}=arms[side]
    const start=clavicle(side,29-.156*bend,13)
    const line=anchor.clone().sub(start).normalize().applyQuaternion(chest.clone().invert())
    const forward=max(.13,line.z)
    const down=Math.atan2(forward,-line.y)/D
    const reach=mix(down,clamp(180-Math.atan2(line.z,max(.12,line.y))/D,100,208),smooth(-.1,.18,line.y))
    const open=Math.asin(clamp(line.x*side,.097,.964))/D
    const arc=Math.atan2(fore*sin(bend*D),upper+fore*cos(bend*D))/D
    // Line of force runs from the raised shoulder through the working wrist.
    const axis=chest.clone().multiply(pitch(-reach)).multiply(roll(side*open))
      .multiply(yaw(-side*57)).multiply(pitch(arc))
    // Extend the wrist away from the cuff outlet to keep the fingers clear.
    elbow(side,axis,bend,1.41+.06*smooth(13,54,bend),16,-10,null,16)
  }

  let hand=1, bank=0, lastYaw=0, diveAge=0, diving=0, brake=0
  let aimX=0, aimY=0, furrow=0, drag=0, jolt=0

  // The hand takes the load first. A delayed copy of strand tension drives
  // the pelvis, so a fast catch lifts the shoulder before the knees react.
  let carried=0, lastBend=0, arrest=0, drawTime=0, wrap=0
  function switchLead(beat) {
    return beat.links && beat.variation>(beat.style===3 ? .75 : .5)
      && (beat.style===0 || beat.style===1 || beat.style===3)
  }
  function swing(age,v,action,beat,righting) {
    const h=hand
    const anchor=action.anchor ? action.anchor.clone().sub(root.position).applyAxisAngle(Y,-root.rotation.y) : V(h*4,18,16)
    const line=anchor.clone().sub(V(0,1.27,0)).normalize()
    const catchUp=smooth(.04,.31,age)
    const load=action.tension ?? 1
    const catchTime=action.catchAge??Infinity
    const stretch=arrest*(1-smooth(.19,.61,catchTime))
    const up=smooth(-4-57*stretch,22+18*stretch,v.y)
    const speed=smooth(7,43,v.length())
    const snap=sin(PI*sat(age/.49))
    const tight=smooth(.13,.9,carried)
    const jerk=sat((load-carried)*2.38)
    const hang=smooth(.19,.59,age)*(1-tight)
    const pass=smooth(.59,-.31,line.z)
    const crest=tight*smooth(-2,14,v.y)*smooth(.42,-.26,line.z)
    const foot=switchLead(beat) ? -h : h
    const stride=(beat.push||beat.foot)*foot
    const sweep=smooth(.04,.43,age)
    const accent=beat.variation*2-1
    const tail=sin(age*4.1+beat.variation*PI)
    const high=load+.35*jerk
    const depth=smooth(.9,.26,line.y)
    let lean=line.z*48-10*up+8*(1-catchUp)+12*hang-12*crest
    let bankIn=7+8*hang-5*tight+11*crest
    let twist=16+7*snap-12*hang-27*crest
    let turn=10-8*pass+6*hang+5*stride
    let fold=4+13*snap+7*up-5*jerk
    let bend=13+17*(1-load)+20*snap-9*hang+20*crest
    // A rigid flight pack keeps the free arm and both knees near the
    // centreline. A loaded cable stretches the stance, a rising winch
    // brings the forward boot up to meet the ledge.
    const carry=beat.links ? .46+.54*speed : 0
    const steer=Math.abs(bank)
    const winch=smooth(.42,.94,line.y)*up
    const brace=snap*(1-sweep)+hang*.32
    let longLift=-13+14*pass+4*tail-7*carry+12*crest
    let longKnee=17+12*snap+15*(1-pass)-8*hang
    let longOpen=7+3*speed, longToe=31
    let shortLift=24+30*winch+14*brace+5*tail-7*crest
    let shortKnee=54+29*winch+16*brace-16*pass+5*tail
    let shortOpen=10+5*hang, shortToe=18+8*pass
    let reach=-21-19*tight+42*winch+7*tail+29*crest
    let spread=17+9*up+12*steer+7*brace
    let elbow=34+26*brace+13*crest+24*winch
    const cross=10+17*winch
    lean+=8*carry-13*winch
    twist+=5*steer
    fold-=5*tight

    // A fast catch sweeps the body out behind the leading arm. Follow
    // the change in velocity through the bottom of the curve. The toes
    // keep falling for a moment while the shoulders load and spring back.
    const pullUp=stretch*smooth(.08,.4,catchTime)
    if(stretch>0) {
      const stream=smooth(7,81,Math.hypot(v.x,v.z))
      const shock=sin(PI*smooth(.07,.4,catchTime))*stretch
      lean=mix(lean,66+9*stream-27*up,stretch)
      fold=mix(fold,-21+11*stream-12*up,stretch)
      bend=mix(bend,8+15*up,stretch)
      bankIn=mix(bankIn,17-19*stream+11*up,stretch)
      twist=mix(twist,24-11*stream,stretch)
      turn=mix(turn,-20+38*stream,stretch)
      shortLift=mix(shortLift,9+15*stream+52*up,stretch)
      shortOpen=mix(shortOpen,16+9*up,stretch)
      shortKnee=mix(shortKnee,66-19*stream+56*up,stretch)
      shortToe=mix(shortToe,32-17*up,stretch)
      longLift=mix(longLift,-21+22*up,stretch)
      longOpen=mix(longOpen,12+5*stream,stretch)
      longKnee=mix(longKnee,29-15*stream+14*up,stretch)
      longToe=mix(longToe,37,stretch)
      reach=mix(reach,-31-20*stream+56*up,stretch)
      spread=mix(spread,65-23*stream+19*up,stretch)
      elbow=mix(elbow,18+27*up,stretch)
      turn+=6*shock
      bankIn-=7*shock
    }
    // Through the bottom of a big arc the line carries many times her
    // weight. It draws her out long, from the fist to the toes, with the
    // free arm left behind, until the rise lets the knee drive through.
    const heavy=smooth(4,12,v.lengthSq()/(9.8*max(12,anchor.length())))
    const drawn=heavy*smooth(.5,.85,line.y)*catchUp*(1-smooth(2,20,v.y)*smooth(.25,-.25,line.z))
    if(drawn>0) {
      const most=.8*drawn
      shortLift=mix(shortLift,14,most)
      shortKnee=mix(shortKnee,26,most)
      shortOpen=mix(shortOpen,9,drawn)
      shortToe=mix(shortToe,34,drawn)
      longLift=mix(longLift,-12,drawn)
      longKnee=mix(longKnee,10,drawn)
      longOpen=mix(longOpen,7,drawn)
      longToe=mix(longToe,38,drawn)
      reach=mix(reach,-58,most)
      spread=mix(spread,24,most)
      elbow=mix(elbow,12,most)
      bend=mix(bend,9,drawn)
      fold=mix(fold,-6,drawn)
    }
    // Wrapped round the corner of a building, the whole figure lies in
    // toward the wall. The outside leg sweeps wide and the eyes are
    // already down the next street.
    const hug=Math.abs(wrap), wall=Math.sign(wrap)
    if(hug) {
      // The outside leg trails into the turn and leads out of it.
      const round=smooth(.12,.8,action.moveAge??age)
      turn+=(14+9*round)*hug*h*wall
      twist-=9*hug
      lean-=6*hug
      if(foot===-wall) {
        longOpen+=27*hug
        longLift+=hug*(41*round-13)
        longKnee=mix(longKnee,22,.6*hug)
        shortKnee+=14*hug
      } else {
        shortOpen+=24*hug
        shortLift+=hug*(27*round-9)
        shortKnee=mix(shortKnee,48,.6*hug)
        longKnee+=16*hug
      }
      if(h===wall) {
        reach+=hug*(31*round-14)
        spread+=31*hug
        elbow=mix(elbow,12,hug)
      } else {
        reach=mix(reach,34,.7*hug)
        spread=mix(spread,58,.7*hug)
        elbow=mix(elbow,34,.7*hug)
      }
    }
    const limit=46+10*carry+16*hug
    const tilt=clamp(-15*line.x-h*(bankIn+5*accent)-13*bank-27*wrap,-limit,limit)
    lean=clamp(lean+accent*5-5*jerk,-55,60+20*stretch)
    const base=roll(tilt).multiply(pitch(lean))
    const hip=base.clone().multiply(yaw(h*turn)).multiply(roll(h*(4+4*stride-7*jerk)))
    const back=base.clone().multiply(pitch(fold)).multiply(yaw(-h*twist))
    // Bank from the hips. Keep room on the loaded shoulder even when
    // the line passes straight overhead in a hard turn.
    const local=line.clone().applyQuaternion(back.clone().invert())
    const room=.132-Math.asin(clamp(h*local.x,-1,1))
    if(room>0) {
      const right=V(0,-h*local.z,h*local.y).normalize()
      back.multiply(Q().setFromAxisAngle(right,min(.84,room)))
    }
    // Extend through the upper back rather than wrenching a loaded
    // shoulder rearward when the lower body streams behind the line.
    local.copy(line).applyQuaternion(back.clone().invert())
    const overhead=Math.atan2(local.z,max(.15,local.y))/D
    if(overhead < -23) back.multiply(pitch(max(-29,overhead+23)))
    const gaze=h*(5+16*(1-catchUp)+8*hang-23*crest)+15*bank+29*wrap
    const focus=pitch(clamp(lean*.36-11*up,-26,16)).multiply(yaw(gaze)).multiply(roll(.48*tilt))
    pelvis.set(-h*(.037+.026*depth),.866+.049*catchUp-.055*snap-.048*jerk+.081*pullUp,-.06*line.z-.105*stretch)
    spine(hip,back,focus)
    leg(foot,base,min(109,longLift-8*jerk+6*stride*snap),longOpen,7,max(8,longKnee+9*jerk),longToe,5)
    leg(-foot,base,min(116,shortLift+5*stride*snap),shortOpen,22,min(137,shortKnee+8*jerk),shortToe,-8)
    // Against a wall she may drop onto a ledge while still holding the
    // strand. Let the shoes feel for the surface before she releases it.
    if((!arrest||righting) && !action.wetTouch && v.y<0 && action.touchdown!=null && action.touchdown<.23){
      const along=Math.hypot(v.x,v.z)
      const pressure=smooth(.23,.04,action.touchdown)*(righting ? 1 : smooth(8,2,along))
      if(pressure>0)prepare(hip,along,beat.touch,pressure)
    }
    arm(-h,reach-6*jerk,spread+4*accent,cross,elbow,.67+.24*jerk,11,-5+4*tail)
    lastBend=clamp(bend-7*jerk+4*accent,9,65)
    pull(h,anchor,lastBend)
    aimX=.27*line.x+.3*bank-.34*h*crest
    aimY=.16*line.y-.1
    furrow=-.34*load
    drag=h*(.26+.36*snap-.47*crest)
    jolt=.26*hang-snap-.49*high-.56*stretch+.89*pullUp
  }

  const free=freeFlight({spine,pelvis,leg,arm,pitch,yaw,roll,prepare})
  const arc=coast({spine,pelvis,leg,arm,pitch,yaw,roll})
  let recover=0
  function highRelease(beat,v) {
    const line=arc.draw(beat,v,bank)
    ;({aimX,aimY,furrow,drag,jolt}=line)
  }
  const descentPose=descent({spine,pelvis,leg,arm,pitch,yaw,roll})
  const top=hang({spine,pelvis,leg,arm,pitch,yaw,roll})
  let figure=0
  function crest(beat,v) {
    const line=top.draw(beat,v,bank,figure)
    ;({aimX,aimY,furrow,drag,jolt}=line)
  }

  // Follow the flight-path angle so shallow, high-speed passes and steep
  // dives read differently even at the same vertical speed. The head leads
  // a bank and the inside arm slips back to load that half of the sail.
  let soaring=0, soarTime=0
  function soar(beat,v) {
    const pace=v.length()
    const angle=clamp(Math.atan2(v.y,max(6,Math.hypot(v.x,v.z)))/D,-65,49)
    const sway=sin(1.9*soarTime+beat.variation)
    const speed=smooth(20,90,pace)
    const pull=smooth(4,30,angle)
    const tuck=smooth(-8,-48,angle)
    const incidence=87-angle-5*(1-speed)
    const frame=roll(-bank*(28+14*speed))
    const hip=frame.clone().multiply(pitch(incidence-5+sway))
    const chest=frame.clone().multiply(pitch(incidence+1.3*sway))
    const head=roll(-bank*19).multiply(yaw(16*bank)).multiply(pitch(incidence-48-7*speed))
    pelvis.set(.014*sway,1.,-.16)
    spine(hip,chest,head)
    for(const side of [1,-1]){
      leg(side,hip,-3+side*1.9*sway+5*pull,2+2*pull,3,7+3*speed+6*pull,45,0)
      const spread=77-9*speed-14*tuck+7*pull+side*bank*7
      arm(side,2-9*speed+7*pull,spread,0,13+6*pull,.28+.21*tuck,8,-5)
    }
    ;({aimX,aimY,furrow,drag,jolt}={aimX:.2*bank,aimY:-.25,furrow:-.45,drag:-.3*bank,jolt:.25+.4*speed})
  }
  let freefall=0
  function highDive(beat) {
    const line=descentPose.draw(beat)
    ;({aimX,aimY,furrow,drag,jolt}=line)
  }
  const lowerHip=V()
  function overlay(strength,draw,beat,v) {
    if(strength<.001) return
    lowerHip.copy(pelvis)
    for(const {b,lower,pivot} of body) {
      lower.copy(b.quaternion)
      if(pivot) pivot.copy(b.position)
    }
    const eyesX=aimX, eyesY=aimY, brow=furrow, side=drag, rise=jolt
    armWeight=strength
    draw(beat,v)
    armWeight=1
    for(const {b,lower,pivot} of body) {
      b.quaternion.slerp(lower,1-strength)
      if(pivot) b.position.lerp(pivot,1-strength)
    }
    pelvis.lerp(lowerHip,1-strength)
    aimX=mix(eyesX,aimX,strength)
    aimY=mix(eyesY,aimY,strength)
    furrow=mix(brow,furrow,strength)
    drag=mix(side,drag,strength)
    jolt=mix(rise,jolt,strength)
  }

  // Let the loaded shoulder carry through the release while the free arm
  // draws back alongside the rib cage. Keep the helmet on the new course.
  function release(beat) {
    const h=beat.hand
    const foot=switchLead(beat) ? -h : h
    const speed=smooth(16,49,beat.speed)
    const u=smooth(.015,.33-.079*speed,beat.age)
    const rise=smooth(-4,19,beat.vy)
    const toss=sin(PI*sat(beat.age/.46))
    const lean=(23+19*speed)*u-15*rise
    const tilt=h*(-9+13*u)-21*bank
    const base=roll(tilt).multiply(pitch(lean))
    const hip=base.clone().multiply(yaw(h*(7+8*u)))
    const back=base.clone().multiply(pitch(9+5*toss)).multiply(yaw(h*(8+6*toss)))
    pelvis.set(h*(u-.5)*.067,.92+.031*toss,-.09*u)
    spine(hip,back,roll(tilt*.42).multiply(pitch(lean*.43-9-9*rise)).multiply(yaw(-h*8+13*bank)))
    leg(foot,base,3-13*u,7,7,16+19*u,26,3)
    leg(-foot,base,45-28*u,12,11,72-29*u,17,-5)
    arm(h,142-137*u,20+16*u,25-17*u,mix(lastBend,32,u),1.18-.92*u,11,-7+7*toss)
    arm(-h,-12-19*u,29+14*speed,10,42-12*u,.54,12,-8)
    aimX=-.2*h+.26*bank
    aimY=.31*rise
    furrow=-.13*speed
    drag=-.37*h*toss
    jolt=.44-.81*toss
  }

  // Follow the actual velocity into a dive. A long vertical drop narrows
  // the silhouette, a fast forward dive leaves more room to steer.
  function plunge(beat,v) {
    const h=beat.foot
    const run=Math.hypot(v.x,v.z)
    const high=smooth(11,49,-v.y)
    const turn=smooth(.12,.86,Math.abs(bank))
    const spread=smooth(3,36,run)
    const sweep=sin(PI*sat(diveAge/.58))
    const unwind=high*smooth(.48,1.48,diveAge)
    const breathe=sin(3.5*diveAge+beat.variation*PI)
    const trail=sin(3.5*diveAge+beat.variation*PI-.64)
    const angle=Math.atan2(max(0,-v.y),max(8,run))/D
    const spear=beat.style===0 ? 1 : 0
    const split=beat.style===1 ? 1 : 0
    const tuck=beat.style===2 ? 1-.64*unwind : 0
    const glide=beat.style===3 ? 1 : 0
    const spiral=beat.style===4 ? 1 : 0
    const lean=clamp(88+angle-14*(1-high)+11*tuck+2*breathe,87,166)
    const tilt=h*(9+14*beat.variation+31*spiral-13*split+8*sweep+6*breathe)-29*bank
    const base=roll(tilt).multiply(pitch(lean))
    const hip=base.clone().multiply(yaw(h*(-8+24*glide+11*tuck)))
    const back=base.clone().multiply(yaw(h*(9+16*spiral-28*glide))).multiply(pitch(4+12*tuck-6*spread))
    const head=roll(tilt*.77).multiply(pitch(lean-41+8*tuck)).multiply(yaw(13*bank))
    pelvis.set(-h*.047,.954-.055*sweep,-.116+.086*high)
    spine(hip,back,head)
    leg(h,base,-7+34*tuck+46*split,6+9*turn+8*glide,7,
      17+14*sweep+46*tuck+61*split+7*trail,28-11*split,5)
    leg(-h,base,9+18*spiral+13*glide+44*tuck-22*split,
      9+13*spiral+7*glide,13,37+27*spiral+54*tuck-21*split+14*sweep-8*trail,24-17*tuck,-6)
    arm(h,-28+166*spear+65*glide-18*split,
      18+49*glide+18*turn+15*sweep+21*spiral+7*trail,13+16*spear,17+22*tuck,.056,16,-12)
    arm(-h,-44+122*spiral+28*glide+11*tuck,
      23+48*glide+13*turn+12*sweep+18*split-9*trail,14,18+26*split+22*tuck,.12,11,-8)
    aimX=.35*bank
    aimY=-.36-.14*high
    furrow=-.44
    drag=-.54*bank+.26*h*sweep
    jolt=.94-.33*sweep
  }

  // The last part of a descent over the river. Fold into a line from
  // fingertips to pointed toes on a steep approach. On shorter drops lead
  // with a heel, and keep one foot trailing for the fast skimming rebound.
  let entry=0, diveIn=false, skipping=false
  function waterEntry(beat,v) {
    const h=beat.foot
    const ahead=Math.hypot(v.x,v.z)
    const sweep=sin(PI*entry)
    if(diveIn) {
      const angle=clamp(90+Math.atan2(max(-v.y,10),max(ahead,3))/D,119,173)
      const twist=h*(beat.variation-.5)*14
      const base=roll(h*4-12*bank).multiply(pitch(angle))
      const chest=base.clone().multiply(pitch(3)).multiply(yaw(twist))
      pelvis.set(-.017*h,1.018,-.04)
      spine(base,chest,pitch(angle-19).multiply(yaw(7*bank)))
      leg(h,base,-2,4,5,9,38,3)
      leg(-h,base,9,7,6,24+11*sweep,31,-4)
      arm(h,166,-1+28*sweep,22,10,.028,23,1)
      arm(-h,162,1+42*sweep,14,14,.045,26,-4)
      drag=.25*h
      jolt=.97
    } else {
      const skim=skipping?1:0
      const base=roll(h*(6+6*skim)).multiply(pitch(2+17*skim))
      const chest=base.clone().multiply(pitch(5+13*skim)).multiply(yaw(h*(-13-9*skim)))
      pelvis.set(.04*h,.889-.058*skim,-.087)
      spine(base,chest,pitch(14).multiply(yaw(9*h+17*bank)))
      leg(h,base,18+23*skim,7,5,17+21*skim,17,6)
      leg(-h,base,27-34*skim,12+9*skim,10,43+17*skim,24,-5)
      arm(h,17-53*skim,53+14*skim,18,24,.16,14,-13)
      arm(-h,-24+91*skim,35+19*skim,13,42,.16,8,-11)
      drag=-.53*h
      jolt=.19
    }
    aimX=.32*bank
    aimY=-.27
    furrow=-.47
  }

  function floatPose(t,v,action,beat) {
    const expression=free(beat,v,bank,brake,action,t)
    ;({aimX,aimY,furrow,drag,jolt}=expression)
    const dive=smooth(.04,.89,diving)*(1-brake)
    if(beat.origin==='release' && beat.age<.46) {
      const wind=(1-smooth(.15,.46,beat.age))*(1-brake)*(1-dive)
      overlay(wind,release,beat,v)
    }
    if(beat.origin==='release') {
      const carry=arc.weight(beat,v)*(1-brake)*(1-dive)
      overlay(carry,highRelease,beat,v)
      // The carry is the follow-through of the release. Past the first part
      // of the rise the held shape takes the arc, whatever its size.
      const risen=1-v.y/max(12,beat.vy)
      const open=top.weight(beat,v,action)*(1-brake)*(1-dive)*(1-.85*carry*smooth(.4,.1,risen))*(1-freefall)
      overlay(open,crest,beat,v)
    }
    overlay(dive,plunge,beat,v)
    overlay(freefall*(1-brake),highDive,beat,v)
    overlay(entry,waterEntry,beat,v)
  }

  // Catch the landing on the same heel as the ground solver. Let the arms
  // float a little longer as the legs swing forward underneath the hips.
  function prepare(hip,speed,lead,blend) {
    for(const {side,solve,socket} of legs) {
      const k=key(side)
      const list=['upperleg','lowerleg','foot','ball'].map(name=>joints[name+k].b)
      const old=list.map(b=>b.quaternion.clone())
      const pivot=list[3].position.clone()
      const {end,heading,pitch,bend,knee}=rig.touchdown(side,speed,lead)
      const start=socket.clone().applyQuaternion(hip).add(pelvis)
      solve(start,end,heading,pitch,bend,knee)
      for(const [i,b] of list.entries()) b.quaternion.slerp(old[i],1-blend)
      list[3].position.lerp(pivot,1-blend)
    }
  }

  // Palm onto a vertical wall or a horizontal lip. Put the elbow outside
  // the wrist, allowing the arm to fold back as the body passes the palm.
  function plant(side,target,over,release,climbing=false) {
    const {upper,fore}=arms[side]
    const ray=target.clone().sub(clavicle(side,over?2:13,19))
    const reach=upper+fore
    if(climbing){
      // Give up height near the limits of the reach, retaining the depth
      // of the palm as she rolls across a high or low hold.
      const span=Math.sqrt(max(.003,(reach-.007)**2-ray.x*ray.x-ray.z*ray.z))
      const straight=.64*span, extra=span-straight
      const middle=clamp(ray.y,-straight,straight)
      ray.y=middle+extra*Math.tanh((ray.y-middle)/extra)
    }
    const limit=reach-.121
    const distance=ray.length()
    const length=climbing ? clamp(distance,.15,reach-.007)
      : max(.214,distance>limit?limit+.113*Math.tanh((distance-limit)/.113):distance)
    ray.normalize()
    const pole=over?V(side,.49,-.55):climbing?V(side*.76,-1,-.35):V(side,-.15,-1.42)
    const x=ray.clone().cross(pole).normalize()
    const y=ray.negate()
    const axis=Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,x.clone().cross(y)))
    const bend=Math.acos((length*length-upper*upper-fore*fore)/(2*upper*fore))
    axis.multiply(pitch(Math.atan2(fore*sin(bend),upper+fore*cos(bend))/D))
    const palm=Q().setFromRotationMatrix(new T.Matrix4().makeBasis(
      over?V(0,side,0):V(0,0,-side),over?V(0,0,-1):V(0,-1,0),V(-side,0,0)))
    palm.premultiply(pitch(climbing ? 15+6*release : (over?67:47)*release))
    if(climbing)palm.premultiply(roll(-side*(8+18*release)))
    elbow(side,axis,bend/D,climbing ? -.18+.25*release : .048,0,0,palm)
    if(climbing){
      const k=key(side),weight=1-release
      joints['thumb_01'+k].b.quaternion.multiply(yaw(-20*weight))
      for(const name in pressFingers)for(let i=0;i<3;i++){
        joints[name+'_0'+(i+1)+k].b.quaternion.multiply(roll(pressFingers[name][i]*weight))
      }
    }
  }

  // Riding a steep line is faster than running. The legs take short
  // pushes on the wall, with a long trailing heel between contacts.
  // Anticipate the next high catch before the current strand releases.
  let risePhase=0, lineless=0
  function ascend(age,dt,first,v,action,beat) {
    const h=hand
    const wall=action.holdDist||.35
    const time=action.hoist
    const speed=smooth(12,35,v.y)
    const rate=TAU*(.96+.47*speed)
    risePhase=first ? time*rate+(h>0?0:PI) : risePhase+rate*dt
    const drive=sin(risePhase)
    const contact=1-smooth(.04,.32,time)
    const lift=smooth(.035,.17,age)
    const adjust=smooth(.04,.38,age)
    const pulse=sin(PI*sat(age/.52))
    const wide=beat.style===4 ? 1 : 0
    const kick=beat.style===1 ? 1 : 0
    const tuck=beat.style===2 ? 1 : 0
    const turn=beat.style===3 ? 1 : 0
    const anchor=action.anchor?.clone().sub(root.position).applyAxisAngle(Y,-root.rotation.y)
    const above=anchor?.y??0
    const next=smooth(13,4,above)
    const push=drive*drive
    const tilt=h*(12+4*pulse-6*next)+5*drive
    const settle=v.y<0 ? smooth(.235,.016,action.touchdown??Infinity) : 0
    const hip=roll(3*drive+h*3).multiply(pitch(-5+5*contact)).multiply(yaw((7+3*turn)*drive))
    const back=roll(tilt).multiply(pitch(6+17*contact+8*tuck-6*push)).multiply(yaw(h*(11+10*pulse)-11*drive))
    pelvis.set(.027*drive-.019*h,.934-.164*contact-.055*tuck+.016*push,-.25-.085*contact+.06*adjust)
    if(settle>0) {
      hip.slerp(pitch(2),settle)
      pelvis.lerp(V(0,.89,-.075),settle)
    }
    spine(hip,back,roll(.46*tilt).multiply(pitch(-42+19*contact+4*drive)).multiply(yaw(h*(8-22*next))))
    for(const {side,solve,socket} of legs) {
      const stride=side*drive
      const up=smooth(-.83,.81,stride)
      const start=socket.clone().applyQuaternion(hip).add(pelvis)
      const x=side*(.149+.048*up+.035*wide)
      const y=.19+.338*up+.071*tuck-.069*kick+.078*contact-.061*side*cos(risePhase)
      const z=mix(-.425-.09*kick, min(.19,wall-.205),up)
      const end=V(x,y,z)
      solve(start,end,side*.21,(43+11*kick-99*up)*D,0,side*(.31+.93*up))
    }
    if(settle>0)prepare(hip,0,beat.touch,settle)
    if(anchor) {
      const pullBack=.5+.5*h*drive
      lastBend=15+31*pulse+21*pullBack*(1-next)+5*wide
      pull(h,anchor,lastBend)
    } else {
      arm(h,115,38,17,35,.11,17,-21)
    }
    const reach=.5+.5*h*drive
    const search=V(-h*(.285+.142*(1-reach)+.063*wide),
      1.09+.466*reach+.34*next-.102*contact,min(.358,wall-.053)-.129*(1-reach)-.146*next)
    plant(-h,search,false,1-reach)
    // Longer than the gap between two lines with nothing in hand, the wall
    // is being run. Both arms drive against the legs while there is speed,
    // and the palms find the wall as it goes.
    lineless=anchor || first ? 0 : lineless+dt
    const bare=smooth(.1,.3,lineless)
    overlay(bare,()=>plant(h,V(h*(.285+.142*reach+.063*wide),1.09+.466*(1-reach)-.102*contact,
      min(.358,wall-.053)-.129*reach),false,reach))
    overlay(bare*smooth(9,24,v.y),()=>{
      for(const side of [h,-h]) arm(side,2-52*side*drive,13,7,84-16*side*drive,.6,9,-9)
    })
    aimX=-.29*next*h+.13*drive
    aimY=.67
    furrow=-.47-.16*contact
    drag=.35*drive-.21*h
    jolt=-.56-.37*lift
  }

  // On a head-on catch, absorb the last part of the forward motion before
  // the new stride takes over. Test the blended pose, including either foot
  // that may still be high in front of the body from the incoming swing.
  const contactPoint=V()
  function clearWall(distance) {
    const depth=(name,radius)=>{
      contactPoint.set(0,0,0)
      for(let joint=joints[name];joint.parent;joint=joint.parent)
        contactPoint.applyQuaternion(joint.b.quaternion).add(joint.b.position)
      return contactPoint.z+radius
    }
    let front=depth('head',.133)
    for(const k of ['_l','_r']) {
      front=max(front,depth('lowerleg'+k,.071),depth('ball'+k,.041),
        depth('hand'+k,.043),depth('middle_end'+k,.015))
    }
    pelvis.z-=max(0,front-distance)
  }

  // Zero phase is mid-plant. Cancel travel exactly while loaded, brake
  // to the end of the reach, then arc back. The return meets the next
  // stroke with continuous velocity, even on a sideways traverse.
  function stroke(phase,speed,reach){
    const d=Math.abs(phase), slope=Math.abs(speed)/reach
    if(!slope)return 0
    const planted=min(.38,.52/slope)
    const peak=min(1.5,2/slope-planted)
    const travel=d<=planted ? d : d<peak ? d-.5*(d-planted)**2/(peak-planted)
      : .5*(peak+planted)*cos(.5*PI*(d-peak)/(PI-peak))
    return -Math.sign(phase)*speed*travel
  }
  // The shoe or palm leaves the surface just as the stroke brakes.
  function liftOff(phase,slope){
    const planted=slope>0 ? min(.38,.52/slope) : .38
    const t=sat((Math.abs(phase)-planted)/(PI-planted))
    return .5-.5*cos(PI*t)
  }
  // The leading shoe follows the hand onto the rail. The other heel
  // folds clear of the canvas. Recover the regular stride earlier on
  // a tall sign, where there is a vertical surface to run against.
  function shopStep(shop,front,end,start,rock){
    const {bottom,top,edge,depth,shift,weight}=shop
    const panel=smooth(.34,.73,top-bottom)
    const vault=smooth(2.58,1.91,bottom)*smooth(-.96,-.38,top)*weight*smooth(.35,.67,depth)
      *(1-panel*smooth(1.13,.45,bottom))
    const step=front?smooth(1.58,.67,bottom):smooth(.95,-.28,bottom)
    const tuck=smooth(.28,-.42,top)
    const seat=front?clamp(top-.056,.205,.745):.59
    const reach=front?mix(-.16,edge-.012,step):mix(.145,-.154,step)
    const lift=mix(front?.37:.122,seat,step)
    const brace=mix(reach,front?-.04:-.204,tuck)
    end.y=mix(end.y,mix(lift,front?.745:.47,tuck),vault)
    const plane=panel*smooth(-.39,-.08,end.y-bottom)*smooth(.48,.19,end.y-top)
    end.z=mix(end.z+shift-depth*plane,brace,vault)
    end.z=min(end.z,.349+shift,start.z+.69)
    for(const face of shop.surfaces){
      const area=smooth(-.34,-.091,end.y-face.bottom)*smooth(.43,.185,end.y-face.top)
      end.z=min(end.z,.349+shift-area*(face.depth+.009))
    }
    return mix(rock,((front?-8:-21)+(front?-33:29)*step+(front?32:-39)*tuck)*D,vault)
  }

  // Aim the pads at the hem. Allow the elbow and cuff to clear the
  // next course before reaching above it for the masonry.
  function shopReach(shop,side,foot,point,cross){
    const {bottom,top,edge,depth,shift,weight}=shop
    const h=side*foot
    const release=smooth(.81-.16*h,.087-.12*h,bottom)
    const rise=smooth(2.08-.09*h,1.51-.09*h,bottom)
    const panel=smooth(.34,.73,top-bottom)
    const arc=smooth(2.68,1.92,bottom)*smooth(-.39,.35,top)*weight
      *(1-panel*smooth(1.58,.82,bottom))
    const approach=min(bottom-.31,1.05+.19*h)
    const height=clamp(1.32,bottom-.004,top-.147)
    const y=mix(mix(approach,height,rise),1.34-.317*h,release)
    const z=mix(mix(-.083,edge-.063,rise),.38-.145*h,release)
      -.026*smooth(1.29,1.59,bottom)-.041*sin(PI*rise)-.089*sin(PI*release)
    const hold=side*(.289+.116*release)+cross*clamp((height-1.21)*.69,-.162,.162)
    const plane=panel*smooth(-.37,-.02,point.y-bottom)*smooth(.71,.34,point.y-top)
    point.z+=shift-depth*plane
    point.lerp(V(hold,y,z),arc)
    for(const face of shop.surfaces){
      if(face.depth>=depth-.015){
        if(face.top-face.bottom>.31)point.z=min(point.z,edge-.063+depth*smooth(.26,.79,point.y-face.top))
        continue
      }
      const area=smooth(-.68,-.28,point.y-face.bottom)*smooth(.69,.31,point.y-face.top)
      point.z=min(point.z,.294+shift-area*(face.depth+.056))
    }
    return smooth(2.2,1.61,bottom)*smooth(.17,.62,bottom)*weight
  }

  let cycle=0, vertical=0, lateral=0
  function wall(age,dt,first,v,beat,lip) {
    // Spring back, trailing the feet until there is a wall to push on.
    const extend=lip ? smooth(0,.149,lip.time)*(lip.shelf ? 1 : smooth(.69,1.41,lip.above)) : 0
    const trail=lip ? smooth(0,.142,lip.time)*smooth(-.12,.57,lip.above) : 0
    const ease=first?1:1-Math.exp(-dt*24)
    vertical=mix(vertical,clamp(v.y,-14,14),ease)
    lateral=mix(lateral,clamp(v.x,-6,6),ease)
    const cross=lateral/6
    const moving=smooth(.08,2,Math.hypot(vertical,lateral))
    // Reach across the wall under a low brace. Lengthen the planted
    // part of each lateral stroke as the upward stride levels out.
    const across=lip ? 0 : smooth(5.7,.2,vertical)
    const stride=mix(.125,.192,across), reachSide=mix(.132,.224,across)
    const legRise=mix(.268,.13,across), armRise=mix(.31,.16,across)
    const high=smooth(6,14,vertical)
    const stretch=beat.style===0 ? 1 : 0
    const dash=beat.style===1 ? 1 : 0
    const crouch=beat.style===2 ? 1 : 0
    const cut=beat.style===3 ? 1 : 0
    const wide=beat.style===4 ? 1 : 0
    const rate=TAU*(1.6+.48*high+.055*dash+.09*Math.abs(cross)+.07*beat.variation)
    if(first) cycle=(beat.foot>0 ? 0 : PI)+rate*age+1.21*(beat.variation-.5)
    else cycle+=rate*dt*moving
    const drive=sin(cycle), press=cos(cycle)
    const sweep=sin(cycle+.48), pull=cos(cycle+.48)
    beat.plant=press<0 ? 1 : -1
    const accent=cos(cycle*2)
    const absorb=1-smooth(.036,.254,age)
    // Leave room for the wrists to turn over into the catch before the
    // first full pull. The incoming arm sweeps forward through this blend.
    const reachIn=.13*smooth(.137,.076,age)
    const low=.084*absorb+.044*crouch
    const emphasis=sin(age*3.8+beat.variation*TAU)
    const tilt=-6*cross-6*beat.foot*absorb
    const hip=roll(tilt+2.2*drive).multiply(pitch(6+2*dash)).multiply(yaw(-(5+3*cut)*drive))
    const back=roll(tilt-(5+3*cut)*drive).multiply(pitch(16+5*absorb+3*crouch-2*stretch+1.4*accent-3*high))
      .multiply(yaw((10+4*cut-2*wide)*drive))
    pelvis.set(.014*drive-.019*press,.89-low+.01*accent,-.16-.028*absorb-.012*crouch-.006*accent)
    if(lip) {
      const tuck=lip.shelf ? smooth(1.62,.98,lip.above) : 0
      // Fold the knees until the palm can turn over the low outer band.
      const fold=lip.tread ? .235*smooth(1.05,.42,lip.above) : 0
      pelvis.y=mix(pelvis.y,1.081-.23*tuck-fold,extend)
      pelvis.z=mix(pelvis.z,-.131,extend)
      if(lip.rail)pelvis.y-=.069*extend*smooth(.211,-.041,lip.edge)
    }
    // Spring away from the glass, load the wrists and let the upper
    // body lead the return as the trailing shoe clears the lip.
    const shop=root.userData.shop
    if(shop){
      const {bottom,top,depth,weight}=shop
      const spread=weight*smooth(.28,.86,depth)
      const push=smooth(2.63,1.96,bottom)*smooth(1.05,2.09,bottom)*spread
      const fold=smooth(1.18,.35,bottom)*smooth(-.63,.35,top)*spread
      hip.multiply(pitch(-19*push+16*fold))
      back.multiply(pitch(-41*push+27*fold)).multiply(yaw(13*beat.foot*fold))
      pelvis.y-=.058*push+.112*fold
      pelvis.z-=.042*push+.055*fold
      const catchUp=smooth(.41,-.37,top)*smooth(-1.12,-.54,top)*spread
      pelvis.z+=.111*catchUp
      back.multiply(pitch(12*catchUp))
    }
    spine(hip,back,roll(.45*tilt).multiply(pitch(-31+9*absorb-8*high)).multiply(yaw(21*cross-6*drive)))
    for(const {side,solve,socket,reach} of legs) {
      const footPhase=Math.atan2(-side*drive,-side*press)
      const lead=stroke(footPhase,vertical/rate,legRise)/legRise
      const step=stroke(footPhase,lateral/rate,stride)
      const start=socket.clone().applyQuaternion(hip).add(pelvis)
      const lift=moving*liftOff(footPhase,max(Math.abs(vertical)/legRise,Math.abs(lateral)/stride)/rate)
      const angle=side*(.12+.114*lift+.052*wide)
      let rock=(-41-11*lead+29*lift)*D
      const x=side*(.125+.012*wide+.018*lift)+step
      const y=.341-low+legRise*lead-.026*lift+.105*side*beat.foot*(1-moving)
      const z=.349-(.217+.022*dash-.02*crouch+.02*emphasis*side)*lift
      const end=V(x,y,z)
      const brace=lip?.rail&&side===beat.hand ? smooth(.96,.38,lip.above) : 0
      if(brace)end.lerp(V(side*.215,lip.above+.14,.302),brace)
      if(shop)rock=shopStep(shop,side===beat.foot,end,start,rock)
      end.sub(V(-side*.007,-.078,.218).applyAxisAngle(X,rock).applyAxisAngle(Y,angle))
      if(trail) end.lerp(V(side*.271,.52+.122*side,-.371+.14*side),trail*(1-brace))
      const a=end.x-start.x,b=end.z-start.z
      const down=Math.sqrt(max(.012,(reach-.014)**2-a*a-b*b))
      // Ease into extension to avoid snapping the knee at full reach.
      const limit=start.y-down
      if(end.y<limit+.052)end.y=limit+.052*Math.exp((end.y-limit)/.052-1)
      solve(start,end,angle,rock,0,side*(.32+.072*lead-.07*lift+.036*wide+.12*Math.abs(cross)))

      const handPhase=Math.atan2(side*sweep,side*pull)
      const free=moving*liftOff(handPhase,max(Math.abs(vertical)/armRise,Math.abs(lateral)/reachSide)/rate)
      const rise=stroke(handPhase,vertical/rate,armRise)
      const slide=stroke(handPhase,lateral/rate,reachSide)
      const span=.231+.018*wide-.009*dash+(.054+.012*emphasis)*free
      const point=V(side*span+slide,
        1.407-low+.014*stretch+rise-.119*side*beat.foot*(1-moving),
        .307-(.076+.01*cut)*free-reachIn)
      const plantWeight=shop?shopReach(shop,side,beat.foot,point,cross):0
      // Pass under the sill, then wrap the fingers onto its outer band.
      if(extend) {
        const edge=lip.edge-.031*side
        const hook=lip.shelf ? smooth(-.085,.194,edge) : smooth(-.042,.227,edge)
        const band=lip.shelf ? min(.376,.14+.82*lip.shelf) : .417
        const height=lip.above-.271+band*hook
        if(lip.rail) {
          // Roll one hand at a time from the painted fascia to the rail.
          const catchUp=side===beat.hand?smooth(1.56,.74,lip.above):smooth(.91,.21,lip.above)
          const up=lip.above+1.057+.027*smooth(.28,-.04,lip.above)
          const grip=mix(.101,.036,smooth(.78,1,catchUp))
          point.lerp(V(side*.214,min(mix(height,up,catchUp),1.888),clamp(lip.edge-grip,-.197,.317)),extend)
        } else point.lerp(V(side*.214,min(height,1.888),clamp(lip.edge-.056,-.197,.294)),extend)
      }
      plant(side,point,false,free*(1-extend)*(1-plantWeight),true)
    }
    aimX=.24*cross+.13*drive
    aimY=.59+.13*high
    furrow=-.38
    drag=-.54*drive-.29*cross
    jolt=-.48-.21*accent-.17*high
  }

  // Track the edge during the upward shove, then let it pass under the
  // palms. Low lips can be cleared in stride. A high one takes more weight
  // through the hands and folds the legs tight under the hips.
  function vault(age,action,beat) {
    const h=beat.hand
    const climb=smooth(0,.17,age), over=smooth(.17,.345,age)
    const fold=smooth(.003,.164,age), out=smooth(.208,.38,age)
    const press=fold*(1-out)
    const sweep=smooth(.14+.02*beat.variation,.278,age)
    const crest=action.crest??.14, rise=action.rise??1.2
    const lip=(rise+crest)*(1-climb)-min(.14,crest)+crest*smooth(.32,.38,age)
    const hurdle=rise<.57
    const tuck=!hurdle && beat.style===2
    const hurdleKick=beat.style===0 ? 1 : 0
    const split=!hurdle && beat.style===1 ? 1 : 0
    const turn=beat.style===3 ? 1 : 0
    const settle=smooth(.245,.37,age)
    const tilt=-h*(6+(hurdle?9:tuck?2:34+15*turn-18*hurdleKick)*press)
    const base=roll(tilt).multiply(pitch(9+(hurdle?2:14)*press))
    const spin=hurdle?12:tuck?3:-18-16*turn
    const hip=base.clone().multiply(yaw(h*((tuck?0:-6)+spin*press))).slerp(pitch(2),settle)
    const lean=hurdle?26+14*press:35+46*press-9*out
    const back=roll(tilt).multiply(pitch(lean)).multiply(yaw(h*(hurdle?-22:tuck?4:-12-9*turn)))
    const offset=hurdle?.053:tuck?.021:.137
    const sink=hurdle?.048:tuck?.156:.247
    pelvis.set(-h*offset*press,.724-sink*press+.179*out,-.211+.164*fold)
    spine(hip,back,roll(.61*tilt).multiply(pitch(-8+(hurdle?19:39)*press+17*out)))
    if(hurdle) {
      leg(h,base,27-34*fold,11,5,82+27*press,19,-7)
      leg(-h,base,80+21*press-49*out,14,16,111-35*fold,5,-8)
      arm(h,46+21*fold-65*out,45,18,57-22*out,.39,16,-8)
      arm(-h,-54+74*out,46,13,43,.22,12,-12)
    } else {
      leg(h,base,25+(tuck?65:43-29*hurdleKick)*press-31*out,tuck?3:9+11*press,tuck?1:6,91+(34-21*hurdleKick)*press-13*out,2,-11)
      leg(-h,base,85+26*press-44*out,tuck?1:15+(14-15*hurdleKick)*press,tuck?1:13,111+(20-56*split)*press-49*out,-7,-7)
      const handSpace=(tuck?.485:.343)+.168*sweep
      const palm=action.rail ? .016 : -(action.rimDrop||0)
      plant(h,V(h*handSpace,lip+.031+palm+.62*sweep,.363-.85*over),true,sweep)
      if(action.rimDrop) {
        // Swing the free hand from the near band to the brick behind it.
        const reach=smooth(.05,.32,age), arc=sin(PI*reach)
        plant(-h,V(-h*.248,mix(lip+palm+.031,1.41,reach),.294-.024*reach-.16*arc),false,arc,true)
      } else if(tuck) {
        const lift=smooth(.162,.269,age)
        plant(-h,V(-h*handSpace,lip+.033+palm+.62*lift,.363-.85*over),true,lift)
      } else {
        arm(-h,-41+72*out+32*split+87*hurdleKick*press,36+22*press+14*turn+13*hurdleKick,17,62-32*press,.27,16,-14)
      }
    }
    if(settle>0) prepare(hip,0,1,settle)
    aimX=.12*h
    aimY=-.23
    furrow=-.31
    drag=.74*h*press
    jolt=.53-.84*press
  }

  // Which side of the player a point in the world lies on.
  const aside=V()
  const cornerSide=point=>aside.copy(point).sub(root.position).applyAxisAngle(Y,-root.rotation.y).x
  // Where a joint is now, in the player's frame.
  const grasp=V()
  function locate(name,out) {
    out.set(0,0,0)
    for(let joint=joints[name];joint.parent;joint=joint.parent)
      out.applyQuaternion(joint.b.quaternion).add(joint.b.position)
    return out
  }

  // Hauled straight to a point. The first tug folds the elbows and snaps
  // the knees up. Then the spine lies along the line, head first, with both
  // fists on it and the legs streaming. The shoes come through for the perch.
  function zip(age,v,action,beat,perch) {
    const h=hand
    const anchor=action.anchor.clone().sub(root.position).applyAxisAngle(Y,-root.rotation.y)
    const line=anchor.clone().sub(V(0,1.27,0))
    const distance=line.length()
    line.normalize()
    const yank=sin(PI*sat(age/.24))
    const away=smooth(.06,.3,age)
    const arrive=perch ? smooth(6.2,1.7,distance)*smooth(.1,.3,age) : 0
    const tail=sin(age*9.3+beat.variation*PI)
    const climb=Math.atan2(line.y,Math.hypot(line.x,line.z))/D
    const lean=mix(mix(17+24*yank,clamp(82-climb,6,104),away),-16,arrive)
    const base=roll(-21*line.x-13*bank+h*5*(1-arrive)).multiply(pitch(lean))
    const hip=base.clone().multiply(yaw(h*(7-5*arrive)))
    const back=base.clone().multiply(pitch(15*yank-11*away*(1-arrive)+13*arrive)).multiply(yaw(-h*9*away))
    const head=roll(-9*line.x).multiply(pitch(clamp(lean-56*away-9*arrive,-24,34)))
      .multiply(yaw(13*bank))
    pelvis.set(-h*.021,.905-.05*yank+.03*arrive,-.05-.05*away*(1-arrive))
    spine(hip,back,head)
    const snap=yank*(1-away)
    leg(h,base,-15+57*snap+79*arrive+3*tail,6,5,13+71*snap+84*arrive,36-25*arrive,4)
    leg(-h,base,5+46*snap+96*arrive-3*tail,8,8,37+52*snap+66*arrive,31-21*arrive,-5)
    // The second fist takes the line a hand's breadth below the first.
    lastBend=clamp(21+44*yank+33*arrive,9,65)
    pull(h,anchor,lastBend)
    locate('hand'+key(h),grasp).addScaledVector(line,-.17)
    const other=clavicle(-h,24,13)
    const {upper,fore}=arms[-h]
    const gap=clamp(grasp.distanceTo(other),.2,upper+fore-.02)
    const fold=Math.acos(clamp((gap*gap-upper*upper-fore*fore)/(2*upper*fore),-1,1))/D
    pull(-h,grasp.sub(other).multiplyScalar(40).add(other),clamp(fold,6,118))
    aimX=.3*line.x+.3*bank
    aimY=.2*line.y+.12
    furrow=-.52
    drag=h*(.2+.5*yank)
    jolt=.3-1.1*yank+.5*arrive
  }

  // Along a wall on her shoes. The body leans out from the brick over the
  // feet, the near hand trails on it and the far elbow drives the stride.
  let wallStride=0, wallSide=0, kickSide=0
  function wallrun(dt,first,v,action) {
    const away=aside.set(action.runWall.x,0,action.runWall.z).applyAxisAngle(Y,-root.rotation.y)
    const w=away.x>0 ? -1 : 1
    wallSide=w
    const quick=smooth(6,30,Math.hypot(v.x,v.z))
    wallStride=first ? 0 : wallStride+dt*TAU*(1.84+.88*quick)
    const drive=sin(wallStride), swing=cos(wallStride)
    const out=31+11*quick
    const base=roll(w*out).multiply(pitch(13+11*quick))
    const hip=base.clone().multiply(roll(-w*3*swing)).multiply(yaw(8*drive))
    const back=base.clone().multiply(pitch(7)).multiply(yaw(-19*drive))
    const head=roll(.45*w*out).multiply(pitch(4+6*quick)).multiply(yaw(-w*7))
    // Far enough from the wall for the shoes to land on it under the lean.
    pelvis.set(-w*max(0,.86*sin(out*D)-.38),.765+.033*drive*drive,-.04)
    spine(hip,back,head)
    // From behind, a stride is depth. What reads is one leg long to the
    // brick while the other knee comes up high and out from the wall.
    for(const side of [1,-1]) {
      const s=side*drive, c=side*swing, up=max(0,s)
      leg(side,base,17+58*s,side===w ? 6 : 7+17*up,5+9*up,64+51*c,19-13*s,-side*w*6)
    }
    arm(w,-31+9*drive,52,-6,17+7*swing,.07,14,-22)
    arm(-w,4+47*w*drive,15,9,82+13*w*drive,.6,9,-9)
    aimX=-.2*w
    aimY=.12
    furrow=-.42
    drag=.3*w
    jolt=.25*swing
  }

  // Off the wall. The leg on the brick drives straight out into it, the
  // other knee comes up across her and the far arm is thrown the way she
  // is going.
  function kick(beat,v) {
    const w=kickSide
    const u=smooth(0,.1,beat.age), settle=smooth(.16,.4,beat.age)
    const base=roll(w*mix(38,16,settle)).multiply(pitch(9-13*u))
    const hip=base.clone().multiply(yaw(-w*14*u))
    const back=base.clone().multiply(pitch(-9*u)).multiply(yaw(w*10*u))
    const head=roll(.4*w*mix(38,16,settle)).multiply(pitch(3)).multiply(yaw(-w*16))
    pelvis.set(-w*.12*(1-u),mix(.78,.93,u),-.04)
    spine(hip,back,head)
    leg(w,base,mix(46,-9,u),mix(8,39,u),4,mix(101,5,u),mix(4,37,u),-6)
    leg(-w,base,mix(40,81,u),14,9,mix(76,106,u),9,5)
    arm(w,mix(-31,-48,u),mix(52,69,u),-6,mix(17,7,u),.3,14,-22)
    arm(-w,mix(20,136,u),mix(15,37,u),5,mix(82,19,u),.4,9,-9)
    aimX=-.3*w
    aimY=.3
    furrow=-.5
    drag=-.3*w
    jolt=1-1.5*u
  }

  // Off a perch like a dart. Uncoil from the heels through the crown,
  // both arms thrown straight back along the ribs.
  function spring(beat,v,held=0) {
    const h=beat.foot
    const u=smooth(.03*held,.16-.05*held,beat.age), settle=smooth(.2,.5,beat.age)
    const climb=Math.atan2(max(0,v.y),max(4,Math.hypot(v.x,v.z)))/D
    const lean=mix(57,clamp(80-climb,16,72),u)
    const base=roll(-13*bank+h*4*u).multiply(pitch(lean))
    const hip=base.clone().multiply(yaw(h*5*u))
    const back=base.clone().multiply(pitch(mix(27,-14+5*settle,u))).multiply(yaw(-h*6*u))
    const head=roll(-6*bank).multiply(pitch(mix(34,lean-55,u))).multiply(yaw(11*bank))
    pelvis.set(-h*.015,mix(.63,.94,u),-.05)
    // Out of a hard landing the motor is already on its way up. The hips
    // stay down by the roof for the first ticks and then overtake it.
    if(held) pelvis.y-=held*min(1.3,max(0,v.y)*beat.age)*(1-smooth(.03,.12,beat.age))
    spine(hip,back,head)
    leg(h,base,mix(97,-19+6*settle,u),7,5,mix(127,6+9*settle,u),mix(-8,39,u),4)
    leg(-h,base,mix(106,-3+13*settle,u),8,7,mix(132,17+24*settle,u),mix(-5,35,u),-4)
    arm(h,mix(36,-53,u),mix(23,15+9*settle,u),8,mix(66,8,u),.44-.3*settle,12,-8)
    arm(-h,mix(29,-61,u),mix(26,19+11*settle,u),8,mix(73,12,u),.44-.3*settle,12,-9)
    aimX=.3*bank
    aimY=.25
    furrow=-.5
    drag=.2*h
    jolt=1-1.6*u
  }

  // A hard landing with speed in hand goes over one shoulder. The knees
  // stay folded until the shoes come round to the roof again.
  function keys(u,a,b,c,d,e,f) {
    const list=[a,b,c,d,e,f]
    const x=5*sat(u), i=min(4,Math.floor(x)), t=x-i
    const p=list[i], q=list[i+1]
    const before=i ? .5*(q-list[i-1]) : 0, after=i<4 ? .5*(list[i+2]-p) : 0
    return mix(p,q,t*t*(3-2*t))+t*(1-t)*((1-t)*before-t*after)
  }
  function tumble(u,h) {
    const k=(...list)=>keys(u,...list)
    const over=sin(PI*sat(u))
    const base=roll(-h*19*over).multiply(yaw(h*23*over)).multiply(pitch(k(26,98,176,254,331,371)))
    const fold=k(36,60,72,67,47,29)
    const back=base.clone().multiply(pitch(fold)).multiply(yaw(-h*17*over))
    const head=base.clone().multiply(pitch(fold+k(9,35,39,31,11,-21)))
    pelvis.set(-h*.05*over,k(.61,.64,.45,.37,.47,.63),k(-.04,.02,.05,0,-.05,-.06))
    spine(base,back,head)
    leg(h,base,k(93,71,109,119,105,83),9,6,k(113,85,129,135,123,104),k(8,24,20,12,2,-4),4)
    leg(-h,base,k(59,37,97,113,117,97),12,9,k(97,53,119,131,129,112),k(14,30,22,14,4,-2),-5)
    arm(-h,k(75,119,85,63,49,29),k(22,18,34,40,36,34),k(18,26,22,14,12,10),k(35,23,85,97,71,47),.31,14,-10)
    arm(h,k(49,97,71,59,41,-13),k(34,28,40,44,42,40),14,k(49,31,93,101,75,49),.31,12,-12)
    aimX=-.2*h
    aimY=k(-.5,-.6,0,.2,.1,.2)
    furrow=-.6
    drag=h*over
    jolt=k(.9,.2,-.6,-.2,.4,.1)
  }

  // A drop with nowhere to run it off. One shoe flat, the other knee and
  // the opposite palm on the roof, the free arm thrown back, then the eyes
  // come up first.
  function threePoint(age,h,depth,rise) {
    // Down at once: the picture holds the frame of the impact.
    const low=smooth(-.05,.017,age)*(1-rise)
    const up=smooth(.17,.36,age)
    pelvis.set(-h*.04*low,mix(.86,.455-.04*depth,low),-.07*low)
    const hip=roll(-h*7*low).multiply(pitch(8+27*low)).multiply(yaw(h*18*low))
    const back=roll(-h*4*low).multiply(pitch(13+47*low)).multiply(yaw(-h*15*low))
    const head=roll(-h*3*low).multiply(pitch(6+low*mix(47,-9,up))).multiply(yaw(-h*9*low*up))
    spine(hip,back,head)
    for(const {side,solve,socket,reach} of legs) {
      const front=side===h
      const start=socket.clone().applyQuaternion(hip).add(pelvis)
      const end=front ? V(side*.17,.096,.25+.03*low) : V(side*.21,mix(.096,.215,low),mix(-.08,-.43,low))
      end.sub(start).clampLength(.27,reach-.006).add(start)
      solve(start,end,side*(front ? .19 : .4),front ? 0 : .97*low,front ? 0 : .5*low,side*(front ? .3 : .72))
    }
    plant(-h,V(-h*.2,.03+.5*rise,.37-.2*rise),true,rise)
    arm(h,-12-57*low,36+25*low,7,25,.32,14,-12)
    aimX=-.15*h
    aimY=mix(-.6,.2,up)
    furrow=-.7*low
    drag=-.4*h*low
    jolt=1-2*smooth(0,.12,age)
  }

  // These are local rotations, so a wrist always travels on its parent's
  // arc through a change of action. Preserve an interrupted blend as well.
  const bones=Object.values(joints).filter(j=>j.parent).map(({b})=>({
    b, last:Q(), lower:Q(), pivot:b.name.startsWith('ball_') ? V() : null,
    arm:/arm|hand|shoulder/.test(b.name)
  }))
  const body=bones.filter(({b})=>/hip|spine|head|neck|leg|foot|ball/.test(b.name))
  const swim=swimming({spine,pelvis,leg,pitch,yaw,roll,arms,clavicle,elbow})
  let mode, elapsed=0, riding=false, surfaced=-Infinity, castSpan=.114, falling=0, braceUntil=-Infinity
  let lastMove=null
  const lastHip=V(), startHip=V()
  const look=uniforms.look.value, motion=uniforms.motion.value
  const lastLook=look.clone(), lastMotion=motion.clone()
  function fly(t,dt,speed,reset,action) {
    const age=action.age??0
    const reach=action.hand||0
    const hoist=action.hoist!=null
    const first=hoist && (!riding || reset)
    const beat=rig.beat
    const move=action.move||null
    const change=hoist!==riding || mode!==action.mode || (reach!==0 && reach!==hand) || move!==lastMove
    if(action.mode!=='jump') kickSide=0
    else if(lastMove==='wallrun' && move!=='wallrun') kickSide=wallSide
    lastMove=move
    if(reset) surfaced=-Infinity
    if(!reset && mode==='swim' && action.mode==='jump')surfaced=t
    if(change || reset) {
      // On an aborted dive give the legs time to get back under the hips.
      // Automatic tricks would rotate the shoulder reel away from the aim.
      const close=recover>elapsed && !action.wetTouch && (action.touchdown??Infinity)<.23
      recover=!reset && (diving>.58 || close) ? .24 : 0
      if(!reset && mode==='swing' && action.mode==='air' && !riding && elapsed>.21)
        figure=(figure+1+Math.floor(beat.variation*(hangShapes-1)*.999))%hangShapes
      arrest=action.mode==='swing' && (action.catchAge??Infinity)<.07 ? smooth(49,89,action.catchSpeed||0) : 0
      const fast=smooth(48,97,action.velocity?.length()||0)
      castSpan=t-surfaced<.48 ? .152 : .114+max(.104*arrest,.061*fast,mode==='jump' ? .025 : 0)
      castSpan=max(castSpan,.61*recover)
      drawTime=.166+max(.098*arrest,.055*fast)
    }
    riding=hoist
    if(reset || !mode) {
      elapsed=1
      hand=reach||1
      bank=0
      lastYaw=root.rotation.y
    } else if(change && !(mode==='jump' && action.mode==='air')) {
      elapsed=0
      startHip.copy(lastHip)
    }
    mode=action.mode
    if(reach) hand=reach
    const v=action.velocity?.clone().applyAxisAngle(Y,-root.rotation.y) || V(0,0,speed)
    const steer=root.rotation.y-lastYaw
    lastYaw=root.rotation.y
    const turnRate=dt?Math.atan2(sin(steer),cos(steer))/dt:0
    const ease=reset?1:1-Math.exp(-dt*12)
    bank=mix(bank,clamp(turnRate*.35,-1,1),ease)
    const fast=smooth(0,-15,v.y)
    const dive=action.dive ? .35+.65*fast : smooth(-17,-34,v.y)
    const dropping=mode==='air'||(mode==='jump'&&action.dive)
    if(reset || mode==='swim') entry=0
    if(action.wetTouch && action.touchdown!=null){
      const eta=action.touchdown
      if(entry<=.001){
        const speed=Math.hypot(v.x,v.z)
        const impact=-v.y+eta*(action.dive?50.5:23.5)
        skipping=!action.dive && speed>19 && impact<min(20,speed*.56)
        diveIn=!skipping && (action.dive || impact>21)
      }
      entry=min(smooth(.396,.039,eta),entry+dt*6.4)
    }else entry=max(0,entry-dt*5.6)
    diveAge=dropping && dive>.04 ? (reset?age:diveAge+dt) : 0
    diving=mix(diving,dropping?dive:0,ease)
    let eta=action.touchdown??Infinity
    const deep=dropping && action.water==null ? smooth(54,93,-v.y) : 0
    // A fast fall can cross a narrow seam in the final two frames.
    // Keep the legs committed until the last predicted contact time.
    const righting=recover && elapsed<recover+.66 && !action.wetTouch && mode!=='swim'
    if(righting) {
      if(t<=braceUntil)eta=min(eta,braceUntil-t)
      if(eta<.24)braceUntil=t+eta
    } else if(reset || !deep || action.wetTouch)braceUntil=-Infinity
    else if(eta<.1)braceUntil=t+eta
    else if(t<=braceUntil)eta=braceUntil-t
    // A wall can kill all forward speed in one tick during recovery.
    // Anticipate a low ledge but keep the turn until a real prediction.
    if(deep && action.clearance>0)eta=min(eta,max(.39,action.clearance/-v.y))
    const low=righting && action.dive && v.y<-9 && action.clearance>0
      ? smooth(.23,.083,action.clearance/-v.y) : 0
    const target=action.wetTouch ? 0 : max(low,smooth(.39+.19*deep,.116,eta))
    const next=mix(brake,target,reset?1:1-Math.exp(-dt*23))
    brake=reset ? next : brake+clamp(next-brake,-3.1*dt,7.3*dt)
    // If the forecast shortens mid-turn, bring both feet under the hips
    // before touchdown, even while the grip is changing.
    if(righting) {
      brake=max(brake,min(brake+11*dt,smooth(.188,.055,eta)))
      recover=min(recover,elapsed+.91*eta+.4*dt)
    }
    freefall=descentPose.step(t,dt,reset,action,v,bank)
    if(!action.glide && mode!=='air' && mode!=='jump') soaring=0
    if(mode==='swim') {
      const expression=swim(t,dt,reset||change,v,bank,action)
      ;({aimX,aimY,furrow,drag,jolt}=expression)
    } else if((move==='zip' || move==='point') && action.anchor) zip(action.moveAge??age,v,action,beat,move==='point')
    else if(move==='wallrun' && action.runWall) wallrun(dt,reset||change,v,action)
    else if(hoist) ascend(age,dt,first,v,action,beat)
    else if(mode==='swing') {
      const tension=action.tension??1
      carried=reset||change ? tension : mix(carried,tension,1-Math.exp(-dt*8))
      // The corner is the anchor: the wall is on the side the line leaves.
      const side=move==='corner' && action.anchor ? Math.sign(cornerSide(action.anchor))||hand : 0
      wrap=reset ? side : mix(wrap,side,1-Math.exp(-dt*7))
      if(Math.abs(wrap)<.004) wrap=0
      swing(age,v,action,beat,righting)
    } else if(mode==='wall') wall(age,dt,reset||change,v,beat,action.lip)
    else if(mode==='vault') vault(age,action,beat)
    else {
      // A tap of dive can take several metres per second out of a rising
      // jump in one tick. Let the torso catch up over the next few frames.
      const limit=63*dt
      falling=reset || elapsed===0 ? v.y : falling+clamp(v.y-falling,-limit,limit)
      if(righting) falling=mix(falling,v.y,brake)
      v.y=falling
      floatPose(t,v,action,beat)
      if(move==='launch') overlay(1-smooth(.3,.58,beat.age),spring,beat,v)
      else if(mode==='jump' && kickSide) overlay(1-smooth(.2,.42,beat.age),kick,beat,v)
      else if(mode==='jump' && rig.rebound>0) {
        const held=rig.rebound
        overlay(held*(1-smooth(.15,.34,beat.age)),(b,w)=>spring(b,w,held),beat,v)
      }
      soarTime=t
      soaring=reset ? +!!action.glide : mix(soaring,action.glide?1:0,1-Math.exp(-dt*(action.glide?9:18)))
      if(soaring>.002) overlay(soaring,soar,beat,v)
    }
    root.userData.soaring=soaring
    look.set(aimX,aimY,look.z,furrow)
    const pace=v.length()
    motion.set(drag,jolt,.77+.22*smooth(7,29,pace),pace)
    elapsed+=dt
    const span=righting && eta<.23 ? recover : max(recover,hoist ? .122 : mode==='swing' ? drawTime : mode==='wall'||mode==='vault' ? .115 :
      mode==='swim' ? .28 : beat.fromWater ? .162 :
      beat.origin==='release' ? (beat.links ? .118 : .139) : .19)
    if(elapsed<span) {
      const f=smooth(0,span,elapsed)
      pelvis.lerp(startHip,1-f)
      // Blend incrementally toward the live target. Going back to the
      // original pose each frame can flip an arm as it passes 180 degrees.
      const retain=duration=>(1-smooth(0,duration,elapsed))/max(.00001,1-smooth(0,duration,elapsed-dt))
      const rest=retain(span), cast=mode==='swing'?retain(min(castSpan,span)):rest
      for(const {b,last,arm} of bones) b.quaternion.slerp(last,arm?cast:rest)
      look.lerp(lastLook,rest)
      motion.lerp(lastMotion,rest)
      motion.w=pace
    }
    if(hoist && action.hoist<.14) clearWall(action.holdDist||.35)
    // A moving wall or sudden obstruction can reverse an IK target in
    // one tick. Give the joint an arc through those interruptions.
    // Fast catches need enough arm speed to keep a planted palm in place.
    const step=dt*(mode==='wall' && elapsed>.115
      ? mix(24,35+16*smooth(8,14,v.y),smooth(.132,.219,age)) : 28)
    const threshold=cos(.5*min(PI,step))
    for(const {b,last} of bones) {
      const q=b.quaternion
      if(!reset && dt>0 && Math.abs(q.dot(last))<threshold)
        q.slerp(last,1-step/q.angleTo(last))
      last.copy(q)
    }
    lastHip.copy(pelvis)
    lastLook.copy(look)
    lastMotion.copy(motion)
  }
  function expression() {
    look.set(aimX,aimY,look.z,furrow)
    motion.set(drag,jolt,motion.z,motion.w)
  }
  // Poses played on the roof, for movement.js. Each draws the whole figure.
  fly.tumble=(u,side)=>{ tumble(u,side); expression() }
  fly.threePoint=(age,side,depth,rise)=>{ threePoint(age,side,depth,rise); expression() }
  return fly
}
