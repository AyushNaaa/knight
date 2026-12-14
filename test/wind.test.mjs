import test from 'node:test'
import assert from 'node:assert/strict'
import {winds} from '../src/game/motion/wind.js'
import {annex} from '../src/world/street/map.js'

const heading={x:0,z:0}

// Fly in a straight line from a point and report where the edge holds you.
function fly(from,velocity,ctx={borough:true,crossing:true}){
  const {wind}=winds(ctx)
  const p={...from}, v={x:0,y:0,z:0}, dt=1/60
  for(let i=0;i<3600;i++){
    v.x=velocity.x; v.z=velocity.z
    wind(p,v,dt,true,heading)
    p.x+=v.x*dt; p.z+=v.z*dt
  }
  return p
}

test('the inland quarter can be entered between its outer avenues',()=>{
  const p=fly({x:422,y:60,z:1100},{x:0,z:30})
  assert.ok(p.z>1600,'travels deep into the inland streets')
  assert.ok(p.z<=annex.crossings.at(-1),'and stops at the last cross street')
})

test('the old far edge still holds beside the inland quarter',()=>{
  for(const x of [-800,annex.avenues[0]-60,annex.avenues.at(-1)+30]){
    const p=fly({x,y:60,z:1100},{x:0,z:30})
    assert.ok(Math.abs(p.z-1218)<1,'held at the far edge from x='+x)
  }
})

test('the inland quarter is closed on both sides',()=>{
  const west=fly({x:422,y:60,z:1450},{x:-30,z:0})
  const east=fly({x:422,y:60,z:1450},{x:30,z:0})
  assert.ok(Math.abs(west.x-(annex.avenues[0]+1))<1)
  assert.ok(Math.abs(east.x-(annex.avenues.at(-1)-1))<1)
})

test('a diagonal into either inner corner cannot slip around it',()=>{
  for(const [x,dir] of [[annex.avenues[0]+50,-1],[annex.avenues.at(-1)-52,1]]){
    for(const z of [1150,1180,1210]){
      const p=fly({x,y:60,z},{x:dir*30,z:30})
      const beside=Math.max(annex.avenues[0]+1-p.x,p.x-(annex.avenues.at(-1)-1))
      assert.ok(beside<1||p.z<1219,'stayed inside from '+x+','+z+' at '+p.x.toFixed(1)+','+p.z.toFixed(1))
    }
  }
})

test('you can come back out of the inland quarter and across the city',()=>{
  const p=fly({x:422,y:60,z:1600},{x:-20,z:-30})
  assert.ok(p.z<0&&p.x<annex.avenues[0])
})

test('the smaller cities keep their limits',()=>{
  const p=fly({x:0,y:10,z:0},{x:0,z:30},{expanded:true})
  assert.ok(Math.abs(p.z-553)<1)
})
