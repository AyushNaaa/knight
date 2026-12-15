import test from 'node:test'
import assert from 'node:assert/strict'
import {rainSetting,catchments} from '../src/world/weather.js'

test('rain survives reloads and storage restrictions',()=>{
  const storage=new Map(),uniform={value:0}
  const saved=()=>({getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)})
  const first=rainSetting(uniform,saved)
  assert.equal(uniform.value,1)
  first.toggle()
  assert.equal(uniform.value,0)
  const again=rainSetting(uniform,saved)
  assert.equal(again.enabled,false)
  again.toggle()
  assert.equal(rainSetting(uniform,saved).enabled,true)
  const privateMode=rainSetting(uniform,()=>{throw Error('storage unavailable')})
  privateMode.toggle()
  assert.equal(privateMode.enabled,false)
  assert.equal(uniform.value,0)
})

test('rain impacts follow the highest exposed surface and clear to sea after travel',()=>{
  const field=catchments()
  const site={minX:-4,maxX:4,minZ:-4,maxZ:4,x:0,z:0,w:8,d:8,cos:1,sin:0,player:true}
  const geo={query:()=>[{...site,maxY:0},{...site,maxY:10,slope:1},{...site,maxY:20,dynamic:true}],
    top:(s,x,z)=>s.maxY+(s.slope?z*.1:0)}
  const {data,width}=field.map.image
  const at=(x,z)=>data[(z-field.origin.y)*width+x-field.origin.x]
  field.update(geo,{x:0,z:0})
  assert.ok(Math.abs(at(1,2)-10.25)<.001)
  assert.ok(Math.abs(at(4,2)+22.2)<.001)
  const revision=field.map.version
  field.update(geo,{x:1,z:1})
  assert.equal(field.map.version,revision)
  field.update(geo,{x:100,z:-200})
  assert.ok(Math.abs(at(100,-200)+22.2)<.001)
  field.map.dispose()
})
