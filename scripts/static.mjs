// Serve a build from out/ as plain static files, the way GitHub Pages does.
// node scripts/static.mjs [--build build|test|capture] [--port 4173]
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {parseArgs} from 'node:util'

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.woff2':'font/woff2','.woff':'font/woff','.mp3':'audio/mpeg','.ico':'image/x-icon','.png':'image/png',
  '.jpg':'image/jpeg','.webp':'image/webp','.webmanifest':'application/manifest+json','.json':'application/json'}

const {values:{build,port}}=parseArgs({options:{build:{type:'string',default:'build'},port:{type:'string',default:'4173'}}})
const home=new URL('../out/'+build+'/',import.meta.url)
createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,'http://x')
  const file=new URL('.'+(pathname.endsWith('/')?pathname+'index.html':pathname),home)
  if(!file.href.startsWith(home.href)){res.writeHead(404);return res.end()}
  try{
    const data=await readFile(file)
    res.writeHead(200,{'Content-Type':types[extname(file.pathname)]||'application/octet-stream','Cache-Control':'no-store'})
    res.end(data)
  }catch{res.writeHead(404);res.end()}
}).listen(Number(port),'127.0.0.1',()=>console.log(`Serving out/${build} at http://127.0.0.1:${port}/`))
