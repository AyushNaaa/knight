// The race from the start light to the leaderboard, in a real browser.
// Runs the capture build with its real loop and menus (?proof&live), steps
// the player from checkpoint to checkpoint without waiting on a slow software renderer,
// and answers /race/* with the Worker's own handler on a database in memory.
// Run after npm run capture. A capture build made with SIGNUP=on also checks
// the Get Updates form, answering its requests here; nothing reaches the
// address it posts to.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { race as handler } from '../worker/race.js'
import { rings, facing, version, legs, start, fastest } from '../src/game/routes/course.js'
import { database } from './d1.mjs'

const {values:{only,help}}=parseArgs({options:{only:{type:'string'},help:{type:'boolean'}}})
if(help){
  console.log(`Usage: node test/race.mjs [--only desktop,outage,local,touch,gamepad,quiet]
Checks the start, a missed checkpoint, leaving the course, the results card, the run sent at the finish, names,
the leaderboard, a board out of reach and back, play without a database, touch
layouts and a gamepad.
Screenshots go to out/shots/race/. Set CHROME to override Chromium.`)
  process.exit(0)
}
const root=fileURLToPath(new URL('../out/capture',import.meta.url))
assert(existsSync(join(root,'index.html')),'Run npm run capture first')
const shots=fileURLToPath(new URL('../out/shots/race',import.meta.url))
mkdirSync(shots,{recursive:true})
const cache=join(homedir(),'.cache/ms-playwright')
const executablePath=process.env.CHROME||(existsSync(cache)&&readdirSync(cache)
  .filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
  .map(n=>join(cache,n,'chrome-headless-shell-linux64/chrome-headless-shell')).find(existsSync))||undefined
const browser=await chromium.launch({executablePath,
  args:['--use-angle=swiftshader','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--enable-webgl']})
const began=performance.now()
const log=(...items)=>console.log(((performance.now()-began)/1000).toFixed(1)+'s',...items)
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css',
  '.woff':'font/woff','.woff2':'font/woff2','.mp3':'audio/mpeg'}

