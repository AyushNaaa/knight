// node test/locomotion.mjs before 3c1e1d9
// node test/locomotion.mjs after
// Fixed camera sheets. Columns are simulation ticks. Rows are rear,
// profile, front and (idle only) left and right hand details.
import {chromium} from 'playwright-core'
import {execFileSync} from 'node:child_process'
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const [label='current',revision]=process.argv.slice(2).filter(a=>!a.startsWith('--'))
const gait=(process.argv.find(a=>a.startsWith('--gait='))||'--gait=jog').slice(7)
assert.match(gait,/^(walk|jog|sprint)$/)
assert.match(label,/^[a-z0-9_-]+$/i)
if(revision)assert.match(revision,/^[a-f0-9]{7,40}$/i)
const out='out/locomotion/'+label+'/'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-webgl','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  // Resolve modules locally, without serving the city or needing a repack.
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname.slice(1)
    if(!path)return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>'})
    if(!/^(src|node_modules\/three)\/[\w./-]+\.js$/.test(path)&&path!=='art/hero.glb')return route.abort()
    const body=revision&&!path.startsWith('node_modules/')?
      execFileSync('git',['show',revision+':'+path],{maxBuffer:20e6,windowsHide:true}):readFileSync(path)
    return route.fulfill({contentType:path.endsWith('js')?'text/javascript':'model/gltf-binary',body})
  })
  await page.goto('http://knight.local/')
  const {sheets,stats}=await page.evaluate(async gait=>{
    const T=await import('three')
    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
    const {makePlayer}=await import('/src/player/index.js')
    const {createMotor}=await import('/src/game/motor.js')
    const hero=makePlayer(await new GLTFLoader().loadAsync('/art/hero.glb'))
    const m=createMotor({shapes:[
      {x:0,y:-1,z:0,w:200,h:2,d:200,tag:'ground'},
      {x:0,y:50,z:-40,w:18,d:20,h:100,tag:'building',grip:true}
    ]})
    const scene=new T.Scene()
    scene.add(hero.root)
    scene.background=new T.Color(0x889099)
    // Replace the city coverage mask with opaque alpha before the canvas
    // blit and convert linear suit lighting to display space.
    hero.actor.material.fragmentShader=hero.actor.material.fragmentShader.replace(/}\s*$/, '\ngl_FragColor.a=1.;\n#include <colorspace_fragment>\n}')
    const renderer=new T.WebGLRenderer({antialias:true})
    const W=240,H=320
    renderer.setSize(W,H)
    const camera=new T.OrthographicCamera(-1,1,1,-1,.01,20)
    const sheets={},stats={}
    const bone=name=>hero.bones.find(b=>b.name===name)
    const hip=bone('hip')
    function capture(key,column,cols){
      const views=[[0,1],[1,0],[0,-1]]
      if(key==='idle')views.push([1,-.4],[-1,-.4])
      if(!sheets[key]){
        const canvas=document.createElement('canvas')
        canvas.width=cols*W
        canvas.height=views.length*H
        sheets[key]=canvas
      }
      const ctx=sheets[key].getContext('2d')
      views.forEach(([x,z],i)=>{
        const target=m.position.clone()
        target.y+=.95
        const size=i>2?.23:1.16
        if(i>2){
          bone(i===3?'hand_l':'hand_r').getWorldPosition(target)
          target.y-=.07
          x=-x
        }
        camera.position.copy(target).add(new T.Vector3(x*4,0,z*4))
        camera.lookAt(target)
        camera.left=-(camera.right=size*W/H)
        camera.bottom=-(camera.top=size)
        camera.updateProjectionMatrix()
        renderer.render(scene,camera)
        ctx.drawImage(renderer.domElement,column*W,i*H)
      })
    }
    m.reset([0,0,gait==='sprint'?60:0],Math.PI)
    let contact
    for(let frame=0;frame<=480;frame++){
      const t=frame/60
      if(frame)m.step(t,1/60,{y:+(frame>75),walk:gait==='walk',run:gait==='sprint'},0,0)
      hero.root.position.copy(m.position)
      hero.root.rotation.y=m.yaw
      hero.uniforms.time.value=t
      hero.update(t,frame?1/60:0,m.runSpeed,!frame,m.action)
      if(!hero.bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)))throw Error('Invalid pose '+frame)
      if(m.action.mode==='wall')contact??=frame
      if(frame===24||frame===70)capture('idle',frame===24?0:1,2)
      for(const [key,start] of gait==='jog'?[['run',150],['climb',contact+24]]:[['run',gait==='walk'?200:150]]){
        const age=frame-start
        if(!(age>=0&&age<60))continue
        if(m.action.mode!==(key==='run'?'ground':'wall'))throw Error('Lost '+key+' on '+frame)
        const p=hip.getWorldPosition(new T.Vector3()).sub(m.position)
        stats[key]??=[]
        stats[key].push(p.toArray())
        if(age%5===0&&age<40)capture(key,age/5,8)
      }
    }
    for(const key in sheets)sheets[key]=sheets[key].toDataURL().split(',')[1]
    return {sheets,stats}
  },gait)
  assert.deepEqual(errors,[])
  assert.deepEqual(Object.keys(sheets),gait==='jog'?['idle','run','climb']:['idle','run'])
  for(const [name,data] of Object.entries(sheets))writeFileSync(out+name+'.png',Buffer.from(data,'base64'))
  for(const [key,points] of Object.entries(stats)){
    assert.equal(points.length,60)
    const span=[0,1,2].map(i=>points.map(p=>p[i])).map(a=>Math.round((Math.max(...a)-Math.min(...a))*1000))
    console.log(key,'hip range in mm [lateral, vertical, fore-aft]',span)
  }
  writeFileSync(out+'hips.json',JSON.stringify(stats))
  console.log(out)
}finally{await browser.close()}
