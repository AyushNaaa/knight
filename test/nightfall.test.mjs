import test from 'node:test'
import assert from 'node:assert/strict'
import {createMotor} from '../src/game/motor.js'
import {area,limits,originalLimits,waterAt,crossings,islands} from '../src/world/atlas.js'

function simulation(shapes=[],origin=[0,350,0]){
  const motor=createMotor({shapes})
  motor.reset(origin)
  let t=0
  const tick=(frames,input={},pitch=0)=>{
    for(let i=0;i<frames;i++)motor.step(++t/60,1/60,input,0,pitch)
  }
  return {motor,tick}
}

test('a real lip supports a powered ascent and a cape launch',()=>{
  for(const h of [15,32,80,112]){
    const {motor,tick}=simulation([
      {x:0,y:-1,z:0,w:200,h:2,d:200,tag:'ground'},
      {x:0,y:h/2,z:-40,w:18,d:20,h,tag:'block'}
    ],[0,0,0])
    tick(1,{grip:true},-.38)
    assert.equal(motor.action.anchor.y,h)
    for(let i=0;i<190&&!motor.action.glide;i++)tick(1,{glide:true},-.28)
    assert.ok(motor.action.glide && motor.position.y>h)
    assert.ok(motor.velocity.z< -30 && motor.velocity.y>0)
    tick(1)
    assert.equal(motor.action.glide,false)
  }
})

test('a jet needs a fresh tap and enough fuel. Recovery waits for idle time',()=>{
  const {motor,tick}=simulation()
  for(let i=0;i<4;i++){
    tick(1,{jetDown:true})
    tick(23)
    assert.equal(motor.fuel,1-(i+1)/4)
  }
  tick(1,{jetDown:true})
  assert.ok(motor.action.jetAge>.35)
  assert.equal(motor.fuel,0)
  tick(95)
  assert.ok(motor.fuel>0&&motor.fuel<.25)
  tick(500)
  assert.equal(motor.fuel,1)
})
test('a dive feeds a pull-up and an empty sky has no anchors',()=>{
  const {motor,tick}=simulation()
  tick(20)
  tick(1,{jumpDown:true})
  assert.equal(motor.action.anchor,null)
  tick(140,{glide:true},1.12)
  const fast=motor.velocity.length()
  assert.ok(fast>42)
  tick(75,{glide:true},-.64)
  const low=motor.position.y
  tick(32,{glide:true},-.64)
  assert.ok(motor.position.y>low+5 && motor.velocity.length()<fast)
})
test('play area increases by approximately 44% and crossings link land across water',()=>{
  assert.equal(islands.length,3)
  assert.ok(Math.abs(area(limits)/area(originalLimits)-1.44)<.002)
  for(const {x1,z1,x2,z2,name} of crossings){
    assert.ok(!waterAt(x1,z1) && !waterAt(x2,z2),name)
    assert.ok(waterAt((x1+x2)/2,(z1+z2)/2),name)
  }
})
