import {routes} from './crossings.mjs'
// Compare a served build using Chrome's default GPU and the same viewport each run.
import {chromium} from 'playwright-core'
import {existsSync, mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const [url='http://127.0.0.1:4277/',label='current']=process.argv.slice(2)
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser=await chromium.launch({executablePath:process.env.CHROME||(existsSync(chrome)?chrome:undefined),
  args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-background-timer-throttling'],headless:true})
const file='out/shots/'+label+'/'
mkdirSync(file,{recursive:true})
const devices=process.argv.includes('--devices')
const p=await browser.newPage(devices?{hasTouch:true,isMobile:true,viewport:{width:390,height:844}}:
  {viewport:{width:1280,height:720}})
if(devices)await p.addInitScript(()=>{
  // An already connected standard pad, including the browser polling path.
  const pad={mapping:'standard',connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:16},()=>({pressed:false,value:0}))}
  Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]})
  window.testPad=pad
})
const errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
p.on('console',m=>{if(['warning','error'].includes(m.type())&&!m.text().includes('Program Info Log'))console.log(m.text().slice(0,1400))
  if(m.type()==='error')errors.push(m.location().url+' '+m.text())})
p.on('response',r=>{if(!r.ok())console.warn('HTTP',r.status(),r.url())})
const shot=name=>p.screenshot({path:file+name+'.jpg',type:'jpeg',quality:94,timeout:60000})
try{
 const start=Date.now()
 await p.goto(url+'?debug',{waitUntil:'domcontentloaded',timeout:90000})
 const resources=await p.evaluate(()=>['icon','apple-touch-icon','manifest'].map(rel=>document.querySelector('link[rel="'+rel+'"]').href))
 for(const resource of resources){
   assert.ok(resource.startsWith(new URL('./',url).href),resource)
   assert.ok((await p.request.get(resource)).ok(),resource)
 }
 await p.waitForSelector('#dawn.ready,#dawn.error',{state:'attached',timeout:210000})
 console.log('Startup',Date.now()-start,await p.locator('#dawn-message').textContent())
 assert.equal(await p.locator('#dawn.error').count(),0)
 await p.waitForFunction(()=>window.vanta?.game?.t>1,null,{timeout:60000})
 await shot('summit')
 if(label!=='baseline'){
   const report=await p.evaluate(()=>{
     const {ctx}=vanta, {wilds,neo,horizon}=ctx
     return {lanterns:horizon.lanterns.length,headlands:horizon.headlands,gardens:wilds.gardens,falls:wilds.falls.length,
       trees:wilds.trees,bushes:wilds.bushes,bats:wilds.bats,robots:wilds.robots,loaded:ctx.fauna.loaded,dragons:neo.dragons.length,airships:neo.ships.length,
       skyCars:neo.cars}
   })
   console.log('World',report)
   assert.ok(report.loaded&&report.bats&&report.robots)
   assert.ok(report.lanterns&&report.falls&&report.dragons&&report.trees&&report.bushes)
 }
 console.log(await p.evaluate(async()=>{
   const {ctx,game}=vanta,gl=ctx.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
   let last=performance.now(),samples=[]
   for(let i=0;i<100;i++){
     await new Promise(requestAnimationFrame)
     const now=performance.now()
     samples.push(now-last);last=now
   }
   samples.sort((a,b)=>a-b)
   return {gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',median:samples[50],p95:samples[95],
     res:[gl.drawingBufferWidth,gl.drawingBufferHeight],info:ctx.renderer.info.render,position:game.motor.position.toArray()}
 }))
 console.log('Startup phases (ms)',await p.evaluate(()=>Object.fromEntries(
   performance.getEntriesByType('measure').filter(e=>['stage','city','player','first frames','ready'].includes(e.name))
     .map(e=>[e.name,Math.round(e.duration)]))))
 if(process.argv.includes('--review')){
   await exercise()
   await p.setViewportSize({width:1280,height:720})
   await p.keyboard.press('Tab')
   await p.keyboard.press('r')
   await p.waitForFunction(()=>!vanta.game.state.paused&&vanta.game.state.summit)
   await weather()
   await panorama()
   await fleetViews()
   await p.evaluate(()=>{vanta.game.summit();vanta.game.render(0)})
   await models()
 }
 else if(process.argv.includes('--weather')){
   await weather()
   await panorama()
   await fleetViews()
 }
 else if(process.argv.includes('--models'))await models()
 else if(devices)await inputs()
 else if(process.argv.includes('--tour'))await tour()
 else if(label!=='baseline')await exercise()
 assert.deepEqual(errors,[])
}finally{await browser.close()}
async function exercise(){
 await p.keyboard.press('p')
 const paused=await p.evaluate(()=>vanta.game.t)
 await shot('pause')
 assert.equal(await p.evaluate(()=>vanta.game.t),paused)
 await p.keyboard.press('Tab')
 await shot('map')
 assert.equal(await p.locator('.ink-route,.race-chip,.race').count(),0)
 await p.keyboard.press('ArrowRight')
 assert.ok(await p.locator('.clear').isVisible())
 await p.keyboard.press('Delete')
 assert.ok(await p.locator('.clear').isHidden())
 await p.locator('.chart canvas').click()
 assert.ok(await p.locator('.clear').isVisible())
 await p.locator('.clear').click()
 await p.keyboard.press('Tab')
 await p.keyboard.press('p')
 await p.keyboard.down('w')
 await p.keyboard.down('x')
 await p.waitForFunction(()=>vanta.game.motor.action.glide)
 await shot('glide')
 await frames('glide')
 await p.screenshot({path:file+'cape.jpg',type:'jpeg',quality:97,
   clip:{x:40,y:45,width:1200,height:630},style:'body > :not(#scene){visibility:hidden!important}'})
 await p.keyboard.press('z')
 await p.waitForFunction(()=>vanta.game.motor.fuel<1)
 await p.waitForFunction(()=>vanta.game.motor.fuel===1)
 await p.keyboard.up('w')
 await p.keyboard.up('x')
 await p.waitForFunction(()=>!vanta.game.motor.action.glide)
 const inspect=async(name,pos,yaw=0,pitch=.13)=>{
   await p.evaluate(async({pos,yaw,pitch})=>{
     const {game}=vanta
     await game.car.ready
     game.reset({position:pos,heading:yaw+Math.PI,view:{yaw,pitch,zoom:6}})
   },{pos,yaw,pitch})
   await p.waitForTimeout(430)
   await shot(name)
 }
 const lantern=await p.evaluate(()=>vanta.ctx.horizon.lanterns[0].toArray())
 await inspect('lantern',[lantern[0],lantern[1]+39,lantern[2]+43],0,.4)
 await inspect('shore',[1794,142,1303],Math.PI,.16)
 await inspect('kiln',[1734,325,710],0,.51)
 await inspect('canal',[1040,100,570],0,.62)
 await inspect('road',[53,-19.2,802])
 await p.keyboard.press('b')
 await p.waitForTimeout(3000)
 const data=()=>p.evaluate(()=>{const {car,motor}=vanta.game;return [car.mode,car.notice,car.speed,motor.position.toArray()]})
 console.log('Summon',await data())
 assert.equal((await data())[0],'drive')
 await shot('board')
 await p.keyboard.down('w')
 await p.waitForFunction(()=>vanta.game.car.speed>6)
 console.log('Driving',await data())
 await shot('drive')
 await frames('drive')
 const stopped=await data()
 assert.ok(stopped[3][2]<792)
 assert.ok(Math.abs(stopped[3][1]+19.2)<.2)
 await p.keyboard.up('w')
 await p.keyboard.press('b')
 await p.waitForTimeout(2500)
 console.log('Exit',await data())
 assert.equal((await data())[0],'parked')
 await shot('exit')
 await p.keyboard.press('b')
 await p.waitForFunction(()=>vanta.game.car.mode==='drive')
 await p.keyboard.down('x')
 await p.keyboard.press('b')
 await p.waitForFunction(()=>vanta.game.motor.action.glide&&vanta.game.motor.position.y>-17)
 await shot('eject')
 await p.keyboard.up('x')
 const grapples=await p.evaluate(()=>{
   const {game}=vanta
   const trials=[]
   for(let i=0;i<16;i++){
     const yaw=i*Math.PI/8
     game.reset({position:[53,-19.2,802],heading:yaw+Math.PI,view:{yaw,pitch:-.62,zoom:6}})
     game.step({grip:true},{})
     const y=game.motor.action.anchor?.y
     if(y==null)continue
     for(let j=0;j<72;j++)game.step({grip:true},{})
     trials.push([y,game.motor.position.y])
   }
   return trials
 })
 console.log('Cable trials',grapples)
 assert.ok(grapples.some(([target,y])=>target>0&&y>-10))
 const gaps=await p.evaluate(()=>{
   const {motor,car}=vanta.game, from=motor.position.clone(),to=from.clone()
   const results=[]
   for(const [x,z,dx,dz] of [[955,109,164,0],[955,479,164,0],[955,997,164,0],[-767,-691,0,571],[1283,-691,0,571]]){
     let gaps=0
     for(let i=0;i<=100;i++){
       const y=-19.2+(dx?5:x<0?23:24)*Math.sin(Math.PI*Math.max(0,Math.min(1,(i/100*(dx+dz)-11)/(dx+dz-22))))**2
       from.set(x+dx*i/100,y+.5,z+dz*i/100)
       to.copy(from).y-=1
       if(motor.cast(from,to,.02,false)>.99)gaps++
     }
     results.push(gaps)
   }
   return results
 })
 console.log('Bridge surface gaps',gaps)
 assert.deepEqual(gaps,[0,0,0,0,0])
 await p.keyboard.press('r')
 await p.keyboard.press('p')
 await p.setViewportSize({width:390,height:844})
 await shot('mobile-pause')
 await p.keyboard.press('Tab')
 await shot('mobile-map')
 await routes(p,file+'roads.json')
}

