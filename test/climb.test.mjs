import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {makePlayer} from '../src/player/index.js'

test('the climber alternates planted pads with a narrow, level stride and settles on the wall',async()=>{
  const {buffer,byteOffset,byteLength}=await readFile(new URL('../art/hero.glb',import.meta.url))
  const pilot=makePlayer(await new GLTFLoader().parseAsync(buffer.slice(byteOffset,byteOffset+byteLength),''))
  const hip=pilot.bones.find(b=>b.name==='hip')
  const knees=pilot.bones.filter(b=>/^lowerleg_[lr]$/.test(b.name))
  const action={mode:'wall',wall:new Vector3(0,0,-1),velocity:new Vector3(),clearance:130,touchdown:Infinity}
  const dt=1/120
  let tick=0
  for(const [x,y] of [[0,7.8],[3,7.8],[6,0],[0,14],[0,0]]){
    action.velocity.set(x,y,0)
    const planted=[0,0,0,0],clear=[0,0,0,0]
    let last
    for(let i=0;i<240;i++){
      action.age=tick*dt
      pilot.root.position.addScaledVector(action.velocity,dt)
      pilot.update(action.age,dt,0,tick===0,action)
      tick++
      const points=pilot.wallContacts()
      // Measure the posed sockets in world space after the transition.
      if(i>60){
        assert.ok(Math.abs(hip.position.x)<.026)
        assert.ok(Math.abs(hip.position.y-.89)<.012)
        assert.ok(Math.abs(hip.position.z+.16)<.008)
        for(const knee of knees)assert.ok(Math.abs(knee.matrixWorld.elements[12]-pilot.root.position.x)<.39)
        for(const [j,p] of points.entries()){
          assert.ok(p.z<.353,'pad penetrated the surface')
          if(p.z<.32)clear[j]++
          if(p.z>.345&&last[j].z>.345&&p.distanceTo(last[j])<.002)planted[j]++
        }
      }
      last=points.map(p=>p.clone())
    }
    for(let j=0;j<4;j++){
      if(x||y){
        assert.ok(planted[j]>=4,'missing load on pad '+j+' at '+x+', '+y)
        assert.ok(clear[j]>=8,'pad never lifted '+j)
      }else assert.equal(planted[j],179,'stationary pad slipped '+j)
    }
  }
})
