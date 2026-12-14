// Tallies of the load funnel and of failures: how many pages reached each
// stage, how long loading took, lost graphics contexts and error messages,
// by day, device class and GPU family. A request adds to counts and leaves
// no row of its own, so nothing here describes one visit.
const devices=['phone','tablet','desktop']
const families=['apple','adreno','mali','powervr','xclipse','intel','nvidia','amd','software','other','none']
const details={
  stage:/^(?:page|scene|world|frame|input|failed)$/,
  time:/^(?:5|10|20|40|80|more)$/,
  lost:/^(?:load|play)$/,
  error:/^[\da-f]{8} [\x20-\x7e]{1,80}$/
}
// At most this many different error messages are kept per day. A flood of
// invented messages cannot grow the table past it.
const messages=400
const count=`INSERT INTO load_counts (day,device,gpu,kind,detail,n)
  SELECT ?1,?2,?3,?4,?5,1
  WHERE ?4!='error'
    OR (SELECT COUNT(*) FROM load_counts WHERE day=?1 AND kind='error')<${messages}
    OR EXISTS(SELECT 1 FROM load_counts WHERE day=?1 AND device=?2 AND gpu=?3 AND kind=?4 AND detail=?5)
  ON CONFLICT(day,device,gpu,kind,detail) DO UPDATE SET n=n+1`
const date=ms=>new Date(ms).toISOString().slice(0,10)
const day=86400000

function valid(p){
  return p?.version===1&&Object.keys(p).length===4&&devices.includes(p.device)&&families.includes(p.gpu)&&
    Array.isArray(p.events)&&p.events.length>0&&p.events.length<=6&&
    p.events.every(e=>Array.isArray(e)&&e.length===2&&Object.hasOwn(details,e[0])&&
      typeof e[1]==='string'&&details[e[0]].test(e[1]))
}

function reply(status){
  return new Response(null,{status,headers:{'Cache-Control':'no-store'}})
}

export async function vitals(request,db,now=Date.now(),chance=Math.random()){
  const size=Number(request.headers.get('Content-Length'))
  if(!db||request.method!=='POST'||request.headers.get('Origin')!==new URL(request.url).origin||
    request.headers.get('Content-Type')?.split(';')[0]!=='application/json'||
    !(size>0&&size<=1024))return reply(404)
  const p=await request.json().catch(()=>null)
  if(!valid(p))return reply(400)
  try{
    const today=date(now)
    const add=db.prepare(count)
    await db.batch(p.events.map(([kind,detail])=>add.bind(today,p.device,p.gpu,kind,detail)))
    // Keep 90 days. The table is small, so an occasional sweep is enough.
    if(chance<.01)await db.prepare('DELETE FROM load_counts WHERE day<?').bind(date(now-89*day)).run()
    return reply(204)
  }catch{
    return reply(503)
  }
}