async function frames(mode){
 const samples=await p.evaluate(async()=>{
   const {game,ctx}=vanta,renderer=ctx.renderer,gl=renderer.getContext()
   const intervals=[],moving=[]
   let previous=await new Promise(requestAnimationFrame),last=game.car.speed
   for(let i=0;i<100;i++){
     const now=await new Promise(requestAnimationFrame)
     const speed=game.car.speed
     intervals.push(now-previous)
     if(game.car.mode==='drive'&&last>3&&speed>3) moving.push(now-previous)
     previous=now
     last=speed
   }
   function stats(a){
     a.sort((x,y)=>x-y)
     return {frames:a.length,median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)]}
   }
   return {all:stats(intervals),moving:stats(moving),width:gl.drawingBufferWidth,
     draws:renderer.info.render.calls,triangles:renderer.info.render.triangles}
 })
 console.log(mode,'frame times (ms)',JSON.stringify(samples))
}

async function tour(){
 const reset=async(position,yaw=0,pitch=.13)=>{
   await p.evaluate(({position,yaw,pitch})=>{
     vanta.game.reset({position,heading:yaw+Math.PI,view:{yaw,pitch,zoom:6}})
   },{position,yaw,pitch})
   await p.waitForTimeout(420)
 }
 const stats=()=>p.evaluate(()=>{
   const {renderer,quality}=vanta.ctx
   return [performance.memory?.usedJSHeapSize,renderer.info.memory,quality.level,quality.scale]
 })
 console.log('Before',await stats())
 await p.keyboard.press('b')
 await p.waitForFunction(()=>vanta.game.car.mode==='parked')
 assert.ok(await p.evaluate(()=>vanta.game.car.position.y<10&&vanta.game.motor.position.y>400))
 for(const [district,position] of [['Vesper',[-578,-19.2,-842]],['Kiln',[1693,-19.2,802]],['Meridian',[53,-19.2,802]]]){
   await reset(position)
   await p.keyboard.press('b')
   await p.waitForTimeout(2600)
   const status=await p.evaluate(()=>[vanta.game.car.mode,vanta.game.car.notice,vanta.game.motor.position.toArray()])
   console.log(district,status)
   await shot(district)
   assert.equal(status[0],'drive')
   await p.keyboard.down('w')
   await frames(district)
   await p.keyboard.up('w')
   await p.keyboard.down('Space')
   await p.waitForFunction(()=>Math.abs(vanta.game.car.speed)<.5)
   await p.keyboard.up('Space')
   await p.keyboard.down('s')
   await p.waitForFunction(()=>vanta.game.car.speed< -1)
   await p.keyboard.up('s')
   await p.keyboard.press('b')
   await p.waitForFunction(()=>vanta.game.car.mode==='parked')
 }
 for(const kind of ['dragons','ships']){
   const pos=await p.evaluate(k=>vanta.ctx.neo[k][0].mesh.position.toArray(),kind)
   await reset([pos[0],pos[1]+20,pos[2]+105],0,.15)
   await shot(kind)
 }
 const falls=await p.evaluate(()=>vanta.ctx.wilds.falls)
 for(const [i,{x,z,top,dx,dz}] of falls.entries()){
   await reset([x+dx*26,top+5,z+dz*26],Math.atan2(dx,dz),.49)
   await shot('fall'+i)
 }
 for(const [i,position] of [[1049,-17,600],[-217,-17,-388],[1140,-17,1350]].entries()){
   await reset(position)
   await p.waitForTimeout(1000)
   const mode=await p.evaluate(()=>vanta.game.motor.action.mode)
   console.log('Water',position,mode)
   await shot('water'+i)
   assert.equal(mode,'swim')
 }
 await p.keyboard.press('r')
 await p.keyboard.press('p')
 for(const action of ['toggleEffects','toggleMusic']){
   const button=p.locator('dialog [data-do="'+action+'"]')
   const before=await button.textContent()
   await button.click()
   assert.notEqual(await button.textContent(),before)
   await button.click()
   assert.equal(await button.textContent(),before)
 }
 await p.setViewportSize({width:1920,height:1080})
 for(const mode of ['high','low','auto']){
   await p.locator('dialog [data-do="quality"]').click()
   assert.equal(await p.evaluate(()=>vanta.ctx.quality.mode),mode)
   await p.keyboard.press('p')
   await frames(mode)
   await shot(mode)
   await p.keyboard.press('p')
 }
 await p.keyboard.press('p')
 await p.setViewportSize({width:1280,height:720})
 for(let i=0;i<12;i++){
   await p.keyboard.press('r')
   await p.keyboard.down('w')
   await p.keyboard.down('x')
   await p.waitForFunction(()=>vanta.game.motor.action.glide)
   await p.keyboard.press('z')
   await p.waitForTimeout(1050)
   await p.keyboard.up('x')
   await p.keyboard.up('w')
   if(i%3===2)console.log('After resets',i+1,await stats())
 }
}

