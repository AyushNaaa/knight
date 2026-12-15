import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {chassis} from '../src/game/vehicle/chassis.js'
import {geometry} from '../src/game/motion/geometry.js'
import {asphalt} from '../src/world/street/map.js'

function road({shapes=[],movers,isWater,x=0,z=0,yaw=0}={}){
  const geo=geometry({shapes,movers},new Vector3(x,asphalt,z))
  const car=chassis(geo,isWater)
  assert.ok(car.place({x,y:asphalt,z,yaw}))
  let frame=0
  function run(count,input){
    let peakImpact=0
    for(let i=0;i<count;i++){
      geo.update(++frame/60,car.position,1/60)
      car.drive(1/60,input)
      peakImpact=Math.max(peakImpact,car.impact)
      assert.ok(Number.isFinite(car.position.lengthSq()))
      assert.equal(car.velocity.y,0)
    }
    return peakImpact
  }
  return {car,run}
}

test('the accelerator shifts through gears and boost increases steady speed',()=>{
  const standard=road(),boosted=road()
  standard.run(1200,{y:1})
  boosted.run(1200,{y:1,run:true})
  assert.ok(standard.car.speed>50)
  assert.ok(boosted.car.speed>standard.car.speed+5&&boosted.car.speed<74)
  assert.ok(Number(boosted.car.gear)>=5)
  assert.equal(boosted.car.position.y,asphalt)
})

test('opposite input brakes to a full stop before engaging reverse',()=>{
  const {car,run}=road()
  run(120,{y:1})
  assert.ok(car.speed>16)
  const start=car.position.z
  run(70,{y:-1})
  assert.equal(car.speed,0)
  assert.ok(car.position.z-start>7&&car.position.z-start<12)
  run(180,{y:-1})
  assert.equal(car.gear,'R')
  assert.ok(car.position.z<start&&car.speed>=-12.6&&car.speed< -11)
})

test('left and right turns are mirrored and handbraking allows rear slip',()=>{
  const left=road(),right=road(),drift=road()
  for(const {run} of [left,right,drift])run(120,{y:1})
  left.run(30,{x:-1})
  right.run(30,{x:1})
  drift.run(30,{x:1,jump:true})
  assert.ok(left.car.yaw>.25&&left.car.position.x>.5)
  assert.equal(left.car.yaw,-right.car.yaw)
  assert.equal(left.car.position.x,-right.car.position.x)
  assert.ok(drift.car.slip>right.car.slip&&drift.car.speed<right.car.speed)
  drift.run(180,{jump:true})
  assert.equal(drift.car.velocity.length(),0)
})

for(const [kind,shape] of [['thin barrier',{w:9,d:.04}],['post',{r:.08}]]){
  test('at speed the hull stops at a '+kind+' and can back away',()=>{
    const {car,run}=road({shapes:[{x:0,y:asphalt+1,z:400,h:2,...shape}]})
    assert.ok(run(800,{y:1,run:true})>48)
    assert.ok(car.position.z>396&&car.position.z<398)
    run(120,{y:-1})
    assert.ok(car.position.z<390)
  })
}

test('a glancing impact retains forward momentum alongside a wall',()=>{
  const wall={x:6,y:asphalt+2,z:100,w:1,d:200,h:4}
  const {car,run}=road({shapes:[wall],yaw:.22})
  assert.ok(run(180,{y:1})>1)
  assert.ok(car.position.x<4.4&&car.position.z>30&&car.speed>17)
})

test('impact speed reflects the closing speed of moving traffic',()=>{
  const movers=t=>[{x:0,y:asphalt+.8,z:40-10*t,w:2,d:4,h:1.6,vz:-10}]
  const {car,run}=road({movers})
  assert.ok(run(125,{y:1})>25)
  assert.ok(car.position.z<15&&car.velocity.z<0)
})

test('an unsupported quay stops the front axle and allows reversing to safety',()=>{
  const {car,run}=road({isWater:(x,z)=>z>=21})
  assert.ok(run(180,{y:1})>15)
  assert.ok(car.position.z>19&&car.position.z+1.57<21)
  assert.equal(car.position.y,asphalt)
  assert.equal(car.speed,0)
  run(120,{y:-1})
  assert.ok(car.position.z<11)
})

test('all wheels follow a sloped bridge above open water, with no airborne placement',()=>{
  const deck={tag:'bridge',x:0,y:asphalt+4.5,z:50,w:9,d:100,h:1,slope:.1}
  const {car,run}=road({shapes:[deck],isWater:(x,z)=>z>0,z:-8})
  assert.equal(car.canPark({x:0,y:asphalt+18,z:10,yaw:0}),false)
  assert.equal(car.canPark({x:10,y:asphalt,z:10,yaw:0}),false)
  run(180,{y:1})
  assert.ok(car.position.z>20)
  assert.ok(Math.abs(car.position.y-asphalt-.1*car.position.z)<1e-6)
  assert.ok(Math.abs(Math.tan(car.pitch)-.1)<1e-6)
})

test('overhangs clear the canopy but stop the swept rear fins on both sides',()=>{
  for(const x of [-1.1,0,1.1]){
    const {run,car}=road({shapes:[{x,y:asphalt+1.56,z:8,w:.3,h:.16,d:.4}]})
    run(180,{y:1})
    if(x===0)assert.ok(car.position.z>15)
    else assert.ok(car.position.z>9&&car.position.z<10.5)
  }
})

test('a sloping shop threshold stops the nose before the front axle reaches it',()=>{
  const step={tag:'threshold',x:0,y:asphalt+.21,z:12,w:4,d:1,h:.5,slope:.4}
  const {car,run}=road({shapes:[step]})
  let peak=0
  for(let i=0;i<180;i++){
    peak=Math.max(peak,run(1,{y:1}))
    assert.ok(car.position.z+2.674<=11.5)
  }
  assert.ok(peak>5)
})