// One visit to the game. `env` holds the Worker's bindings: none means no database.
// `env.down` set to true makes /race/* unreachable, as during a server restart.
// `subscribe`, when given, answers the Get Updates form's requests as
// {status, body}; without it no request may leave for its address.
async function visit({env={},touch=false,size=[960,540],init,storage={},subscribe}={}){
  const context=await browser.newContext({viewport:{width:size[0],height:size[1]},deviceScaleFactor:1,
    hasTouch:touch,isMobile:touch,serviceWorkers:'block',acceptDownloads:true})
  await context.grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{})
  const page=await context.newPage()
  page.setDefaultTimeout(240000)
  const errors=[],calls=[],away=[]
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text())})
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin!=='http://localhost'){
      away.push({method:request.method(),url:url.href,body:request.postData()})
      // The form's cross-origin POST, answered here when the visit asks for it.
      const cors={'Access-Control-Allow-Origin':'http://localhost','Access-Control-Allow-Headers':'Content-Type',
        'Access-Control-Allow-Methods':'POST'}
      if(subscribe&&request.method()==='OPTIONS')return route.fulfill({status:204,headers:cors})
      if(subscribe&&request.method()==='POST'){
        const {status,body}=subscribe(JSON.parse(request.postData()))
        return route.fulfill({status,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify(body)})
      }
      return route.abort()
    }
    if(url.pathname.startsWith('/race/')||url.pathname==='/play'){
      const body=request.postData()
      const headers={...request.headers()}
      if(body!=null)headers['content-length']=String(Buffer.byteLength(body))
      assert.notEqual(url.pathname,'/play','Play counts are not sent from a test')
      const down=typeof env.down==='function'?env.down(url.pathname):env.down
      if(down){
        calls.push({method:request.method(),path:url.pathname,status:0,body:body&&JSON.parse(body)})
        return route.abort('connectionrefused')
      }
      const response=await handler(new Request(url,{method:request.method(),headers,body:body??undefined}),env,Date.now())
      calls.push({method:request.method(),path:url.pathname,status:response.status,body:body&&JSON.parse(body)})
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),
        body:Buffer.from(await response.arrayBuffer())})
    }
    const path=resolve(root,url.pathname==='/'?'index.html':'.'+url.pathname)
    if(!path.startsWith(root+'/')||!existsSync(path))return route.abort()
    return route.fulfill({path,contentType:types[extname(path)]||'application/octet-stream'})
  })
  await page.addInitScript(entries=>{
    for(const [key,value] of entries)if(localStorage.getItem(key)===null)localStorage.setItem(key,value)
  },Object.entries(storage))
  if(init)await page.addInitScript(init)
  await page.goto('http://localhost/?proof&live')
  await page.waitForFunction(()=>window.study)
  await page.locator('.ink-controls').waitFor()
  const frames=n=>page.evaluate(n=>new Promise(done=>{
    let i=0
    const next=()=>++i>=n?done():requestAnimationFrame(next)
    requestAnimationFrame(next)
  }),n)
  const peek=()=>page.evaluate(()=>{
    const r=study.draw({steps:0,blind:true})
    return {race:r.race,mark:r.mark,t:r.t,position:r.position}
  })
  const warp=(position,velocity=[0,0,0])=>page.evaluate(f=>study.draw(f),{steps:1,blind:true,warp:position,velocity})
  const rest=seconds=>page.evaluate(n=>{study.draw({steps:n,blind:true})},Math.round(seconds*60))
  // Each ring is flown through its middle along its facing; a column is
  // entered from outside, well above the street.
  // The finish is a landing on its roof.
  // A sphere is entered at its centre, the body's middle a metre above the feet.
  const gates=rings.map(([x,y,z,r,kind],i)=>({x,y:kind==='ring'||kind==='sphere'?y-1:kind==='finish'?y+.5:y+60,z,o:r+10,n:facing(i),land:kind==='finish'}))
  // Fly rings `from` to `to`: each leg takes the fastest the server allows
  // for it plus `pace` seconds of game time.
  const leg=(i,pace)=>Math.round((fastest[i]/100+pace)*60)
  function fly(from,to,pace){
    return page.evaluate(({gates,from,to,ticks})=>{
      for(let i=from;i<=to;i++){
        const {x,y,z,o,n:[nx,nz],land}=gates[i],velocity=[nx*3,0,nz*3]
        // Wait out the leg just past the last gate: a free fall from a low
        // sphere would land Rook in the river, where a warp keeps him swimming.
        if(i>from){
          const {x,y,z,n:[nx,nz]}=gates[i-1]
          for(let k=0;k<ticks[i]-2;k++)study.draw({steps:1,blind:true,warp:[x+nx*2,y,z+nz*2],velocity:[0,0,0]})
        }
        if(land){study.draw({steps:40,blind:true,warp:[x,y,z],velocity:[0,0,0]});continue}
        study.draw({steps:1,blind:true,warp:[x-nx*o,y,z-nz*o],velocity})
        study.draw({steps:1,blind:true,warp:[x+nx*2,y,z+nz*2],velocity})
      }
    },{gates,from,to,ticks:rings.map((_,i)=>leg(i,pace))})
  }
  const through=i=>fly(i,i,1)
  // Step off the summit roof towards the first column: the clock starts.
  const leave=()=>warp([start.x+8,start.y-5,start.z+24],[1,0,3])
  // A whole run (no faster than the server's plausible pace), then the pause that lets the finish play before the card.
  async function run(pace=1.9){
    if((await peek()).race!=='run'){
      // The real loop arms the run on its first step on the roof.
      await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
      await leave()
      // Let the real loop see the start, as it would between two frames.
      await frames(2)
      await rest(leg(0,pace)/60)
    }
    await fly((await peek()).mark,rings.length-1,pace)
    assert.equal((await peek()).race,'done')
    await rest(1.5)
    await page.locator('article.race .results').waitFor()
    await page.waitForFunction(()=>document.querySelector('dialog').open)
  }
  const shot=async name=>{
    await frames(2)
    await page.screenshot({path:join(shots,name+'.png')})
  }
  const hud=q=>page.locator('.ink-route '+q)
  // The HUD is drawn by the game's own loop, a frame or more after a step.
  const shows=(q,pattern)=>page.waitForFunction(([q,source])=>
    new RegExp(source).test(document.querySelector('.ink-route '+q)?.textContent||''),[q,pattern.source])
  const card=q=>page.locator('article.race '+q)
  async function inView(locator,what){
    const box=await locator.boundingBox(),{width,height}=page.viewportSize()
    assert(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+.5&&box.y+box.height<=height+.5,
      what+' is outside the screen: '+JSON.stringify(box))
    return box
  }
  async function done(){
    assert.deepEqual(errors,[])
    if(!subscribe)assert.deepEqual(away.filter(r=>r.method!=='GET'),[],'Nothing is posted away from the game')
    await context.close()
  }
  current={page,errors,calls}
  return {page,context,calls,away,errors,frames,peek,warp,rest,through,leave,fly,run,shot,hud,shows,card,inView,done}
}

// The visit under test, to explain a failure.
let current
const posts=(calls,path)=>calls.filter(c=>c.method==='POST'&&c.path===path)

