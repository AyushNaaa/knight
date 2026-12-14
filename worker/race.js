// The race leaderboard. A board row holds a typed name, a time and a hashed
// random browser ID. No account, no network address and no path through the
// city is stored, and nothing arrives here until a player presses Submit.
import {version,rings,fastest,fastestRun} from '../src/game/routes/course.js'
import {check,plain} from '../src/game/routes/names.js'

const uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/
const day=86400000
const date=ms=>new Date(ms).toISOString().slice(0,10)
const rows=50, deep=1000
// The physics version a run was set on, as the game reports it, or null.
const physicsOf=p=>typeof p.physics==='string'&&/^\d{1,3}(\.\d{1,3}){0,3}$/.test(p.physics)?p.physics:null
// A run goes into both boards at once. Each row keeps the splits, input and
// physics of its best time. A database made before rows recorded their
// physics keeps working, without it, until its column is added: see
// "Race leaderboard" in README.md.
const store=withPhysics=>{
  const fields=['route','board','player_id','name','time_cs','splits','input_type','run','hidden','set_at','changed_at',
    ...withPhysics?['physics']:[]]
  const marks='('+fields.map(()=>'?').join(',')+')'
  const best=field=>`${field}=CASE WHEN excluded.time_cs<race_times.time_cs THEN excluded.${field} ELSE race_times.${field} END`
  return `INSERT INTO race_times (${fields.join(',')}) VALUES ${marks},${marks}
    ON CONFLICT(route,board,player_id) DO UPDATE SET
      name=excluded.name,run=excluded.run,changed_at=excluded.changed_at,hidden=MAX(race_times.hidden,excluded.hidden),
      ${['splits','input_type','set_at',...withPhysics?['physics']:[]].map(best).join(',\n      ')},
      time_cs=MIN(race_times.time_cs,excluded.time_cs)`
}
const insert=store(true),legacy=store(false)
// A ticket is good for two hours, a run may take up to an hour, and a
// browser may post every few seconds.
const tokenLife=7200000, slowest=360000, pause=8
const keep=35
const encoder=new TextEncoder()
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')

function json(status,body,cache='no-store'){
  return new Response(body===undefined?null:JSON.stringify(body),{status,headers:{
    ...(body===undefined?{}:{'Content-Type':'application/json'}),
    'Cache-Control':cache,'X-Content-Type-Options':'nosniff'}})
}

// The salt keeps the game's first name: stored IDs and bans depend on it.
export async function digest(id){
  return hex(await crypto.subtle.digest('SHA-256',encoder.encode('2.5D/race/v1/'+id)))
}

// A ticket names one run, so a run goes on the board once. The game asks
// for one when the player presses Submit. Tickets are signed, not stored, so
// asking writes nothing.
// The key lives in the database and is made the first time it is needed.
const keys=new WeakMap
async function signer(db){
  let key=keys.get(db)
  if(!key){
    const find=()=>db.prepare('SELECT value FROM race_keys WHERE name=?').bind('start').first()
    let stored=await find()
    if(!stored){
      const fresh=hex(crypto.getRandomValues(new Uint8Array(32)))
      await db.prepare('INSERT OR IGNORE INTO race_keys (name,value) VALUES (?,?)').bind('start',fresh).run()
      stored=await find()
    }
    key=await crypto.subtle.importKey('raw',encoder.encode(stored.value),{name:'HMAC',hash:'SHA-256'},false,['sign'])
    keys.set(db,key)
  }
  return async text=>hex(await crypto.subtle.sign('HMAC',key,encoder.encode(text))).slice(0,32)
}

async function issue(db,now){
  const sign=await signer(db)
  const nonce=hex(crypto.getRandomValues(new Uint8Array(8)))
  const body=now.toString(36)+'.'+nonce
  return body+'.'+await sign(version+'|'+body)
}