async function inputs(){
 for(const [width,height] of [[390,844],[844,390]]){
   await p.setViewportSize({width,height})
   await p.waitForTimeout(400)
   await shot('touch'+width)
   const boxes=[]
   for(const name of ['jump','dive','grip','jet','glide','car']){
     const button=p.locator('[data-hold="'+name+'"]')
     const b=await button.boundingBox()
     assert.ok(b&&b.x>=0&&b.y>=0&&b.x+b.width<=width+1&&b.y+b.height<=height+1,name+' out of view')
     for(const a of boxes)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>Math.min(a.width,b.width)*.75,name+' obscured')
     boxes.push(b)
   }
   await p.locator('.pause').tap()
   await shot('touch-options'+width)
   await p.locator('dialog article:not(.chart) [data-do="map"]').tap()
   await p.locator('.chart canvas').tap()
   assert.ok(await p.locator('.clear').isVisible())
   await p.locator('.clear').tap()
   await p.locator('.chart [data-do="map"]').tap()
   await p.locator('[data-do="resume"]').tap()
 }
 await p.locator('[data-hold="jet"]').tap()
 await p.waitForFunction(()=>vanta.game.motor.fuel<1)
 const press=i=>p.evaluate(async i=>{
   const b=testPad.buttons[i]
   b.pressed=true
   await new Promise(requestAnimationFrame)
   await new Promise(requestAnimationFrame)
   b.pressed=false
   await new Promise(requestAnimationFrame)
 },i)
 await press(8)
 await p.waitForFunction(()=>vanta.game.state.summit)
 await press(9)
 await p.waitForFunction(()=>vanta.game.state.paused)
 await p.keyboard.press('Tab')
 await press(15)
 assert.ok(await p.locator('.clear').isVisible())
 await press(2)
 assert.ok(await p.locator('.clear').isHidden())
 await press(1)
 await p.waitForFunction(()=>!vanta.game.state.map)
 if(await p.evaluate(()=>vanta.game.state.paused))await press(9)
 await p.evaluate(()=>{testPad.axes[1]=-1;testPad.buttons[2].pressed=true})
 await p.waitForFunction(()=>vanta.game.motor.action.glide)
 await shot('controller')
 await press(3)
 await p.waitForFunction(()=>vanta.game.motor.fuel<1)
 console.log('Touch controls, rotation, menu and simulated standard controller passed')
}

