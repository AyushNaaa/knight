import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {createLens} from '../src/game/camera.js'

const tick=1/60

function body(){
  const position=new Vector3()
  return {position,velocity:new Vector3(),action:{mode:'air'},cast:(a,b)=>a.distanceTo(b)}
}
test('free roam leaves camera control with the pilot without a destination',()=>{
  const fly=face=>{
    const camera=new PerspectiveCamera(50,9/19.5,.1,4000),motor=body()
    motor.position.set(300,120,-400)
    motor.velocity.set(0,-5,-40)
    Object.assign(motor.action,{age:0,velocity:motor.velocity,hand:0,anchor:null,wall:null,support:null,grade:null,
      sample:null,impact:0,tension:0,dive:false,touchdown:Infinity,clearance:120,drop:0,releaseRise:0,catchAge:Infinity,
      catchSpeed:0,ascent:null,hoist:null})
    motor.yaw=Math.PI
    const lens=createLens(camera,motor,{})
    lens.reset({yaw:0,pitch:.3,zoom:6.1})
    if(face)lens.face()
    for(let i=0;i<60;i++){
      motor.position.addScaledVector(motor.velocity,tick)
      lens.update(tick,{},motor.position,null)
    }
    return [lens.yaw,lens.pitch,...camera.position.toArray()]
  }
  assert.deepEqual(fly(true),fly(false))
})