async function desktop(){
  const {db,sql}=database()
  // Three earlier players today, so a rank means something, and a faster
  // one from days ago, on the all-time board only: the board the game shows.
  const now=Math.floor(Date.now()/1000),today=new Date().toISOString().slice(0,10)
  const seed=(board,id,name,time,at=now)=>sql.prepare(`INSERT INTO race_times (route,board,player_id,name,time_cs,splits,input_type,run,set_at,changed_at)
      VALUES (?,?,?,?,?,'[]','keyboard','seed',?,?)`).run(version,board,id,name,time,at,at)
  for(const board of [today,'all'])['Wren',1200,'Kite',7000,'Finch',12000].forEach((v,i,a)=>{
    if(i%2)return
    seed(board,'seed-'+i,v,a[i+1])
  })
  const earlier=now-3*86400
  seed('all','seed-swift','Swift',900,earlier)
  const dated=at=>new Date(at*1000).toLocaleDateString('en',{day:'numeric',month:'short',timeZone:'UTC'})
  const game=await visit({env:{PLAY:db}})
  const {page,calls,peek,warp,rest,through,leave,run,shot,hud,shows,card}=game
  const key=k=>page.keyboard.press(k)

  // On the summit the first ring is lit, with one line of help and no clock.
  assert.deepEqual((await peek()).position.map(Math.round),[start.x,start.y,start.z])
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await hud('.hint').waitFor()
  assert.match(await hud('.hint').textContent(),/\w/)
  assert(await hud('.watch').isHidden(),'Clock shown in free roam')
  // Under it, the all-time record from the board's first read.
  await page.locator('.ink-today').waitFor()
  assert.deepEqual(await page.locator('.ink-today span, .ink-today b').allTextContents(),['Record','0:09.00','Swift'])
  await shot('spawn')
  assert.equal(posts(calls,'/race/start').length,0)
  await page.locator('dialog [data-do="board"]').waitFor({state:'attached'})

  // Hopping on the roof starts nothing. Leaving it starts the clock: no key,
  // no countdown.
  await page.keyboard.press('Space')
  await rest(1.2)
  assert.equal((await peek()).race,'ready')
  await leave()
  await rest(.1)
  assert.deepEqual([(await peek()).race,(await peek()).mark],['run',0])
  await hud('.watch').waitFor()
  await shows('.total',new RegExp('^0 / '+rings.length+'$'))
  assert(await hud('.hint').isHidden())
  await rest(.5)
  await page.waitForFunction(()=>document.querySelector('.ink-route time').textContent!=='0:00.00')
  // Nothing about the run is sent while it is flown.
  assert.equal(calls.filter(c=>c.method==='POST').length,0)
  assert(await page.locator('.ink-today').isHidden(),'The record shown during a run')
  await shot('started')
  await rest(.9)
  await through(0)
  assert.equal((await peek()).mark,1)
  // A first run has no best to compare with: one clock only.
  assert(await hud('.split').isHidden(),'Split shown without a best run')
  await through(1)
  assert.equal((await peek()).mark,2)

  // Fly past the next ring outside its rim: the miss is called at once.
  // A sphere counts from any side, so there is no miss to call.
  const [x,ry,z,r,kind]=rings[2],[nx,nz]=facing(2),wide=r+12
  if(kind==='ring'){
    await warp([x-nx*20-nz*wide,ry,z-nz*20+nx*wide],[nx*3,0,nz*3])
    await warp([x+nx*6-nz*wide,ry,z+nz*6+nx*wide],[nx*3,0,nz*3])
    await shows('.note',/^Missed: turn back$/)
  }
  assert.equal((await peek()).mark,2)
  // The arrow at the edge gives the way back and the distance.
  const y=150
  await warp([x+70,y,z+60],[0,0,10])
  await hud('.tip').waitFor()
  await shows('.range',/^\d+ m$/)
  assert.equal((await peek()).mark,2)
  await shot('arrow')
  await through(2)
  assert.equal((await peek()).mark,3)
  log('Start by the light, splits, a missed checkpoint and the arrow passed')

  // Leave the course, far from the next checkpoint at a point still in the
  // city (the course point farthest from it): free roam returns and the route fades.
  const next=rings[3],gone=rings.reduce((a,b)=>Math.hypot(b[0]-next[0],b[2]-next[2])>Math.hypot(a[0]-next[0],a[2]-next[2])?b:a)
  await warp([gone[0],y,gone[2]])
  await rest(1)
  assert.equal((await peek()).race,'run')
  await rest(2.6)
  assert.equal((await peek()).race,'left')
  await page.waitForFunction(()=>document.querySelector('.ink-route .note').textContent==='Free roam')
  await rest(2.7)
  assert.equal((await peek()).race,'idle')
  await hud('.watch').waitFor({state:'hidden'})
  log('Leaving the course returned to free roam')

  // R puts the player back on the summit, facing the start. Then a whole run.
  await key('r')
  await page.waitForFunction(y=>Math.round(study.draw({steps:0,blind:true}).position[1])===y,start.y)
  assert.equal(calls.filter(c=>c.method==='POST').length,0)
  await run()
  await page.waitForFunction(()=>document.querySelector('dialog').open)
  assert.equal(await card('h2').first().textContent(),'Finish')
  const clock=await card('.clock time').textContent()
  assert.match(clock,/^\d:[0-5]\d\.\d\d$/)
  assert.equal(await card('.versus').textContent(),'First finish')
  // The run goes on the board at once, with no input, under a name picked
  // for a first run, and the name is kept for the next.
  await card('.place.rank').waitFor()
  assert.equal(await card('.place').textContent(),'#3 all time')
  const suggested=await card('.who b').textContent()
  assert.match(suggested,/^[A-Z][a-z]+[A-Z][a-z]+$/)
  assert.equal(posts(calls,'/race/start').length,1)
  const sent=posts(calls,'/race/submit')
  assert.equal(sent.length,1)
  assert.deepEqual(Object.keys(sent[0].body).sort(),['id','input','name','physics','route','splits','token','v'])
  assert.equal(sent[0].body.name,suggested)
  assert.equal(sent[0].body.splits.length,rings.length)
  const mine=sql.prepare("SELECT * FROM race_times WHERE name=? ORDER BY board").all(suggested)
  assert.deepEqual(mine.map(r=>r.board),[today,'all'])
  assert.notEqual(mine[0].player_id,sent[0].body.id)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('swing-racer')).name),suggested)
  // Five rows of the board around the run, the player's own lit. Nothing
  // else: no name form, Submit, full list, splits or share.
  await page.waitForFunction(()=>document.querySelectorAll('article.race .slice li').length===5)
  assert.deepEqual(await card('.slice .name').allTextContents(),['Swift','Wren',suggested,'Kite','Finch'])
  assert.equal(await card('.slice li.own .time').textContent(),clock)
  assert.equal(await card('.slice li.own .rank').textContent(),'3')
  for(const q of ['.send','.entry','.ranks','.legs','.ticks','.share','.sheet','.standings'])assert.equal(await card(q).count(),0,q+' on the card')
  // The focus starts on Retry, so Enter retries.
  assert(await card('.again').evaluate(e=>e===document.activeElement),'Retry should hold the focus')
  await shot('card')

  // Change the name in place. Only the allowed characters stay, bad names
  // are turned away, and the old name stays.
  const field=card('#race-name')
  await card('.who .change').click()
  assert(await field.evaluate(e=>e===document.activeElement),'The name field should take the focus')
  assert.equal(await field.inputValue(),suggested)
  await field.fill('')
  await field.pressSequentially('<b>Zoë</b>!')
  assert.equal(await field.inputValue(),'bZoeb')
  await field.fill('ab')
  await field.press('Enter')
  await card('.say.bad').waitFor()
  assert.match(await card('.say').textContent(),/at least 3/)
  await field.fill('www site')
  await field.press('Enter')
  assert.match(await card('.say').textContent(),/No links/)
  // A word from the list is refused as it is typed, and nothing is sent.
  const turn=t=>t.replace(/[a-z]/gi,c=>{const a=c<'a'?65:97;return String.fromCharCode((c.charCodeAt(0)-a+13)%26+a)})
  await field.fill(turn('Ovt Fuvg'))
  await field.press('Enter')
  assert.equal(await card('.say').textContent(),'Pick another name.')
  assert.equal(posts(calls,'/race/name').length,0)
  // A name only the board refuses is said so, and the old name stays.
  sql.prepare("INSERT INTO race_bans (entry) VALUES ('mallory')").run()
  await field.fill('Mallory')
  await field.press('Enter')
  await page.waitForFunction(()=>!document.querySelector('article.race .who.busy')&&
    document.querySelector('article.race .say').textContent==='Pick another name.')
  assert.equal(posts(calls,'/race/name').length,1)
  assert.equal(await card('.who b').textContent(),suggested)
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name=?").get(suggested).n,2)
  // Keys typed into the field do not reach the game: R types, and Escape
  // leaves the name as it was with the card still open.
  await field.fill('')
  await field.pressSequentially('Rook <i>')
  assert.equal(await field.inputValue(),'Rook i')
  await field.press('Escape')
  assert(await page.evaluate(()=>document.querySelector('dialog').open),'Escape in the name field closed the card')
  assert(await field.isHidden())
  assert.equal(await card('.who b').textContent(),suggested)
  assert.equal((await peek()).race,'done')
  // A new name: the board's entries take it, a few seconds after the run if need be.
  await card('.who .change').click()
  await field.fill('Rook One')
  await field.press('Enter')
  await page.waitForFunction(()=>document.querySelector('article.race .who b').textContent==='Rook One'&&
    document.querySelector('article.race #race-name').hidden)
  assert.equal(await card('.say').textContent(),'')
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name='Rook One'").get().n,2)
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name=?").get(suggested).n,0)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('swing-racer')).name),'Rook One')
  await page.waitForFunction(()=>document.querySelector('article.race .slice li.own .name')?.textContent==='Rook One')
  assert.deepEqual(await card('.slice .name').allTextContents(),['Swift','Wren','Rook One','Kite','Finch'])
  assert.equal(await card('.place').textContent(),'#3 all time')
  // One submit for the run; nothing more was sent for it.
  assert.equal(posts(calls,'/race/submit').length,1)
  await shot('card-sent')
  log('Results card: sent at once, the slice, name rules and Change passed:',clock)

  // The leaderboard, from the Board button on the card.
  await card('.trophy').click()
  await card('.board li.own').first().waitFor()
  assert.deepEqual(await card('.board .list li').evaluateAll(rows=>rows.map(r=>r.innerText.replace(/\s+/g,' '))),
    ['1 Swift 0:09.00 '+dated(earlier),...['Wren 0:12.00','Rook One '+clock,'Kite 1:10.00','Finch 2:00.00']
      .map((r,i)=>i+2+' '+r+' '+dated(now))])
  assert.match(await card('.board .list li.own').innerText(),/^3\s+Rook One/)
  assert.equal(await card('.rename b').textContent(),'Rook One')
  // One board, all time: no tabs, and the list takes the focus.
  assert.equal(await card('.board .tabs').count(),0)
  assert.equal(await card('.list').getAttribute('role'),'region')
  assert(await card('.list').evaluate(e=>e===document.activeElement),'The list should hold the focus')
  await shot('board')
  // Names are text. Markup in a stored name is shown, not run.
  sql.prepare("UPDATE race_times SET name='<img src=x>' WHERE name='Kite'").run()
  await card('.back').click()
  await card('.trophy').click()
  await page.waitForFunction(()=>[...document.querySelectorAll('article.race .board .name')].some(n=>n.textContent==='<img src=x>'))
  assert.equal(await card('.board img').count(),0)
  // Keyboard: the list takes focus and scrolls, Shift+Tab reaches every control.
  await card('.list').focus()
  await page.keyboard.press('Shift+Tab')
  assert(await page.evaluate(()=>document.activeElement.closest('article.race')!==null))
  // Tab closes the board to the results it came from, and opens it again.
  await page.keyboard.press('Tab')
  await card('.results').waitFor()
  await page.keyboard.press('Tab')
  await card('.board').waitFor()
  // Change the name from here too.
  await card('.board .change').click()
  await card('.rename input').fill('Rook Two')
  await page.waitForTimeout(8200)
  await card('.rename input').press('Enter')
  await page.waitForFunction(()=>document.querySelector('article.race .rename b').textContent==='Rook Two')
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name='Rook Two'").get().n,2)
  await card('.back').click()
  await card('.results').waitFor()
  assert.equal(await card('.who b').textContent(),'Rook Two')
  log('Leaderboard, own row, text-only names and rename passed')

  // Retry from the card. The second finish goes on the board under the kept name.
  await card('[data-do="reset"]').click()
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  assert.equal(Math.round((await peek()).position[1]),start.y)
  assert.equal((await peek()).mark,0)
  await run(1.8)
  const second=await card('.clock time').textContent()
  assert(second<clock,'The second run should be faster: '+second+' after '+clock)
  assert.equal(await card('.versus').textContent(),'New best')
  assert.equal(await card('.who b').textContent(),'Rook Two')
  await card('.place.rank').waitFor()
  assert.equal(posts(calls,'/race/submit').length,2)
  assert.equal(posts(calls,'/race/submit')[1].body.id,sent[0].body.id)
  assert.equal(posts(calls,'/race/submit')[1].body.name,'Rook Two')
  assert.deepEqual(sql.prepare("SELECT board,time_cs FROM race_times WHERE name='Rook Two' ORDER BY board").all()
    .map(r=>r.time_cs),Array(2).fill(posts(calls,'/race/submit')[1].body.splits.at(-1)))
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times").get().n,9)
  log('Second finish sent at once under the kept name, and replaced the entry:',second)

  // A slower run goes on too, and the board keeps the best. R retries from the card.
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await run(2.2)
  assert.match(await card('.versus').textContent(),/^Best \d:[0-5]\d\.\d\d$/)
  await card('.place.rank').waitFor()
  assert.equal(await card('.place').textContent(),'#3 all time')
  assert.equal(posts(calls,'/race/submit').length,3)
  assert.equal(sql.prepare("SELECT time_cs FROM race_times WHERE name='Rook Two' AND board='all'").get().time_cs,
    posts(calls,'/race/submit')[1].body.splits.at(-1))
  // Escape is Free roam: the card closes, the clock clears, and the player
  // stays at the finish with no run armed.
  await key('Escape')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  assert.equal((await peek()).race,'idle')
  assert(await hud('.watch').isHidden())
  await rest(1)
  const {race:roaming,position:[rx,,rz]}=await peek(),finish=rings.at(-1)
  assert.equal(roaming,'idle')
  assert(Math.hypot(rx-finish[0],rz-finish[2])<finish[3]+10,'Free roam left the finish')
  // Free roam has no course until a restart: through the first sphere's
  // place nothing starts, F turns nothing, and there is no marker, clock or map.
  await through(0)
  await key('f')
  await rest(.5)
  assert.deepEqual([(await peek()).race,(await peek()).mark],['idle',0])
  for(const q of ['.tip','.watch','.map'])assert(await hud(q).isHidden(),q+' shown in free roam')
  // The pause menu leads with the Leaderboard across the full width, above Restart.
  await key('Escape')
  await page.locator('dialog[open]').waitFor()
  const race=page.locator('dialog .options [data-do="reset"]'),leaders=page.locator('dialog [data-do="board"]')
  const [a,b,all]=[await race.boundingBox(),await leaders.boundingBox(),await page.locator('dialog .options').boundingBox()]
  assert(a&&b&&b.y<a.y&&Math.abs(b.width-all.width)<2,'The Leaderboard should lead the menu at full width')
  await shot('menu')
  await leaders.click()
  await card('.board li.own').first().waitFor()
  await card('.back').click()
  await race.waitFor()
  await race.click()
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  assert.equal(Math.round((await peek()).position[1]),start.y)
  // Restart arms the course again, as a fresh load does.
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  assert.equal((await peek()).mark,0)
  await hud('.tip').waitFor()
  await game.done()
  log('Slower run, Escape to a free roam with no course, and Restart from the menu passed')
}

