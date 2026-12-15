import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {geometry} from '../src/game/motion/geometry.js'
import {createVehicle} from '../src/game/vehicle.js'
import {asphalt} from '../src/world/street/map.js'

test('exit selects the side clear of approaching traffic and permits reboarding',async()=>{
  const position=new Vector3(53,asphalt,802),velocity=new Vector3()
  const action={mode:'ground'}
  let traffic=[]
  const ctx={shapes:[],camera:new PerspectiveCamera(),movers:()=>traffic.slice()}
  const motor={position,velocity,action,geo:geometry(ctx,position),cast:()=>20,
    reset(point){position.copy(point);velocity.set(0,0,0);action.mode='ground'}}
  const actor={root:{position:new Vector3()}}
  const lens={yaw:0,pitch:.13,reset(){}}
  const car=createVehicle(ctx,motor,actor,lens,async()=>({root:{},pose(){}}))
  await car.ready
  let frame=0
  function press(){
    for(let i=0;i<150;i++)car.step(++frame/60,1/60,{carDown:i===0},{})
  }
  press()
  assert.equal(car.mode,'drive')
  const {x,z}=car.position
  traffic=[{x:x-2.11,z:z-17,y:asphalt+.75,w:1.9,d:4,h:1.5,vz:10,tag:'car'}]
  press()
  assert.equal(car.mode,'parked')
  assert.ok(position.x>x,'exit on the side away from incoming cars')
  press()
  assert.equal(car.mode,'drive')
})
