// A second address moves pages and files to the site's home, and still
// answers what an open game posts.
import assert from 'node:assert/strict'
import test from 'node:test'
import worker,{moved} from '../worker/index.js'

const home='https://home.example'
const ASSETS={async fetch(){return new Response('<!doctype html><title>game</title>',{headers:{'Content-Type':'text/html'}})}}
const send=(url,init={},env={})=>worker.fetch(new Request(url,init),{ASSETS,HOME:home,...env})

test('pages and files at another address move home, path and query kept',async()=>{
  for(const path of ['/','/?seed=4&t=1','/index.html','/favicon.ico','/share.jpg?v=abc','/assets/index-abc123.js','/missing?x=%20y']){
    for(const method of ['GET','HEAD']){
      const response=await send('https://old.example'+path,{method})
      assert.equal(response.status,301,method+' '+path)
      assert.equal(response.headers.get('location'),home+path,path)
      assert.equal(response.headers.get('cache-control'),'public,max-age=86400')
    }
  }
})

test('the home itself and a site without a home are served as before',async()=>{
  for(const response of [await send(home+'/'),await send('https://old.example/',{},{HOME:undefined})]){
    assert.equal(response.status,200)
    assert.equal(await response.text(),'<!doctype html><title>game</title>')
  }
  assert.equal(moved(new Request(home+'/?a=1'),home),null)
  assert.equal(moved(new Request('https://old.example/'),''),null)
})

test('what a game posts is answered where it arrives',async()=>{
  // Without a database each of these answers as the game expects, not with a move.
  const origin='https://old.example'
  const post=path=>send(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})
  assert.equal((await post('/play')).status,404)
  assert.equal((await post('/vitals')).status,404)
  assert.equal((await post('/race/start')).status,204)
  assert.equal((await send(origin+'/race/board?route=x')).status,204)
  // A scene block is only ever posted; a stray GET of one moves like any file.
  assert.equal((await send(origin+'/scene/0123456789abcdef-0',{method:'POST',headers:{Origin:origin}})).status,404)
  assert.equal((await send(origin+'/scene/0123456789abcdef-0')).status,301)
})