// The board out of reach when the page loads and when a run ends, as during
// a server restart. The card says so quietly and keeps the run, which goes
// on the board by itself once the board is back, with a ticket from before
// the restart replaced. Restart from the card keeps an unsent run for later.
async function outage(){
  const env={PLAY:database().db,down:true}
  const game=await visit({env})
  const {page,run,card,calls,shot,peek}=game
  const key=k=>page.keyboard.press(k)
  const says=pattern=>page.waitForFunction(source=>new RegExp(source).test(document.querySelector('article.race .say').textContent),pattern.source)
  const kept=/^Couldn’t reach the leaderboard\. Your time is kept and goes on the board when it’s back\.$/
  const ranked=()=>page.waitForFunction(()=>document.querySelector('article.race .place.rank'),null,{timeout:60000})
  const leaders=page.locator('dialog [data-do="board"]')
  // The first read failed: the menu still offers the board, and opening the
  // menu looks again.
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await page.waitForFunction(()=>document.querySelector('dialog [data-do="board"]').hidden===false)
  env.down=false
  await key('Escape')
  await page.locator('dialog[open]').waitFor()
  assert(await leaders.isVisible())
  for(let i=0;i<100&&!calls.some(c=>c.path==='/race/board'&&c.status===200);i++)await page.waitForTimeout(100)
  assert.equal(calls.filter(c=>c.path==='/race/board'&&c.status===200).length,1)
  await key('Escape')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  env.down=true

  // 1. Finished while the board is down: said quietly, and the run is kept.
  await run()
  await says(kept)
  assert.equal(await card('.say').getAttribute('class'),'say quiet')
  assert.equal(await card('.place').textContent(),'Not on the board yet')
  const name=await card('.who b').textContent()
  assert.match(name,/^[A-Z][a-z]+[A-Z][a-z]+$/)
  assert.equal(await card('.send').count(),0)
  await shot('outage-card')
  // The server is back, restarted with an empty board: the run goes on by itself.
  env.PLAY=database().db
  env.down=false
  await ranked()
  assert.equal(await card('.place').textContent(),'#1 all time')
  assert.equal(await card('.say').textContent(),'')
  await page.waitForFunction(()=>document.querySelector('article.race .slice li.own'))
  assert.deepEqual(await card('.slice .name').allTextContents(),[name])
  assert.equal(posts(calls,'/race/submit').at(-1).body.name,name)
  await shot('outage-sent')
  log('Board down at the finish: kept, said quietly, then on the board by itself')

  // 2. The ticket arrives, the submit does not, and the server restarts with
  // a new key: the old ticket is refused and a new one taken, by itself.
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  env.down=path=>path==='/race/submit'
  await run(1.7)
  await says(kept)
  env.PLAY=database().db
  env.down=false
  await ranked()
  const sends=calls.filter(c=>c.path==='/race/submit').slice(-2)
  assert.deepEqual(sends.map(c=>c.status),[400,200])
  assert.notEqual(sends[0].body.token,sends[1].body.token)
  log('A ticket from before a restart is replaced')

  // 3. Restart from the card: a clean race on the summit, and the unsent run
  // is offered from the board.
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  env.down=true
  await run(1.6)
  const time=await card('.clock time').textContent()
  await says(kept)
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  assert.equal((await peek()).mark,0)
  assert(await page.locator('.ink-route .watch').isHidden(),'The clock stayed after Restart')
  await key('Escape')
  await leaders.click()
  await card('.unsent').waitFor()
  assert.equal(await card('.unsent span').textContent(),'Your '+time+' isn’t on the board yet.')
  await shot('outage-unsent')
  env.down=false
  await card('.offer').click()
  await card('.results').waitFor()
  assert.equal(await card('.clock time').textContent(),time)
  await ranked()
  await page.waitForFunction(t=>document.querySelector('article.race .slice li.own .time')?.textContent===t,time)
  await game.done()
  log('Restart keeps an unsent run; sent later from the board')
}