// Force close views through the production ink, bloom and light passes.
// Freeze simulation between views to compare the same pose from all sides.
async function models(){
 await p.evaluate(async()=>{
   const {game}=vanta
   await game.car.ready
   game.state.paused=true
   const hero=game.actor.actor
   if(hero.skeleton.bones.length!==68)throw Error('Unexpected pilot rig')
   const sable=vanta.ctx.scene.getObjectByName('Sable')
   if(!sable||sable.visible)throw Error('Vehicle was not stowed')
 })
 async function view(name,angle,range,height,pitch,vehicle=false){
   await p.evaluate(({angle,range,height,pitch,vehicle})=>{
     const {ctx,game}=vanta
     const {camera}=ctx
     const target=vehicle?game.car.position:game.actor.root.position
     const yaw=angle+(vehicle?game.car.yaw:game.motor.yaw)
     camera.position.set(Math.sin(yaw)*range,pitch,Math.cos(yaw)*range).add(target)
     camera.position.y+=height
     camera.lookAt(target.x,target.y+height,target.z)
     camera.fov=38
     camera.updateProjectionMatrix()
     ctx.cut?.()
     for(let i=0;i<3;i++)game.render(0)
   },{angle,range,height,pitch,vehicle})
   await p.screenshot({path:file+name+'.jpg',type:'jpeg',quality:97,style:'body > :not(#scene){visibility:hidden!important}'})
 }
 await view('pilot',0,3.28,1,.09)
 await view('face',.24,1.15,1.52,.01)
 await view('profile',Math.PI/2,3.28,1,.06)
 await view('back',Math.PI,3.28,1,.06)
 const street=await p.evaluate(()=>{
   const {game}=vanta
   game.state.paused=false
   game.reset({position:[53,-19.2,802],heading:Math.PI,view:{yaw:0,pitch:.13,zoom:6}})
   for(let i=0;i<20;i++)game.step({},{})
   game.state.paused=true
   return game.motor.action.mode
 })
 assert.equal(street,'ground')
 await view('street-pilot',-.43,3.28,1,.04)
 const board=await p.evaluate(()=>{
   const {game}=vanta
   game.state.paused=false
   for(let i=0;i<240&&game.car.mode!=='drive';i++)game.step({carDown:i===0},{})
   game.state.paused=true
   return [game.car.mode,game.actor.root.visible,vanta.ctx.scene.getObjectByName('Sable').visible]
 })
 assert.deepEqual(board,['drive',false,true])
 await view('prow',.64,6.1,.7,1.03,true)
 await view('stern',Math.PI-.69,6.1,.74,1.18,true)
 await view('side',Math.PI/2,5.6,.66,.38,true)
 const open=await p.evaluate(()=>{
   const {game}=vanta
   game.state.paused=false
   for(let i=0;i<11;i++)game.step({carDown:i===0,glide:true},{})
   game.state.paused=true
   return game.car.opening
 })
 assert.ok(open>.5)
 await view('canopy',-1.09,5.9,.9,2.05,true)
 console.log('Model views and deployment passed',board,open)
}

