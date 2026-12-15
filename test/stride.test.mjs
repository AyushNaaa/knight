import test from 'node:test'
import assert from 'node:assert/strict'
import {createMotor} from '../src/game/motor.js'

function runway(hz=60){
  const motor=createMotor({shapes:[{x:0,y:-1,z:0,w:400,h:2,d:400,tag:'ground'}]})
  motor.reset([0,0,0])
  let n=0
  const step=input=>motor.step(++n/hz,1/hz,input,0,0)
  for(let i=0;i<hz;i++)step({})
  return {motor,step}
}

test('running a bend carries speed at walk, run and sprint pace without gaining speed',()=>{
  for(const hz of [30,60,120])for(const [pace,flags] of [[2.55,{walk:true}],[7.6,{}],[17.4,{run:true}]]){
    const {motor,step}=runway(hz)
    for(let i=0;i<hz;i++)step({...flags,y:1})
    assert.ok(Math.abs(motor.runSpeed-pace)<.001)
    for(let i=0;i<hz*.4;i++){
      step({...flags,x:1,y:1})
      assert.ok(Math.abs(motor.runSpeed-pace)<.02,'bend speed '+motor.runSpeed+' at '+hz)
    }
    assert.ok(Math.abs(motor.velocity.x-pace/Math.SQRT2)<.01)
  }
})

test('a reversal brakes through zero and a released run stops within a stride',()=>{
  const {motor,step}=runway()
  for(let i=0;i<36;i++)step({y:1})
  for(let i=0;i<25;i++){
    step({y:-1})
    assert.ok(Math.abs(motor.velocity.x)<.001)
  }
  assert.ok(motor.velocity.z>7.59)
  const z=motor.position.z
  for(let i=0;i<18;i++)step({})
  assert.equal(motor.runSpeed,0)
  assert.ok(motor.position.z-z<.75)
})

test('a sprint starts at running pace and builds to full speed over about half a second',()=>{
  for(const hz of [30,60,120]){
    const {motor,step}=runway(hz)
    const at={}
    for(let i=1;i<=hz;i++){
      step({run:true,y:1})
      for(const s of [.2,.4,.8])if(Math.abs(i/hz-s)<.5/hz)at[s]=motor.runSpeed
    }
    assert.ok(at[.2]>=7.6&&at[.2]<12,'early sprint '+at[.2]+' at '+hz)
    assert.ok(at[.4]>at[.2]+3&&at[.4]<17.4,'building sprint '+at[.4]+' at '+hz)
    assert.ok(Math.abs(at[.8]-17.4)<.001,'full sprint '+at[.8]+' at '+hz)
  }
})
