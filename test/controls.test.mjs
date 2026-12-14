import test from 'node:test'
import assert from 'node:assert/strict'
import {gamepad} from '../src/game/input/gamepad.js'
import {navigation} from '../src/game/navigation.js'
import {landmarks} from '../src/world/atlas.js'

function replace(t,key,value){
  const prior=Object.getOwnPropertyDescriptor(globalThis,key)
  Object.defineProperty(globalThis,key,{value,configurable:true})
  t.after(()=>{
    if(prior)Object.defineProperty(globalThis,key,prior)
    else delete globalThis[key]
  })
}

test('a pad used during loading can drive, eject and pin landmarks without leaking menu inputs',t=>{
  const events={},calls=[],held={}
  const g={mapping:'standard',connected:true,index:1,axes:[0,0,0,0],buttons:[]}
  const pending=new Set()
  replace(t,'window',{})
  replace(t,'navigator',{getGamepads:()=>[null,g]})
  replace(t,'document',{hasFocus:()=>true})
  replace(t,'requestAnimationFrame',fn=>{
    const callback=()=>fn()
    pending.add(callback)
    return callback
  })
  replace(t,'cancelAnimationFrame',fn=>pending.delete(fn))
  function press(...buttons){
    g.buttons=[]
    for(const i of buttons)g.buttons[i]={pressed:true}
    assert.equal(pending.size,1)
    const [callback]=pending
    pending.delete(callback)
    callback()
  }
  for(const key of ['car','grip','jump','glide','jet','dive']){
    held[key]={set(source,value){assert.equal(source,'pad');this.active=!!value}}
  }
  const state={paused:false,map:false}
  const ui={activity(){},unplug(){},waypoint:step=>calls.push(step),navigate:step=>calls.push(['menu',step])}
  const pad=gamepad((_,event,fn)=>events[event]=fn,state,held,ui,name=>calls.push(name))
  press(11)
  assert.ok(held.car.active)
  events.gamepadconnected({gamepad:g})
  press(2,11)
  assert.ok(held.car.active&&held.glide.active)
  press()
  state.paused=true
  press(13)
  state.map=true
  press(15)
  press(15)
  press(14)
  press(2)
  assert.equal(held.glide.active,false)
  press(1)
  assert.deepEqual(calls,[['menu',2],1,-1,0,'togglePause'])
  state.paused=state.map=false
  pad.reset()
  press(1)
  assert.equal(held.dive.active,false)
  press()
  press(1)
  assert.ok(held.dive.active)
  events.gamepaddisconnected({gamepad:g})
  assert.equal(pending.size,0)
  assert.equal(held.dive.active,false)
})

test('map pins wrap through the full atlas in either direction and can be cleared',t=>{
  const noop=()=>{}
  const canvas={width:1440,height:980,addEventListener:noop}
  canvas.getContext=()=>new Proxy({canvas},{get:(o,key)=>o[key]??noop})
  replace(t,'document',{createElement:()=>canvas})
  const info={},clear={addEventListener:noop}
  const menu={
    root:{querySelector:()=>canvas},
    chart:{querySelector:key=>({'footer span':info,'.clear':clear,canvas})[key]}
  }
  navigation(menu,{motor:{position:{x:0,z:0},yaw:0},car:{},state:{map:true}},[])
  for(const spot of [...landmarks,landmarks[0]]){
    menu.waypoint(1)
    assert.ok(info.textContent.startsWith(spot.name))
    assert.equal(clear.hidden,false)
  }
  menu.waypoint(0)
  assert.equal(clear.hidden,true)
  menu.waypoint(-1)
  assert.ok(info.textContent.startsWith(landmarks.at(-1).name))
})