// Isolate the actual channel mesh from falling streaks and wet banks.
// Draw at a frozen time so differences can only come from the rain uniform.
async function weather(){
 const toggle=p.locator('[data-do="toggleRain"]')
 await p.keyboard.press('p')
 await toggle.click()
 assert.equal(await p.evaluate(()=>localStorage.getItem('vanta-rain')),'off')
 await p.keyboard.press('p')
 await p.waitForFunction(()=>vanta.ctx.u.rain.value===0)
 await p.keyboard.press('p')
 await toggle.click()
 await p.keyboard.press('p')
 await p.waitForFunction(()=>vanta.ctx.u.rain.value===1)
 for(const [name,x,z] of [['river',-217,-388],['channel',1049,600],['harbor',1140,1350]]){
   const result=await p.evaluate(({x,z})=>{
     const {game,ctx}=vanta,{renderer,camera,u}=ctx
     const water=ctx.scene.getObjectByName('East River')
     const gl=renderer.getContext(),previous=renderer.getRenderTarget()
     game.state.paused=true
     game.reset({position:[x,-18,z],heading:Math.PI,view:{yaw:0,pitch:.3,zoom:6}})
     camera.position.set(x,-19,z)
     camera.lookAt(x,-22.2,z-4)
     game.render(0)
     // Rings are sparse at a frozen time. Sample across the whole water
     // surface so a patch between two drops cannot look like dry weather.
     const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
     const pixels=new Uint8Array(width*height*4)
     function sample(rain){
       u.rain.value=rain
       renderer.setRenderTarget(null)
       renderer.clear()
       renderer.render(water,camera)
       gl.readPixels(0,0,width,height,
         gl.RGBA,gl.UNSIGNED_BYTE,pixels)
       return pixels.slice()
     }
     try{
       const dry=sample(0),wet=sample(1),again=sample(0)
       let changed=0,unstable=0,highlights=0
       for(let i=0;i<dry.length;i+=4){
         if(dry[i]!==again[i])unstable++
         if(dry[i]!==wet[i])changed++
         if(wet[i]>dry[i]+4)highlights++
       }
       return {changed,highlights,unstable}
     }finally{
       u.rain.value=1
       renderer.setRenderTarget(previous)
       game.render(0)
     }
   },{x,z})
   console.log(name,result)
   await shot(name+'-wet')
   assert.equal(result.unstable,0,'repeat dry render changed')
   assert.ok(result.changed>500&&result.highlights>0,name+' has no visible rain ripples')
 }
}

