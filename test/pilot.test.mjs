import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Scene,Vector3} from 'three'
import {createFiber} from '../src/game/fiber.js'
import {makePlayer} from '../src/player/index.js'

async function model(name){
  const {buffer,byteOffset,byteLength}=await readFile(new URL('../art/'+name+'.glb',import.meta.url))
  return new GLTFLoader().parseAsync(buffer.slice(byteOffset,byteOffset+byteLength),'')
}

test('the pilot keeps rigid flight kit on a normalized skeleton',async()=>{
  const pilot=makePlayer(await model('hero'))
  const {skinWeight,skinIndex,_part}=pilot.actor.geometry.attributes
  const ids=new Set(_part.array)
  for(const id of [6,7,8,9,10,11]) assert(ids.has(id))
  for(let i=0;i<skinWeight.count;i++){
    const w=skinWeight.getX(i)+skinWeight.getY(i)+skinWeight.getZ(i)+skinWeight.getW(i)
    assert(Math.abs(1-w)<.00001)
    if(_part.getX(i)>=6) assert.equal(skinWeight.getX(i),1)
    for(let j=0;j<4;j++) assert(skinIndex.getComponent(i,j)<pilot.bones.length)
  }
  const head=(await model('grapple')).scene.getObjectByName('Clutch')
  const parts=new Set(head.geometry.attributes._part.array)
  for(const id of [12,13,14]) assert(parts.has(id),'three distinct hinged jaws')
})

test('the cape deploys, trims with speed and packs away during a catch or on release',async()=>{
  const pilot=makePlayer(await model('hero'))
  const cape=pilot.root.getObjectByName('Flight cape')
  let tick=0
  const action={velocity:new Vector3(),clearance:130,touchdown:Infinity,tension:.75}
  function pose(mode,frames,v,glide=false,hand=0){
    const anchor=hand?new Vector3(9*hand,26,10):null
    Object.assign(action,{mode,glide,hand,anchor})
    action.velocity.fromArray(v)
    for(let i=0;i<frames;i++){
      action.age=i/60
      pilot.update(tick/60,1/60,0,tick===0,action)
      tick++
      assert(pilot.bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)))
      assert(pilot.wrists.every(w=>w.toArray().every(Number.isFinite)))
    }
    if(cape.visible){
      cape.geometry.computeBoundingBox()
      return cape.geometry.boundingBox.getSize(new Vector3()).x
    }
    return 0
  }
  assert.equal(pose('ground',1,[0,0,0]),0)
  const full=pose('air',55,[0,-3,28],true)
  assert(full>3.85)
  const trimmed=pose('air',55,[0,-61,74],true)
  assert(trimmed>3&&trimmed<full-.2)
  assert.equal(pose('swing',28,[0,25,29],false,1),0)
  assert.equal(pose('swing',28,[0,16,24],false,-1),0)
  assert.equal(pose('wall',23,[0,8,0]),0)
  assert(pose('air',36,[0,9,23],true)>3.85)
  assert.equal(pose('air',16,[0,-16,24]),0)
  assert.equal(pose('land',24,[0,0,0]),0)
})

test('each wrist casts, locks and retrieves a three-jaw hook, including on short taps',async t=>{
  const asset=await model('grapple')
  t.mock.method(GLTFLoader.prototype,'load',(url,done)=>{
    assert.match(url,/art\/grapple\.glb$/)
    done(asset)
  })
  const scene=new Scene()
  const u={paint:{value:1},lit:{value:1},night:{value:1},wind:{value:0}}
  const fiber=createFiber({scene,u})
  const player={wrists:[new Vector3(.3,1.4,0),new Vector3(-.3,1.4,0)]}
  const action={mode:'swing',velocity:new Vector3(),tension:.6}
  const motor={position:new Vector3(),action}
  let frame=0
  const tick=(n=1)=>{
    for(let i=0;i<n;i++)fiber.step(frame++/120,1/120,motor,player)
  }
  for(const hand of [1,-1]){
    const mount=scene.getObjectByName(hand===1?'Clutch.L':'Clutch.R')
    const jaw=mount.children[0].material.uniforms.deploy
    action.hand=hand
    action.anchor=new Vector3(hand,3,2)
    tick()
    assert(mount.visible&&scene.getObjectByName('Steel cable').visible)
    assert.equal(jaw.value,0)
    action.anchor=null
    tick(24)
    assert(!mount.visible)
    action.anchor=new Vector3(hand*10,15,21)
    tick(24)
    assert.equal(jaw.value,1)
    assert(mount.position.distanceTo(action.anchor)<.00001)
    action.anchor=null
    tick(24)
    assert(!mount.visible)
  }
})