// With no database the race, the card and local bests all work, and the
// leaderboard is simply not there.
async function local(){
  const game=await visit()
  const {page,calls,run,shot,card}=game
  assert(await page.locator('dialog [data-do="board"]').isHidden())
  await run()
  assert.deepEqual(calls.map(c=>[c.method,c.path,c.status]),[['GET','/race/board',204]])
  for(const q of ['.who','.slice','.trophy'])assert(await card(q).isHidden(),q+' shown without a database')
  assert.equal(await card('.place').textContent(),'')
  assert.equal(await page.locator('.ink-today').count(),0)
  assert.equal(await card('.versus').textContent(),'First finish')
  await shot('card-local')
  // Enter retries: Retry has the focus.
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await run(2.2)
  assert.match(await card('.versus').textContent(),/^Best \d:[0-5]\d\.\d\d$/)
  assert.equal(calls.length,1)
  assert(await page.evaluate(v=>!!localStorage.getItem('rook-race-'+v)&&!localStorage.getItem('swing-racer'),version))
  await game.done()
  log('No database: local bests, no leaderboard')
}

// Touch, upright and on its side: everything on the screen and big enough.
async function touch(){
  const {db}=database()
  // The Get Updates form, in a build that has it, is answered here.
  const subscribed=[]
  const game=await visit({env:{PLAY:db},touch:true,size:[390,844],subscribe:body=>{
    subscribed.push(body)
    return {status:200,body:{ok:true}}
  }})
  const {page,run,shot,card,hud,inView,through,peek}=game
  await page.locator('.ink-controls.touch').waitFor()
  const chip=page.locator('.race-chip')
  const pause=await inView(page.locator('.play .pause'),'Pause'),flag=await inView(chip,'Race button')
  assert(flag.width>=44&&flag.height>=44&&flag.x+flag.width<=pause.x,'Race button should sit beside pause')
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await game.leave()
  await hud('.watch').waitFor()
  await inView(hud('.watch'),'Clock')
  await shot('touch-portrait-hud')
  // The race button doubles as retry.
  await chip.tap()
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  assert.equal(Math.round((await peek()).position[1]),start.y)
  await run()
  // An empty board: this run is the first on it.
  await card('.place.rank').waitFor()
  assert.equal(await card('.place').textContent(),'#1 all time')
  await card('.slice li.own').waitFor()
  for(const q of ['.results header','.clock','.standing','.slice','.who','footer'])await inView(card(q),'Portrait '+q)
  // The whole card fits: neither the page nor the dialog scrolls.
  assert(await page.evaluate(()=>{
    const d=document.querySelector('dialog'),s=document.scrollingElement
    return d.scrollHeight<=d.clientHeight+1&&s.scrollHeight<=innerHeight+1
  }),'The results card does not fit a phone held upright')
  for(const q of ['.again','.roam','.trophy','.who .change'])assert((await card(q).boundingBox()).height>=44,q+' is too small to tap')
  await shot('touch-portrait-card')
  // What matters on the card is on the screen and not under anything else.
  const seen=async(q,what)=>{
    const box=await inView(card(q),what)
    assert(await card(q).evaluate((e,[x,y])=>e.contains(document.elementFromPoint(x,y)),[box.x+box.width/2,box.y+box.height/2]),
      what+' is covered')
  }
  const essentials=['.clock','.standing','.who .change','.again','.roam']
  // Get Updates, in a build made with SIGNUP=on: under the buttons, always
  // open, and the field never takes the focus by itself.
  const form=await card('.news').count()>0
  const email=card('#signup-results')
  const fits=()=>page.evaluate(()=>{
    const d=document.querySelector('dialog'),s=document.scrollingElement
    return d.scrollHeight<=d.clientHeight+1&&s.scrollHeight<=innerHeight+1
  })
  // Where Get Updates shows, and what gave way for it, at each size.
  async function signupAt(at){
    if(!form)return
    const gave=[]
    const [rows,all]=await card('.slice li').evaluateAll(l=>[l.filter(e=>e.offsetParent).length,l.length])
    if(!await card('.slice').isVisible())gave.push('rows around the player')
    else if(rows<all)gave.push('rows to '+rows)
    if(await card('.news').isHidden()){
      log(at,'Get Updates left out; gave way:',gave.concat('the sign-up').join(', '))
      return
    }
    if(await card('.news small').isHidden())gave.push('the small line')
    for(const q of ['.news label','#signup-results','.news .signup button'])await seen(q,`${at} Get Updates ${q}`)
    log(at,'Get Updates in view; gave way:',gave.join(', ')||'nothing')
  }
  if(form){
    assert.equal(await card('.news label').textContent(),'Get Updates')
    for(const q of ['.news label','#signup-results','.news .signup button','.news small'])await seen(q,'Portrait '+q)
    assert(await fits(),'The results card with Get Updates does not fit a phone held upright')
    assert(await card('.again').evaluate(e=>e===document.activeElement),'Retry should hold the focus')
    assert(await email.evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=16)
    for(const [width,height] of [[360,640],[320,568]]){
      const at=`${width}x${height}`
      await page.setViewportSize({width,height})
      for(const q of essentials)await seen(q,`${at} card ${q}`)
      assert(await fits(),`The results card scrolls the page at ${at}`)
      await signupAt(at)
      await shot('touch-'+at+'-card')
    }
    await page.setViewportSize({width:390,height:844})
    // R and Escape typed in the field neither retry nor close the card, and
    // a plainly wrong address is refused without a request.
    const steady=()=>Promise.all(['.results header','.clock','.standing','.who','footer'].map(q=>card(q).boundingBox()))
    const before=await steady()
    await email.tap()
    await page.keyboard.type('Rr')
    assert.equal(await email.inputValue(),'Rr')
    await page.keyboard.press('Enter')
    assert.equal(await card('.news .said').textContent(),'That email doesn’t look right')
    assert.equal(subscribed.length,0)
    await page.keyboard.press('Escape')
    assert(await page.evaluate(()=>document.querySelector('dialog').open),'Escape in the sign-up field closed the card')
    assert.equal((await peek()).race,'done')
    assert(await email.evaluate(e=>e!==document.activeElement))
    await email.fill('')
    await page.waitForTimeout(400)
    assert.deepEqual(await steady(),before,'Typing in Get Updates moved the card')
  }else{
    assert.equal(await page.locator('.ink-controls .news, .ink-controls .signup').count(),0)
    log('Built without SIGNUP=on: no Get Updates form')
  }
  // Change in place. A field under sixteen pixels makes a phone zoom the page on focus.
  const before=await card('.results header').boundingBox()
  await card('.who .change').tap()
  assert(await card('#race-name').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=16)
  await card('#race-name').fill('Thumbs')
  // The card does not move when the field takes focus.
  assert.deepEqual(await card('.results header').boundingBox(),before)
  for(const q of ['#race-name','.who .keep'])await inView(card(q),'Portrait '+q)
  await card('.who .keep').tap()
  await page.waitForFunction(()=>document.querySelector('article.race .who b').textContent==='Thumbs'&&
    document.querySelector('article.race #race-name').hidden)
  await card('.trophy').tap()
  await card('.board li.own').first().waitFor()
  for(const q of ['.board header','.list','.list li.own','.rename'])await inView(card(q),'Portrait board '+q)
  await shot('touch-portrait-board')
  await page.setViewportSize({width:844,height:390})
  await inView(card('.board header'),'Landscape board header')
  await shot('touch-landscape-board')
  await card('.back').tap()
  for(const q of ['.results header','.clock','footer','.slice li.own','.who'])await inView(card(q),'Landscape '+q)
  assert(await page.evaluate(()=>{const d=document.querySelector('dialog');return d.scrollHeight<=d.clientHeight+1}),
    'The results card does not fit a phone on its side')
  await shot('touch-landscape-card')
  for(const q of essentials)await seen(q,'Landscape '+q)
  await signupAt('844x390')
  // Smaller phones on their side and small frames: the card and the board
  // still show what matters without scrolling the page.
  for(const [width,height] of [[740,360],[667,375],[568,320],[600,315],[393,206]]){
    const at=`${width}x${height}`
    await page.setViewportSize({width,height})
    for(const q of essentials)await seen(q,`${at} card ${q}`)
    assert(await page.evaluate(()=>{const d=document.querySelector('dialog');return d.scrollHeight<=d.clientHeight+1}),
      `The results card scrolls the page at ${at}`)
    await signupAt(at)
    await card('.trophy').tap()
    await card('.board li.own').first().waitFor()
    for(const q of ['.back','.rename .change'])await inView(card(q),`${at} board ${q}`)
    await card('.back').tap()
  }
  await page.setViewportSize({width:844,height:390})
  // Free roam stays at the finish, with no run armed.
  await card('.roam').tap()
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  assert.equal((await peek()).race,'idle')
  assert.notEqual(Math.round((await peek()).position[1]),start.y)
  await inView(chip,'Landscape race button')
  // Back on the summit, the line under the start reads the new record.
  await chip.tap()
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await page.locator('.ink-today').waitFor()
  const best=await page.locator('.ink-today span, .ink-today b').allTextContents()
  assert.equal(best[0],'Record')
  assert.match(best[1],/^\d:[0-5]\d\.\d\d$/)
  assert.equal(best[2],'Thumbs')
  await inView(page.locator('.ink-today'),'The record')
  await shot('touch-landscape-summit')
  if(form){
    // The pause menu's Get Updates: a join there shows on the list in
    // both places, and is remembered.
    await page.locator('.play .pause').tap()
    await page.waitForFunction(()=>document.querySelector('dialog').open)
    const menuEmail=page.locator('#signup-menu')
    await menuEmail.tap()
    await menuEmail.fill('Thumbs@Example.com')
    await page.locator('.ink-controls article>.news .signup button').tap()
    await page.locator('.ink-controls article>.news .done').waitFor()
    assert.equal(await page.locator('.ink-controls article>.news .done').textContent(),'You’re on the list')
    assert.equal(subscribed.length,1)
    assert.equal(subscribed[0].email,'thumbs@example.com')
    assert.equal(subscribed[0].source,'menu')
    assert.equal(subscribed[0].hp,'')
    assert(!('site' in subscribed[0]))
    assert.equal(await page.evaluate(()=>localStorage.getItem('swing-signup')),'joined')
  }else{
    assert.deepEqual(game.away.filter(r=>/subscribe|api\.earthtojake\.com/.test(r.url)),[],'A build without the form asks nothing of its address')
  }
  await game.done()
  log('Touch in both orientations passed')
}