async function panorama(){
 for(const [district,x,y,z] of [['summit',94,460,294],['vesper',910,295,-952],['kiln',2150,325,821],['gardens',54,360,1600]]){
   for(const [direction,yaw] of [['N',0],['E',-Math.PI/2],['S',Math.PI],['W',Math.PI/2]]){
     await p.evaluate(({x,y,z,yaw})=>{
       const {ctx,game}=vanta
       game.state.paused=true
       game.reset({position:[x,y,z],heading:yaw+Math.PI,view:{yaw,pitch:.25,zoom:6}})
       ctx.cut?.()
       for(let i=0;i<3;i++)game.render(0)
     },{x,y,z,yaw})
     await shot(district+direction)
   }
 }
}

async function fleetViews(){
 for(const name of ['airship','dragon','drone']){
   await p.evaluate(name=>{
     const {ctx,game}=vanta,{camera,scene}=ctx
     game.summit()
     game.render(0)
     const offset=camera.position.clone(),target=offset.clone()
     if(name==='drone'){
       const patrol=[scene.getObjectByName('Patrol'),scene.getObjectByName('Patrol distant')].find(o=>o.count)
       if(!patrol)throw Error('No drones near summit')
       const pose=camera.matrixWorld.clone()
       patrol.getMatrixAt(0,pose)
       target.setFromMatrixPosition(pose)
       offset.set(3,2,4).transformDirection(pose).multiplyScalar(7)
     }else{
       const ship=name==='airship'
       const mesh=(ship?ctx.neo.ships:ctx.neo.dragons)[0].mesh
       target.copy(mesh.position)
       if(ship)offset.set(43,2,0)
       else offset.set(38,14,57)
       offset.applyQuaternion(mesh.quaternion)
     }
     camera.position.copy(target).add(offset)
     camera.lookAt(target)
     camera.fov=42
     camera.updateProjectionMatrix()
     ctx.cut?.()
     for(let i=0;i<3;i++)game.render(0)
   },name)
   await shot(name)
 }
}