// Returns when the ticket was issued and the run it names, or nothing.
async function begun(db,token){
  if(typeof token!=='string'||token.length>80)return
  const [time,nonce,mark]=token.split('.')
  if(!/^[\da-z]{8,9}$/.test(time||'')||!/^[\da-f]{16}$/.test(nonce||'')||!/^[\da-f]{32}$/.test(mark||''))return
  const sign=await signer(db)
  const expected=await sign(version+'|'+time+'.'+nonce)
  // Compare every character whatever the first difference.
  let wrong=0
  for(let i=0;i<32;i++)wrong|=expected.charCodeAt(i)^mark.charCodeAt(i)
  if(!wrong)return {at:parseInt(time,36),run:nonce}
}

// The shape of an honest run: every ring in order, none sooner than the
// course allows from the one before, a whole run no faster than the course
// allows, and under an hour. The run's own clock is all there is to go on:
// the game keeps it, and a slow device's clock falls behind the wall clock,
// so a long wait on the summit, a slow phone or a run sent long after it
// ended all pass. Only a run no one could fly is turned away.
export function plausible(splits){
  if(!Array.isArray(splits)||splits.length!==rings.length)return false
  let last=0
  for(let i=0;i<splits.length;i++){
    const t=splits[i]
    if(!Number.isSafeInteger(t)||t-last<Math.max(1,fastest[i]))return false
    last=t
  }
  return last>=fastestRun&&last<=slowest
}

// The board shows each name once. Names that differ only in case, spaces,
// `_` or `-` are one name, read as plain() reads them: every stored name has
// been through check(), which folds accents and leaves only ASCII letters,
// digits, space, `_` and `-`, so SQLite's lower() and three replace() calls
// give the same key as plain(). A name's row is its best visible time, the
// earliest set first on a tie, under that row's spelling.
const same="lower(replace(replace(replace(name,' ',''),'_',''),'-',''))"
const board=(db,name,limit=rows)=>db.prepare(`SELECT name,time,at FROM (SELECT name,time_cs AS time,set_at AS at,
  ${same} AS who,ROW_NUMBER() OVER (PARTITION BY ${same} ORDER BY time_cs,set_at,player_id) AS n
  FROM race_times WHERE route=? AND board=? AND hidden=0) WHERE n=1 ORDER BY time,at,who LIMIT ?`).bind(version,name,limit).all()