// A standard gamepad: the run goes on by itself, the letter wheel changes the name, then the board.
async function gamepad(){
  const {db,sql}=database()
  const game=await visit({env:{PLAY:db},init:()=>{
    const pad={index:0,connected:true,mapping:'standard',axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))}
    navigator.getGamepads=()=>[pad]
    Document.prototype.hasFocus=()=>true
    window.press=async i=>{
      const frame=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      pad.buttons[i]={pressed:true,value:1}
      await frame()
      pad.buttons[i]={pressed:false,value:0}
      await frame()
    }
    window.plug=()=>window.dispatchEvent(Object.assign(new Event('gamepadconnected'),{gamepad:pad}))
  }})
  const {page,run,shot,card,calls}=game
  const A=0,UP=12,DOWN=13,LEFT=14,RIGHT=15,B=1
  const press=(...buttons)=>page.evaluate(async list=>{for(const b of list)await window.press(b)},buttons)
  await page.evaluate(()=>window.plug())
  await press(RIGHT)
  await page.locator('.ink-controls.controller').waitFor()
  await run()
  await page.waitForTimeout(600)
  await card('.place.rank').waitFor()
  assert.equal(posts(calls,'/race/submit')[0].body.input,'gamepad')
  // Focus starts on Retry. Up reaches Change, A opens the field, and the wheel spells a name.
  assert(await card('.again').evaluate(e=>e===document.activeElement),'Retry should hold the focus')
  await press(UP)
  assert(await card('.who .change').evaluate(e=>e===document.activeElement),'Up should reach Change')
  await press(A)
  assert(await card('#race-name').evaluate(e=>e===document.activeElement))
  await card('#race-name').evaluate(e=>{e.value='AAA'})
  await press(UP,RIGHT,DOWN,RIGHT,UP,UP)
  assert.equal(await card('#race-name').inputValue(),'B-C')
  await shot('gamepad-card')
  await press(A)
  assert(await card('.who .keep').evaluate(e=>e===document.activeElement))
  await press(A)
  await page.waitForFunction(()=>document.querySelector('article.race .who b').textContent==='B-C')
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name='B-C' AND input_type='gamepad'").get().n,2)
  // Up to the trophy, into the board, where the list holds the focus, and back out with B.
  for(let i=0;i<8&&!await card('.trophy').evaluate(e=>e===document.activeElement);i++)await press(UP)
  await press(A)
  await card('.board li.own').first().waitFor()
  assert.equal(await card('.list').evaluate(e=>e===document.activeElement),true)
  // B is Free roam.
  await press(B)
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  assert.equal((await game.peek()).race,'idle')
  await game.done()
  log('Gamepad: sent by itself, letter wheel rename, board and B passed')
}

