import test from 'node:test'
import assert from 'node:assert/strict'
import {band,footprints} from '../src/game/routes/minimap.js'

test('roofs fall in bands of height above the street',()=>{
  assert.deepEqual([0,29.9,30,79,80,149,150,249,250,460].map(band),[0,0,1,1,2,2,3,3,4,4])
})

test('footprints keep standing blocks, lowest first, with their height above the street',()=>{
  const blocks=footprints([
    {x:10,y:180,z:20,w:30,h:400,d:30,tag:'building'},
    {x:10,y:-4.2,z:20,w:60,h:30,d:60,yaw:.5},
    {x:0,y:-19,z:0,w:40,h:.4,d:40,tag:'paving'},
    {x:0,y:0,z:0,w:20,h:20,d:20,tag:'prop'},
    {x:0,y:0,z:0,w:20,h:20,d:20,dynamic:true},
    {x:5,y:0,z:5,r:6,h:30}
  ])
  assert.equal(blocks.length,18)
  const rows=[0,6,12].map(i=>Array.from(blocks.subarray(i,i+6),v=>Math.round(v*100)/100))
  assert.deepEqual(rows,[
    [10,20,30,30,.5,30],
    [5,5,6,6,0,34.2],
    [10,20,15,15,0,399.2]
  ])
})