// The names with a faster time. Count only as far as the board is worth
// counting on a busy day.
const ahead=(db,name,time)=>db.prepare(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM race_times
  WHERE route=? AND board=? AND hidden=0 AND time_cs<? GROUP BY ${same} LIMIT ?)`).bind(version,name,time,deep).first()
// Where a player's name stands after a run: the name's row is the best of
// this browser's own row, shown or hidden, and the name's visible rows, and
// its rank counts the names listed above it, so it is the row's place in
// the list.
const stands=(db,name,player,key)=>db.prepare(`WITH best AS (SELECT time_cs AS t,set_at AS s FROM race_times
  WHERE route=? AND board=? AND (player_id=? OR hidden=0 AND ${same}=?) ORDER BY time_cs,set_at LIMIT 1)
  SELECT t AS time,(SELECT COUNT(*) FROM (SELECT 1 FROM race_times WHERE route=? AND board=? AND hidden=0
    AND ${same}<>? AND (time_cs<t OR time_cs=t AND (set_at<s OR set_at=s AND ${same}<?)) GROUP BY ${same} LIMIT ?)) AS n
  FROM best`).bind(version,name,player,key,version,name,key,key,deep).first()
const place=n=>n>=deep?null:n+1

async function read(request,db,now,cache){
  const url=new URL(request.url)
  if(url.searchParams.get('route')!==version)return json(400,{error:'version',route:version})
  const mine=(url.searchParams.get('mine')||'').split(',').map(Number)
  const asked=url.searchParams.has('mine')
  if(asked&&(mine.length!==2||!mine.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=slowest)))return json(400)
  // The lists are the same for everyone. A few seconds of shared cache
  // keeps a busy day off the database however many people are looking.
  const today=date(now)
  const key=new Request(url.origin+url.pathname+'?route='+version+'&day='+today)
  let lists=await cache?.match(key).then(hit=>hit?.json()).catch(()=>null)
  if(!lists?.day||!lists?.all){
    const [daily,all]=await Promise.all([board(db,today),board(db,'all')])
    const list=r=>r.results.map(({name,time,at})=>({name,time,date:date(at*1000)}))
    lists={day:list(daily),all:list(all)}
    await cache?.put(key,json(200,lists,'public, max-age=10')).catch(()=>{})
  }
  // Where a player's own times stand. Inside the list it can be read off
  // the list; only a time beyond it is counted on the database.
  const standing=async(list,name,time)=>{
    if(!time)return null
    if(list.length<rows||time<=list.at(-1).time)return list.filter(r=>r.time<time).length+1
    return place((await ahead(db,name,time)).n)
  }
  const [dayRank,allRank]=asked?await Promise.all([standing(lists.day,today,mine[0]),standing(lists.all,'all',mine[1])]):[null,null]
  return json(200,{route:version,day:today,deep,
    boards:{day:{rows:lists.day,rank:dayRank},all:{rows:lists.all,rank:allRank}}},
    asked?'no-store':'public, max-age=10')
}

async function body(request,limit=1024){
  const size=Number(request.headers.get('Content-Length'))
  if(request.headers.get('Origin')!==new URL(request.url).origin||
    request.headers.get('Content-Type')?.split(';')[0]!=='application/json'||
    !Number.isSafeInteger(size)||size<2||size>limit)return null
  const text=await request.text().catch(()=>'')
  if(text.length>limit)return null
  try{return JSON.parse(text)}catch{return null}
}

const banned=(db,...entries)=>db.prepare(`SELECT entry FROM race_bans WHERE entry IN (${entries.map(()=>'?').join(',')})`)
  .bind(...entries).all()
// A reserved name is taken only by a player listed for it, compared as
// plain() reads names. Without the table there is no one listed.
async function owns(db,player,name){
  try{
    const {results}=await db.prepare('SELECT name FROM race_owners WHERE player_id=?').bind(player).all()
    return results.some(r=>plain(r.name)===plain(name))
  }catch{return false}
}
// The stored form of a name, and the form with digits read as letters.
const forms=name=>[plain(name),...['i','l'].map(one=>plain(name).replace(/\d/g,d=>d==='1'?one:'o_zeasgtbg'[d]))]

async function submit(p,db,now,limiter){
  if(p?.route!==version)return json(400,{error:'version',route:version})
  // A page loaded before runs recorded their physics sends none.
  if(p?.v!==1||typeof p.id!=='string'||!uuid.test(p.id)||
    !['keyboard','touch','gamepad'].includes(p.input)||Object.keys(p).length!==7+('physics' in p))return json(400,{error:'run'})
  const named=check(p.name)
  if(named.error)return json(422,{error:'name',reason:named.error})
  if(!plausible(p.splits))return json(400,{error:'run'})
  // A ticket from another deployment, a restarted test server or two hours
  // ago: the game asks for a new one and sends the run again.
  const start=await begun(db,p.token)
  if(!start||now<start.at||now-start.at>tokenLife)return json(400,{error:'token'})
  const player=await digest(p.id)
  if(limiter&&!(await limiter.limit({key:player})).success)return json(429,{error:'busy'})
  const today=date(now),time=p.splits.at(-1),seconds=Math.floor(now/1000)
  const [bans,mine,allowed]=await Promise.all([banned(db,player,...forms(named.name)),
    db.prepare(`SELECT board,time_cs,run,hidden,changed_at FROM race_times WHERE route=? AND player_id=? AND board IN (?,'all')`)
      .bind(version,player,today).all(),
    !named.reserved||owns(db,player,named.name)])
  const shut=bans.results.some(b=>b.entry===player)
  if(!allowed||bans.results.some(b=>b.entry!==player))return json(422,{error:'name',reason:'blocked'})
  const old=Object.fromEntries(mine.results.map(r=>[r.board,r]))
  // A run goes on the board once, and one browser cannot post in a burst.
  if(mine.results.some(r=>r.run===start.run))return json(409,{error:'sent'})
  if(mine.results.some(r=>seconds-r.changed_at<pause))return json(429,{error:'busy'})
  const hidden=+(shut||mine.results.some(r=>r.hidden))
  const row=name=>[version,name,player,named.name,time,JSON.stringify(p.splits),p.input,start.run,hidden,seconds,seconds]
  const physics=physicsOf(p)
  try{
    await db.prepare(insert).bind(...row(today),physics,...row('all'),physics).run()
  }catch(error){
    if(!/physics/.test(String(error?.message)))throw error
    await db.prepare(legacy).bind(...row(today),...row('all')).run()
  }
  // Clear a few old daily boards on a browser's first time of the day.
  if(!old[today])await db.prepare(`DELETE FROM race_times WHERE board<? AND rowid IN
    (SELECT rowid FROM race_times WHERE board<? LIMIT 200)`).bind(date(now-keep*day),date(now-keep*day)).run().catch(()=>{})
  // The best and the rank are the name's, as the board shows it: under a
  // name another browser holds with a better time, that time and its place.
  const key=plain(named.name)
  const [daily,ever]=await Promise.all([stands(db,today,player,key),stands(db,'all',player,key)])
  const best={day:daily?.time??Math.min(time,old[today]?.time_cs??Infinity),all:ever?.time??Math.min(time,old.all?.time_cs??Infinity)}
  return json(200,{name:named.name,day:today,best,rank:{day:place(daily?.n??0),all:place(ever?.n??0)}})
}

async function rename(p,db,now,limiter){
  if(p?.v!==1||typeof p.id!=='string'||!uuid.test(p.id)||Object.keys(p).length!==3)return json(400,{error:'name'})
  const named=check(p.name)
  if(named.error)return json(422,{error:'name',reason:named.error})
  const player=await digest(p.id)
  if(limiter&&!(await limiter.limit({key:player})).success)return json(429,{error:'busy'})
  const [bans,allowed]=await Promise.all([banned(db,...forms(named.name)),!named.reserved||owns(db,player,named.name)])
  if(!allowed||bans.results.length)return json(422,{error:'name',reason:'blocked'})
  const seconds=Math.floor(now/1000)
  const result=await db.prepare('UPDATE race_times SET name=?,changed_at=? WHERE player_id=? AND changed_at<=?')
    .bind(named.name,seconds,player,seconds-pause).run()
  // Nothing changed: either no times yet, or the last change was moments ago.
  if(!result.meta.changes&&await db.prepare('SELECT 1 FROM race_times WHERE player_id=? LIMIT 1').bind(player).first())
    return json(429,{error:'busy'})
  return json(200,{name:named.name,rows:result.meta.changes})
}

// GET  /race/board   the day's and the all-time top times
// POST /race/start   a signed ticket for one run, asked for on Submit
// POST /race/submit  a finished run and the name to show beside it
// POST /race/name    a new name for this browser's times
// Without a database every route answers 204 and the game keeps local bests.
export async function race(request,env,now=Date.now(),cache=globalThis.caches?.default){
  const db=env.PLAY,{pathname}=new URL(request.url)
  const get=request.method==='GET'
  if(pathname==='/race/board'?!get:request.method!=='POST')return json(404)
  if(!db)return json(204)
  try{
    if(pathname==='/race/board')return await read(request,db,now,cache)
    const p=await body(request)
    if(!p)return json(400,{error:'run'})
    if(pathname==='/race/start'){
      if(p.route!==version)return json(400,{error:'version',route:version})
      if(p.v!==1||Object.keys(p).length!==2)return json(400,{error:'run'})
      return json(200,{token:await issue(db,now)})
    }
    if(pathname==='/race/submit')return await submit(p,db,now,env.RACE_LIMIT)
    if(pathname==='/race/name')return await rename(p,db,now,env.RACE_LIMIT)
    return json(404)
  }catch{
    return json(503,{error:'busy'})
  }
}