// Nothing is sent while the run is flown. The finish asks for a ticket and
// puts the run on the board at once, under a name picked for the player.
async function quiet(){
  const {db,sql}=database()
  const game=await visit({env:{PLAY:db}})
  const {page,run,card,calls}=game
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await game.leave()
  await game.rest(5)
  assert.equal(calls.filter(c=>c.method==='POST').length,0)
  await run()
  await card('.place.rank').waitFor()
  assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.path),['/race/start','/race/submit'])
  const name=await card('.who b').textContent()
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name=?").get(name).n,2)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('swing-racer')).name),name)
  assert.equal(calls.filter(c=>c.path==='/play').length,0)
  await game.done()
  log('Nothing sent during the run, then the finish is sent by itself')
}

const all={desktop,outage,local,touch,gamepad,quiet}
try{
  for(const name of only?only.split(','):Object.keys(all))await all[name]()
  log('Race checks passed')
}catch(error){
  console.error(error)
  if(current){
    console.error('Page errors:',current.errors)
    console.error('Requests:',current.calls.map(c=>c.method+' '+c.path+' '+c.status).join(', '))
    await current.page.screenshot({path:join(shots,'failure.png')}).catch(()=>{})
  }
  process.exitCode=1
}finally{
  await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,10000))])
}
process.exit()
