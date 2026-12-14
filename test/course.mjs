// Fly the race with two simple pilots on the deterministic capture build
// and check the course is still a race: both finish, a newcomer's line takes
// about a minute or more and a practised one is clearly faster.
//
//   novice  holds swing and forward the whole way and steers, lazily, for
//           the next checkpoint. It never lets go and turns wide.
//   expert  steers tighter, looks through a ring to the next, zips on along
//           straights, and flies each ring at its height: it lets go to
//           drop onto one below and holds the swing to climb to one above.
//           On the finish roof both let go over it and walk to the middle.
//
// Run after npm run capture. Prints the time and the split at every ring.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { rings, facing, legs, version, windows } from '../src/game/routes/course.js'

const {values:{pilot,json,help,frames,trace,size='960x540',build='out/capture',query='',every:spacing='1',until,at,miss}}=parseArgs({options:{pilot:{type:'string'},miss:{type:'string'},
  query:{type:'string'},every:{type:'string'},until:{type:'string'},at:{type:'string'},
  json:{type:'string'},frames:{type:'string'},trace:{type:'string'},size:{type:'string'},build:{type:'string'},
  help:{type:'boolean'}}})
const [width,height,scale=1]=size.split(/[x@]/).map(Number)
if(help){
  console.log(`Usage: node test/course.mjs [--pilot novice,expert] [--json out.json] [--frames dir]
Flies the race with scripted pilots and checks both finish within the expected times.
--frames saves a picture every second of the run to the directory, --size WxH or WxH@2 for a phone's pixels (960x540).
--build DIR flies another capture build (out/capture). --query adds to the page's query string.
--every S takes the pictures S seconds apart (1), or --at S,S,... at those moments;
--until S stops the run S seconds in.
--trace N prints position, speed and mode every step from ring N on, and starts --frames there.
--miss N has the pilot pass ring N wide the first time and come back for it, to
  measure what a miss costs.
Set CHROME to override Chromium.`)
  process.exit(0)
}
const root=resolve(fileURLToPath(new URL('..',import.meta.url)),build)
assert(existsSync(join(root,'index.html')),'Run npm run capture first')
const cache=join(homedir(),'.cache/ms-playwright')
const executablePath=process.env.CHROME||(existsSync(cache)&&readdirSync(cache)
  .filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
  .map(n=>join(cache,n,'chrome-headless-shell-linux64/chrome-headless-shell')).find(existsSync))||undefined
const browser=await chromium.launch({executablePath,
  args:['--use-angle=swiftshader','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--enable-webgl']})
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css',
  '.woff':'font/woff','.woff2':'font/woff2','.mp3':'audio/mpeg'}
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const every=6

