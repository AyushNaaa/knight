import {crossings} from '../src/world/atlas.js'
import {chassis} from '../src/game/vehicle/chassis.js'
import {geometry} from '../src/game/motion/geometry.js'
import {Vector3} from 'three'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

export async function routes(page,path){
  const rows=await page.evaluate(bridges=>bridges.map(({x1,z1,x2,z2})=>
    vanta.game.motor.geo.query(x1-9,z1-9,x2+9,z2+9,[],-23,14)
      .filter(s=>s.player&&!s.dynamic)
      .map(({x,y,z,w,d,h,r,slope,tag,yaw})=>({x,y,z,w,d,h,r,slope,tag,yaw}))),crossings)
  writeFileSync(path,JSON.stringify(rows))
  return check(rows)
}

export function check(rows){
  const misses=[]
  for(const [index,{name,x1,z1,x2,z2}] of crossings.entries()){
    const geo=geometry({shapes:rows[index]},new Vector3())
    const car=chassis(geo)
    for(const reverse of [false,true]){
      const yaw=Math.atan2(x2-x1,z2-z1)+(reverse?Math.PI:0)
      const start={x:reverse?x2:x1,z:reverse?z2:z1,y:-19.2,yaw}
      const placed=car.place(start)
      const length=Math.hypot(x2-x1,z2-z1)
      let d=0
      for(let i=0;placed&&i<1500&&d<length-2;i++){
        car.drive(1/60,{x:0,y:1})
        d=Math.hypot(car.position.x-start.x,car.position.z-start.z)
      }
      console.log(name,reverse?'reverse':'forward','travel',d.toFixed(1),'of',length)
      if(d<length-2)misses.push({name,reverse,placed,position:car.position.toArray()})
    }
  }
  assert.deepEqual(misses,[])
}
