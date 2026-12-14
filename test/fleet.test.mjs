import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Matrix4, Scene, Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {geometry} from '../src/game/motion/geometry.js'
import {neo, loadProps} from '../src/world/neo.js'
import {fauna} from '../src/world/fauna.js'

function fixture(t){
  // Node has no file: fetch. Only replace the transport so the real GLBs,
  // custom attributes, geometry decoding and scene setup are still exercised.
  t.mock.method(GLTFLoader.prototype,'loadAsync',async function(url){
    const bytes=await readFile(new URL(url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  })
  const steps=[]
  const scene=new Scene()
  const ctx={scene,inView:()=>true,u:{},tick:fn=>steps.push(fn),shapes:[
    {x:680,y:-19.15,z:105,w:3400,h:.2,d:3300},
    {x:122,y:240,z:294,w:7,d:10,h:501}
  ]}
  const player=new Vector3()
  const camera={position:new Vector3()}
  const game={motor:geometry(ctx,player)}
  let frame=0
  const tick=(count=1)=>{
    for(let i=0;i<count;i++){
      for(const fn of steps)fn(frame/60,1/60,camera,player)
      frame++
    }
    for(const node of scene.children){
      if(!node.isInstancedMesh)continue
      assert(node.count<=node.instanceMatrix.count)
      assert(node.instanceMatrix.array.every(Number.isFinite))
    }
  }
  return {ctx,game,scene,player,camera,tick}
}

test('sky traffic has detailed and distant geometry and follows every island',async t=>{
  const {ctx,game,camera,player,tick,scene}=fixture(t)
  const props=await loadProps(new URL('../art/props.glb',import.meta.url).href)
  for(const name of ['Aerocar','Airship','Dragon','Drone','Bush','Tree']){
    const full=props[name],far=props[name+'Low']
    assert(full.index.count>far.index.count)
    for(const mesh of [full,far]){
      assert.equal(mesh.attributes.position.count,mesh.attributes._part.count)
      if(name==='Dragon')assert(mesh.attributes._spine&&mesh.attributes._wing)
    }
  }
  const {dragons}=neo(ctx,game,props)
  assert(dragons.length>=3)
  for(const [x,z] of [[94,294],[400,-1000],[1623,652]]){
    camera.position.set(x,95,z)
    player.copy(camera.position)
    tick(4)
    assert(scene.getObjectByName('Sky lanes distant').count>0)
    assert(dragons.some(d=>d.mesh.geometry===props.Dragon))
    assert(dragons.some(d=>d.mesh.geometry===props.DragonLow))
  }
})

test('sweepers give way and a startled bat colony clears a tall obstacle',async t=>{
  const {ctx,game,scene,player,camera,tick}=fixture(t)
  const report=fauna(ctx,game,[{x:94,y:478,z:294}])
  await report.ready
  assert(report.loaded&&report.robots>0)
  const near=scene.getObjectByName('Sweeper'),far=scene.getObjectByName('SweeperLow')
  const bat=scene.getObjectByName('Bat'),matrix=new Matrix4()
  const forward=()=>new Vector3(0,0,1).transformDirection(matrix)
  for(const [x,z] of [[94,294],[400,-1000],[1623,652]]){
    camera.position.set(x,-18,z)
    tick()
    assert(near.count+far.count>0)
    const closest=near.count?near:far
    closest.getMatrixAt(0,matrix)
    camera.position.setFromMatrixPosition(matrix)
    const ahead=forward()
    player.copy(camera.position).addScaledVector(ahead,2)
    tick(22)
    assert(near.geometry.attributes.motion.getZ(0)>.6)
    tick(130)
    near.getMatrixAt(0,matrix)
    assert(forward().dot(ahead)<-.98)
  }
  camera.position.set(94,482,294)
  tick()
  assert.equal(bat.count,report.bats)
  for(let frame=0;frame<240;frame++){
    bat.getMatrixAt(0,matrix)
    player.setFromMatrixPosition(matrix)
    tick()
    for(let i=0;i<bat.count;i++){
      bat.getMatrixAt(i,matrix)
      const {12:x,13:y,14:z}=matrix.elements
      if(Math.abs(x-122)<4&&Math.abs(z-294)<5.5)assert(y>491)
    }
  }
  assert(bat.geometry.attributes.motion.getZ(0)>.95)
})
