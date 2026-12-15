// Vehicle and city-limit checks in Chrome against a build or the live site:
// node test/frontier.mjs [url]
// - the Sable answers a summon at road points across all three islands
// - steering into buildings at speed never puts the hull inside one
// - an eject under a low deck is refused; under open sky it launches a glide
// - a glide aimed out over open water is held at the city limit on every coast
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {roads,limits} from '../src/world/atlas.js'
import {asphalt} from '../src/world/street/map.js'

const url=process.argv[2]||'http://127.0.0.1:4277/'
const points=[]
for(let i=0;i<roads.length;i+=5){
  const r=roads[i]
  if(r.bridge)continue
  points.push([r.x1+(r.x2-r.x1)*.37,r.z1+(r.z2-r.z1)*.37])
}
// Split each rectangle edge at adjoining corners. Keep only exterior spans,
// including the short edges at the inlets and the south end of the park.
const coasts=[]
for(const r of limits)for(const [axis,value,sign] of [
  ['x',r.west,1],['x',r.east,-1],['z',r.north,1],['z',r.south,-1]]){
  const [lo,hi]=axis==='x'?['north','south']:['west','east']
  const cuts=Array.from(new Set(limits.flatMap(o=>[o[lo],o[hi]])))
    .filter(k=>k>=r[lo]&&k<=r[hi]).sort((a,b)=>a-b)
  for(let i=1;i<cuts.length;i++){
    const mid=(cuts[i-1]+cuts[i])/2
    const at=d=>axis==='x'?[value+sign*d,mid]:[mid,value+sign*d]
    const [x,z]=at(-1)
    if(limits.some(o=>x>o.west&&x<o.east&&z>o.north&&z<o.south))continue
    coasts.push({axis,value,sign,at:at(40)})
  }
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-webgl'],headless:true})
try {
const p=await browser.newPage({viewport:{width:1280,height:720}})
const errors=[];p.on('pageerror',e=>errors.push(e.message))
await p.goto(url+'?debug',{waitUntil:'domcontentloaded',timeout:90000})
await p.waitForSelector('#dawn.ready',{state:'attached',timeout:240000})
await p.waitForFunction(()=>window.vanta?.game?.t>1,null,{timeout:60000})
await p.evaluate(()=>vanta.game.car.ready)

// Helpers live in the page; the simulation is stepped directly, frozen
// between checks so every result is deterministic.
await p.evaluate(()=>{
  const {game}=vanta
  game.state.paused=true
  const V=game.motor.position.constructor
  const a=new V(),b=new V()
  window.floor=(x,z,top=120)=>{a.set(x,top,z);b.set(x,-40,z);return top-game.motor.cast(a,b,.05,false)}
  window.run=(n,input)=>{game.state.paused=false;for(let i=0;i<n;i++)game.step(typeof input==='function'?input(i):input,{});game.state.paused=true}
  window.place=(x,y,z,yaw=0)=>{game.state.paused=false;game.reset({position:[x,y,z],heading:yaw+Math.PI,view:{yaw,pitch:.1,zoom:6}});game.state.paused=true}
  // The parked car must stay in place while the pilot moves. Resetting the
  // game here would discard that car and B would request a different one.
  window.summon=()=>{
    const {car,motor,lens}=game
    run(40,{})
    run(1,{carDown:true})
    for(let i=0;i<200&&!['parked','drive'].includes(car.mode);i++)run(1,{})
    let approach=0
    if(car.mode==='parked'){
      const target=car.position.clone(),m=motor.position
      approach=m.distanceTo(target)
      const parapet=m.x>953&&m.z< -999
      for(let i=0;i<360&&m.distanceTo(target)>4;i++){
        const dx=target.x-m.x,dz=target.z-m.z,d=Math.hypot(dx,dz)||1
        const c=Math.cos(lens.yaw),s=Math.sin(lens.yaw)
        // Hop the parapet on the east side of Vesper.
        const jump=parapet&&i>=20&&i<38
        run(1,{x:(dx*c-dz*s)/d,y:(-dx*s-dz*c)/d,jump})
      }
      run(100,{})
      if(car.mode!=='parked'||car.position.distanceTo(target)>.01)
        throw Error('Parked Sable moved during approach')
      run(1,{carDown:true})
      if(car.mode!=='boarding')throw Error('Failed to board parked Sable at '+target.toArray()+': '+car.notice)
      for(let i=0;i<200&&car.mode!=='drive';i++)run(1,{})
    }
    return {mode:car.mode,approach}
  }
})

// Summon across the islands.
const summons=await p.evaluate(points=>{
  const {game}=vanta,out=[]
  for(const [x,z] of points){
    const y=floor(x,z)
    if(y>-15){out.push({x,z,skip:'covered at '+y.toFixed(1)});continue}
    place(x,y+.05,z)
    const {mode,approach}=summon()
    out.push({x:Math.round(x),z:Math.round(z),mode,approach:+approach.toFixed(1),notice:game.car.notice,car:game.car.position?.toArray().map(Math.round)})
  }
  return out
},points)
const tried=summons.filter(s=>!s.skip),failed=tried.filter(s=>s.mode!=='drive')
console.log('Summons',tried.length-failed.length,'of',tried.length,'road points answered; skipped (decks above):',summons.length-tried.length)
console.log('  boarded with a walk to the kerb:',JSON.stringify(tried.filter(s=>s.approach>4).map(s=>[s.x,s.z,s.approach])))
for(const f of failed)console.log('  no car at',f)

// Sweep each street trajectory frame by frame. Check the full oriented
// rectangle against permanent structures, including circular posts. Axes
// are the edge normals of the two footprints. Ignore ground and traffic.
const hits=await p.evaluate(starts=>{
  const {game}=vanta,{car,motor}=game,out=[]
  function penetrates(s){
    const {x,z}=car.position,c=Math.cos(car.yaw),v=Math.sin(car.yaw)
    const dx=s.x-x,dz=s.z-z
    const width=1.182,length=2.674
    if(s.r){
      const u=Math.max(0,Math.abs(dx*c-dz*v)-width)
      const w=Math.max(0,Math.abs(dx*v+dz*c)-length)
      return Math.hypot(u,w)<s.r-.001
    }
    return [[c,-v],[v,c],[s.cos,-s.sin],[s.sin,s.cos]].every(([a,b])=>{
      const hull=width*Math.abs(a*c-b*v)+length*Math.abs(a*v+b*c)
      const wall=.5*(s.w*Math.abs(a*s.cos-b*s.sin)+s.d*Math.abs(a*s.sin+b*s.cos))
      return Math.abs(a*dx+b*dz)<hull+wall-.001
    })
  }
  for(const [x,z,steer] of starts){
    place(x,floor(x,z)+.05,z)
    const {mode}=summon()
    if(mode!=='drive'){out.push({x,z,mode});continue}
    let peak=0,impacts=0,overlap=null
    for(let i=0;i<60*9;i++){
      run(1,{y:1,x:i<90?0:steer,run:true})
      const c=car.position
      for(const s of motor.geo.query(c.x-3,c.z-3,c.x+3,c.z+3,[],c.y+.2,c.y+1.35)){
        if(!s.dynamic&&s.player&&motor.geo.top(s,c.x,c.z)>c.y+.2&&
           motor.geo.bottom(s,c.x,c.z)<=c.y+1.35&&penetrates(s))
          overlap??={frame:i,tag:s.tag,id:s.id,position:c.toArray(),top:motor.geo.top(s,c.x,c.z),slope:s.slope}
      }
      peak=Math.max(peak,Math.abs(car.speed))
      if(car.impact>5)impacts++
    }
    out.push({x,z,steer,overlap,peak:+peak.toFixed(1),impacts})
  }
  return out
},[[53,802,1],[53,802,-1],[-578,-842,1],[1693,802,-1],[300,540,1],[1174,-800,1]])
console.log('Collisions',JSON.stringify(hits))

// The High Gardens deck spans the avenue at x=381. Asphalt is implicit
// here, so a downward cast alone cannot reliably find the ground beneath it.
// Measure clearance at the final car pose after parking offsets are applied.
const eject=await p.evaluate(asphalt=>{
  const {game}=vanta,{car,motor}=game
  function attempt(x,z){
    place(x,asphalt+.05,z)
    const {mode}=summon()
    if(mode!=='drive')return {mode}
    const from=car.position.clone(),to=car.position.clone()
    from.y+=1.52
    to.y+=7.92
    const clearance=motor.cast(from,to,.49,false)
    run(1,{glide:true,carDown:true})
    const result={clearance,notice:car.notice,initial:car.mode}
    // The release tick still belongs to the car. Hold X through the next
    // motor steps to exercise actual wing deployment and ascent.
    for(let i=0;i<60;i++)run(1,{glide:true})
    return {...result,mode:car.mode,glide:motor.action.glide,height:motor.position.y-car.position.y}
  }
  return {under:attempt(381,1447),open:attempt(53,802)}
},asphalt)
console.log('Eject',JSON.stringify(eject))

// City limit: glide outward above the rooftops from 40 m inside each coast.
const limit=await p.evaluate(coasts=>{
  const {game}=vanta,out=[]
  for(const c of coasts){
    const yaw=c.axis==='z'?(c.sign>0?0:Math.PI):(c.sign>0?Math.PI/2:-Math.PI/2)
    place(c.at[0],430,c.at[1],yaw)
    let most=-1e9,restricted=false
    for(let i=0;i<60*6;i++){
      run(1,{y:1,glide:true,run:true,jetDown:i%90===0})
      restricted||=game.motor.action.boundary&&game.motor.action.glide
      const q=game.motor.position
      most=Math.max(most,(c.value-(c.axis==='x'?q.x:q.z))*c.sign)
    }
    out.push({at:c.at,restricted,edge:c.axis+(c.sign>0?'-min':'-max'),beyond:most,mode:game.motor.action.mode})
  }
  return out
},coasts)
console.log('City limit, metres past the edge:',JSON.stringify(limit))
// Check results only after all sections run, so a missing fixture does
// not hide evidence from the independent perimeter checks.
assert.equal(errors.length,0,JSON.stringify(errors))
assert.ok(tried.length>=31&&tried.filter(s=>s.approach>4).length>=2)
assert.deepEqual(failed,[])
for(const h of hits){
  assert.ok(h.peak>10&&h.impacts>0,'missing contact: '+JSON.stringify(h))
  assert.equal(h.overlap,null,'hull penetration: '+JSON.stringify(h))
}
assert.ok(eject.under.clearance>0&&eject.under.clearance<6.38)
assert.match(eject.under.notice,/Low clearance/)
assert.equal(eject.under.initial,'drive')
assert.equal(eject.under.mode,'drive')
assert.equal(eject.under.glide,false)
assert.ok(eject.open.clearance>6.38)
assert.equal(eject.open.initial,'launch')
assert.ok(eject.open.glide&&eject.open.height>2)
assert.ok(limit.length>=12)
for(const l of limit)
  assert.ok(l.restricted&&l.beyond<=.01,'city limit was missed or crossed: '+JSON.stringify(l))
console.log('Frontier checks passed')
}finally{await browser.close()}