async function fly(name){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:scale})
  page.setDefaultTimeout(300000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    const path=resolve(root,url.pathname==='/'?'index.html':'.'+url.pathname)
    if(!path.startsWith(root+'/')||!existsSync(path))return route.abort()
    return route.fulfill({path,contentType:types[extname(path)]||'application/octet-stream'})
  })
  await page.goto('http://localhost/?proof'+(query?'&'+query:''))
  await page.waitForFunction(()=>window.study)
  const draw=frame=>page.evaluate(f=>study.draw(f),frame)
  // The summit, as the game starts it.
  let rec=await draw({reset:true,position:[94,460,294],heading:.3267,view:{yaw:-2.8149,pitch:.62,zoom:6.1},
    steps:1,width:320,height:180})
  const expert=name==='expert'
  const marks=[]
  const moments=at?at.split(',').map(Number):null
  let started=null,last=0,shot=moments?moments[0]:0,move=null
  // How often each move was used, to see the fast line uses the toolbox.
  const moves={}
  let flown=0,low=0,above=0,zipped=-9,aim=0,seen=0,wide=miss===undefined?Infinity:+miss
  const crossed=[]
  if(frames)mkdirSync(frames,{recursive:true})
  while(rec.t<200){
    // The pilot steers for the checkpoint whose plane it has not yet crossed,
    // so its line is the same whatever kind each checkpoint is. A miss shows
    // as the race's mark falling behind: then it turns back for it.
    const real=rec.race==='run'?rec.mark:0
    if(real<aim)aim=real
    while(aim<rings.length-1){
      const [cx,,cz]=rings[aim],[ax,az]=facing(aim)
      if((rec.position[0]-cx)*ax+(rec.position[2]-cz)*az>0&&Math.hypot(rec.position[0]-cx,rec.position[2]-cz)<rings[aim][3]+40)aim++
      else break
    }
    const mark=aim
    const [px,py,pz]=rec.position,vy=rec.v[1]
    const i=Math.min(rings.length-1,mark),ring=rings[i],[nx,nz]=facing(i)
    // Aim a little past the ring along its facing, so the line carries through.
    const d=Math.hypot(ring[0]-px,ring[2]-pz),lead=Math.min(18,d*.25)
    const speed=Math.hypot(rec.v[0],rec.v[2]),next=rings[i+1]
    // The expert looks through a ring to the one after once it is close.
    // It cuts the corner only while that line still goes through this ring.
    const gap=next&&(()=>{
      const ax=next[0]-px,az=next[2]-pz,l=Math.hypot(ax,az)||1
      const t=Math.max(0,Math.min(1,((ring[0]-px)*ax+(ring[2]-pz)*az)/(l*l)))
      return Math.hypot(px+ax*t-ring[0],pz+az*t-ring[2])
    })()
    const early=expert&&next&&mark>0&&d<Math.max(25,speed*.9)&&gap<ring[3]*.7
    // To measure what a miss costs, the pilot can be told to pass one ring
    // wide of its rim the first time, then come back for it.
    if(aim>wide)wide=Infinity
    const off=i===wide?ring[3]+8:0
    const want=early&&!off?Math.atan2(next[0]-px,next[2]-pz):Math.atan2(ring[0]+nx*lead+nz*off-px,ring[2]+nz*lead-nx*off-pz)
    const error=wrap(want-rec.yaw-Math.PI)
    const turn=expert?.07:.04
    const ticks=[]
    for(let k=0;k<every;k++){
      const tick={y:1,grip:true,dx:Math.max(-turn,Math.min(turn,error/every*(expert?1:.65)))}
      if(expert&&rec.mode!=='wall'&&rec.race==='run'){
        // Past the first ring, on a straight and at about the next ring's
        // height, zip on for pace while there is pace to gain.
        if(aim>0&&Math.abs(ring[1]-py)<ring[3]*2&&k===0&&rec.mode==='air'&&Math.abs(error)<.4&&speed<66&&rec.t-zipped>.8){tick.jump=true;zipped=rec.t}
      }
      // The expert flies each ring at its height: it lets go to drop onto
      // one below when a fall from here would arrive about there, and holds
      // the swing, which climbs, for one above. The novice only holds on.
      if(expert&&ring[4]==='ring'&&rec.mode!=='wall'){
        const dy=ring[1]-py,fall=Math.sqrt(2*Math.max(0,-dy)/9.8)
        if(dy<-ring[3]*.5&&d<speed*fall*1.1+10){tick.grip=false;tick.dive=false;tick.jump=false}
        else if(dy>ring[3]*.5)tick.jump=false
      }
      // The finish is a roof: let go when a fall from here lands about on
      // it, then walk to the middle. Off the edge, climb back up the wall.
      if(ring[4]==='finish'){
        const dy=ring[1]-py,fall=Math.sqrt(2*Math.max(0,-dy)/9.8)
        if(rec.mode==='ground'||rec.mode==='land'){tick.grip=false;tick.y=1}
        else if(rec.mode!=='wall'&&dy<-2&&d<speed*fall+4){tick.grip=false;tick.y=d>ring[3]?1:0;tick.jump=false}
      }
      ticks.push(tick)
    }
    const picture=frames&&started!==null&&rec.t-started>=shot&&(!trace||rec.mark>=+trace)
    rec=await draw({ticks,blind:!picture,hide:false,...(picture?{width:width*scale,height:height*scale}:{})})
    if(picture){
      await page.screenshot({path:join(frames,name+'-'+String(Math.round(shot*100)).padStart(5,'0')+'.png')})
      shot=at?(moments.find(m=>m>rec.t-started)??Infinity):(Math.floor((rec.t-started)/+spacing)+1)*+spacing
    }
    if(trace&&rec.race!=='idle'&&rec.mark>=+trace)console.log('  ',rec.t.toFixed(1),rec.mark,rec.position.map(Math.round).join(','),
      Math.round(Math.hypot(...rec.v)),rec.mode,rec.move||'')
    if(rec.move!==move&&rec.race==='run'&&rec.move)moves[rec.move]=(moves[rec.move]||0)+1
    move=rec.move
    // How high the line runs above the street, once the run is under way.
    if(rec.race==='run'&&rec.mark>1){flown++;if(py-ring[1]<70)low++;above+=py-ring[1]}
    if(rec.race==='run'&&started===null)started=rec.t
    if(aim!==seen){if(aim>seen&&started!==null)crossed.push([seen,...rec.position.map(Math.round),+(rec.t-started).toFixed(2)]);seen=aim}
    if((rec.race==='run'||rec.race==='done')&&rec.mark!==last){marks.push(+(rec.t-started).toFixed(2));last=rec.mark}
    if(rec.race==='done'||rec.race==='left'||until&&started!==null&&rec.t-started>+until)break
  }
  await page.close()
  assert.deepEqual(errors,[])
  return {name,crossed,state:rec.race,reached:rec.mark,time:marks.at(-1),splits:marks,moves,low:Math.round(100*low/(flown||1)),height:Math.round(above/(flown||1)),position:rec.position.map(Math.round)}
}

const results=[]
try{
  for(const name of (pilot||'novice,expert').split(',')){
    const r=await fly(name)
    results.push(r)
    const at=legs.map(l=>l.name+' '+(r.splits[l.end-1]??'-')).join(', ')
    console.log(name+': '+r.state+' at ring '+r.reached+'/'+rings.length+', '+(r.state==='done'?r.time+' s':'stopped at '+r.position)+
      ' ('+at+')')
    console.log('  splits '+r.splits.join(' '))
    console.log('  after the drop: '+r.low+'% of the time under 70 m, '+r.height+' m above the ground on average')
    if(trace)console.log('  crossed '+JSON.stringify(r.crossed))
    console.log('  moves '+(Object.entries(r.moves).map(([k,n])=>k+' '+n).join(', ')||'none'))
  }
}finally{
  await browser.close()
}
if(json)writeFileSync(json,JSON.stringify({version,results},null,1))
for(const r of results){
  assert.equal(r.state,'done',r.name+' did not finish: it stopped at ring '+r.reached)
  const [low,high]=windows[r.name]
  assert(r.time>=low&&r.time<=high,r.name+' took '+r.time+' s, outside '+low+'-'+high+' s')
}
const [novice,expert]=['novice','expert'].map(n=>results.find(r=>r.name===n))
if(novice&&expert)assert(expert.time<novice.time*.85,'The practised line should be clearly faster')
console.log('Course checks passed')
