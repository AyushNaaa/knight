import test from 'node:test'
import assert from 'node:assert/strict'
import {Batch} from '../src/world/batch.js'
import {bay} from '../src/world/el/steel.js'
import {line,bents,schedule} from '../src/world/el/plan.js'

const triangles=level=>{
  const b=new Batch()
  bay(b,level)
  return b.indexCount/3
}

test('each step down in detail draws a bay of the elevated line far cheaper',()=>{
  const [far,mid,near]=[0,1,2].map(triangles)
  assert.ok(far>0 && far*8<mid,`far ${far}, mid ${mid}`)
  assert.ok(mid*4<near,`mid ${mid}, near ${near}`)
  assert.ok(far<=100,`far ${far}`)
})

test('the elevated line keeps a tall clear street under it',()=>{
  assert.ok(line.under+19.2>=12)
  assert.ok(bents.length>40)
  for (let i=1;i<bents.length;i++) assert.ok(Math.abs(bents[i]-bents[i-1]-line.bay)<1e-6)
})

test('the inland trains keep a fixed number of slots',()=>{
  for (const t of [0,17,59.5,61,119,240.25]) assert.equal(schedule(t).length,4)
})
