import {Texture} from 'three'
import {load} from './load.js'
import {makeStage} from './render/index.js'
import {release} from './render/release.js'
import {city} from './world.js'
import {play,beat} from './game/play.js'
import {controls} from './game/controls.js'
import {createSound} from './sound.js'
import {suitSounds} from './sound/gear.js'
import {neo,loadProps} from './world/neo.js'
import {wilds} from './world/wilds.js'
import {study} from './study.js'
import {playStats} from './game/stats.js'
import {perf} from './perf.js'
import {graphics} from './graphics.js'
import {vitals} from './vitals.js'
import {leaderboard} from './game/routes/board.js'
import {racePanel} from './game/routes/panel.js'
import {summitLine} from './game/routes/today.js'

const canvas=document.getElementById('scene')
const screen=document.getElementById('dawn')
const dial=document.getElementById('dawn-progress')
const message=document.getElementById('dawn-message')
const params=new URLSearchParams(location.search)
const proof=__CAPTURE__&&params.has('proof')
// The capture target can also run the real loop and menus, to test them step by step.
const live=proof&&params.has('live')
let lost=false
const later=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()))
const gfx=graphics(params,proof),{low,quality}=gfx
const report=proof?null:vitals()

function progress(value){
  const v=Math.max(Number(dial.getAttribute('aria-valuenow')),Math.round(value*100))
  dial.setAttribute('aria-valuenow',v)
  dial.style.setProperty('--fraction',v/100)
}

function failed(reason,error){
  if(error)report?.error(error)
  report?.stage('failed')
  screen.classList.remove('ready')
  screen.classList.add('error')
  message.textContent=reason
  screen.querySelector('button').hidden=false
}

canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  if(lost)return
  lost=true
  report?.lost()
  // The scene's source data is released after upload, so it cannot be
  // restored in place. Reload, on the lighter tier.
  gfx.lost()
  failed('The graphics connection was lost. Try again with lighter graphics.')
})
// When the browser hands the context back, reload by itself once. A second
// loss in the same tab waits for the button.
canvas.addEventListener('webglcontextrestored',()=>{if(!gfx.recovering)location.reload()})
screen.querySelector('button').onclick=()=>location.reload()

function realtime(ctx,game){
  const sound=createSound()
  const suit=suitSounds(sound)
  // The suit's own moments get swing's accents: a burst and a rumble on
  // every jet, a smaller burst as the wings open.
  let lastJet=Infinity,lastGlide=false
  function gearMoments(a){
    if(a.jetAge<lastJet){
      ctx.flourish?.('burst',game.actor.root.position,1.15)
      ui.rumble?.(.35,.8,110)
    }
    if(a.glide&&!lastGlide)ctx.flourish?.('burst',game.actor.root.position,.55)
    lastJet=a.jetAge
    lastGlide=!!a.glide
  }
  // Sound and music are on by default. Browsers let them start on the first key or tap.
  for(const type of ['keydown','pointerdown','pointerup','touchend'])addEventListener(type,()=>{sound.start()},{capture:true})
  const stats=playStats()
  const {state,race}=game
  // A finished run goes on the board from its results card.
  const board=leaderboard()
  const today=summitLine(board)
  let card=0,tabbed=false
  const ui=controls(canvas,{
    sound,
    toggleNight(){state.night=!state.night;sync()},
    togglePause(){
      state.paused=!state.paused
      // Opening the menu is a moment to look for a board that was out of reach.
      if(state.paused){stats?.idle();board.retry()}
      // Closing the results card returns the city to free roam, with no
      // course until a restart.
      else{
        tabbed=false
        if(race.finished)race.roam()
      }
      sync()
    },
    quality(){gfx.cycle();sync()},
    toggleSound(){sound.toggle();sync()},
    toggleEffects(){sound.set('effects',!sound.effects);sync()},
    toggleMusic(){sound.set('music',!sound.music);sync()},
    board(){tabbed=false;panel.board('menu')},
    // Tab, from play or the pause menu: the leaderboard, and Tab again to leave it.
    leaderboard(){
      if(!board.available)return
      if(panel.showing){
        panel.back()
        if(tabbed)this.togglePause()
      }else{
        tabbed=!state.paused
        if(tabbed)this.togglePause()
        panel.board(race.finished?'results':'menu')
      }
    },
    // T, a tap on the race's arrow or a click of the right stick turns the
    // view to the sphere the race leads to.
    face(){if(!state.paused)game.lens.face()},
    // R always goes back to the summit. During a run or on its results
    // card that clears the race too, for a clean retry from the start.
    reset(){stats?.reset();game.summit();resume()}
  })
  // ?debug exposes the running game for scripted checks.
  if(params.has('debug'))globalThis.vanta={ctx,game,ui,sound,state}
  const panel=racePanel({host:ui.menu.raceCard,board,view:ui.menu.view,device:()=>ui.device})
  ui.menu.raceKeys=panel.navigate
  board.on(e=>{if(e.type==='status')sync()})
  board.probe()

  let prev=performance.now(),lastStep=prev,pending=0,refresh=false,resize=false,moved=false
  const pace=gfx.pace(ctx.renderer,()=>{resize=true})

  function fit(){
    const {clientWidth:w,clientHeight:h}=canvas
    ctx.resize(...pace.size(w,h))
    resize=refresh=false
  }

  function resume(){
    tabbed=false
    ui.reset()
    state.paused=false
    sync()
  }
  function sync(){
    ui.sync({...state,sound:sound.effects,music:sound.music,
      boundary:game.motor.action.boundary,quality:quality.mode,board:board.available})
    sound.update(game.listen())
    pending=0;lastStep=prev=performance.now()
    refresh=true
  }

  addEventListener('resize',()=>{resize=true})
  document.addEventListener('visibilitychange',()=>{
    lastStep=prev=performance.now()
    pending=0
    pace.reset()
  })
  fit()
  sync()
  function paint(now){
    if(lost)return
    requestAnimationFrame(paint)
    if(document.hidden)return
    // A queued callback may predate a reset or resume.
    now=Math.max(now,prev)
    const elapsed=(now-prev)*.001
    prev=now
    if((state.paused||!elapsed)&&!refresh&&!resize)return
    if(!state.paused)pending+=Math.min(elapsed,12*beat)
    // Rounded timestamps can alternate missed and double ticks at 60 Hz.
    // Within 1 ms of a tick, favour a regular cadence and carry the error.
    const span=(now-lastStep)*.001
    const expected=Math.max(1,Math.round(elapsed/beat))
    const regular=Math.abs(span-beat)<=.001||Math.abs(elapsed-expected*beat)<=.001
    const slack=regular?.001:0
    // Cap physics catch-up to avoid a spiral on slow devices. Apportion
    // the visible wall time across those ticks for actual playtime and FPS.
    const clock=Math.max(beat,Math.min(elapsed,3)/12)
    let n=0
    const began=perf.now()
    while(pending+1e-8+(n<expected?slack:-slack)>=beat&&n<12){
      const input=ui.read()
      if(!moved&&(input.x||input.y||input.jump||input.grip||input.dive)){
        moved=true
        report?.stage('input')
      }
      game.step(input,ui.look(beat))
      ui.feel?.(game.motor.action)
      if(sound.enabled)suit(game.motor.action)
      gearMoments(game.motor.action)
      stats?.step(input,ui.device,game.motor.action,game.challengeOn,game.finished,beat,clock)
      pending-=beat
      n++
      if(sound.enabled)sound.update(game.listen())
    }
    const {frame}=perf
    frame.step=perf.now()-began
    // Count new game frames. Fast displays may call paint several times per tick.
    if(n){
      stats?.painted()
      lastStep=now
    }
    for(let news;(news=race.poll());){
      if(news.type==='start')card=0
      else if(news.type==='pass'){
        sound.effect((bell,out)=>chime(bell,out,news.index,news.last))
        ui.rumble?.(news.last?.55:.2,news.last?.85:.5,news.last?140:65)
      }
      else if(news.type==='finish')card=game.t+.2
    }
    // The card comes up as the finish is crossed, once its flash has cleared.
    if(card&&!state.paused&&game.t>=card){
      card=0
      if(race.finished){
        state.paused=true
        stats?.idle()
        panel.results(race.result)
        sync()
      }
    }
    if(!n&&!refresh&&!resize)return
    if(resize)fit()
    refresh=false
    ui.sync({sound:sound.effects,music:sound.music,boundary:game.motor.action.boundary})
    const drawing=perf.now()
    game.render(n*beat,ui.hide)
    today.show(race.ready&&!state.paused&&!ui.hide)
    frame.render=perf.now()-drawing
    if(n){
      // The governor sees the wall time between drawn frames and how much
      // of it the main thread used. A new scale applies from the next frame.
      pace.frame(span,frame.step+frame.render,now)
    }
  }
  requestAnimationFrame(paint)
}

async function start(){
  progress(.018)
  // Materials can compile while their paintings and the actor download.
  // Keep the same texture objects when the decoded images arrive.
  const sky=new Texture(),art={east:new Texture(),flight:new Texture()}
  let downloaded=0,built=0,loadError
  const propsLoading=loadProps('./props.glb').catch(error=>{console.warn('Props unavailable',error);return null})
  const loading=load(n=>{
    downloaded=.2*n
    progress(built+downloaded)
  },low,{sundown:sky,...art}).then(scene=>{
    report?.stage('scene')
    return scene
  }).catch(error=>{loadError=error})
  async function checkpoint(){
    await later()
    if(loadError)throw loadError
  }
  await checkpoint()
  let mark=perf.span('boot')
  let ctx
  try{
    ctx=makeStage(canvas,{sky,art,low,quality})
  }finally{
    // Tally the visit with its GPU family, or with none when WebGL 2 is missing.
    report?.gpu(ctx?.renderer.getContext())
    report?.stage('page')
  }
  const w=canvas.clientWidth,h=canvas.clientHeight
  const factor=proof?1:gfx.nominal(w,h)
  ctx.resize(w*factor,h*factor)
  built=.06
  progress(built+downloaded)
  mark=perf.span('stage',mark)
  await checkpoint()
  await city(ctx,async n=>{
    built=.06+n*.60
    progress(built+downloaded)
    // The last checkpoint precedes source release and the shadow bake.
    if(n===1)await loading
    await checkpoint()
  })
  mark=perf.span('city',mark)
  report?.stage('world')
  const {asset}=await loading
  progress(.87);await later()
  mark=perf.now()
  const game=play(ctx,asset)
  const props=await propsLoading
  if(props){
    neo(ctx,game,props)
    wilds(ctx,game,props)
  }
  ctx.shapes.length=0
  if(!proof)game.summit()
  ctx.prime()
  release(ctx,game.actor.root)
  mark=perf.span('player',mark)
  // A linked shader can still stall the first turn when its geometry and
  // samplers reach the driver for the first time. Exercise the other sides
  // on a small buffer under the loading screen, without advancing the game.
  if(!proof){
    const {camera}=ctx, q=camera.quaternion.clone()
    const spot=camera.position.clone(),pivot=game.motor.position
    const yAxis=pivot.clone().set(0,1,0)
    const scale=Math.min(factor,320/Math.max(1,w,h))
    ctx.resize(w*scale,h*scale)
    for(const turn of [1,2,3]){
      const yaw=turn*Math.PI/2
      camera.position.copy(spot).sub(pivot).applyAxisAngle(yAxis,yaw).add(pivot)
      camera.quaternion.copy(q)
      camera.rotateOnWorldAxis(yAxis,yaw)
      game.render(0,true)
      progress(.93+.017*turn)
      await later()
    }
    camera.position.copy(spot)
    camera.quaternion.copy(q)
    ctx.resize(w*factor,h*factor)
    ctx.cut?.()
  }
  progress(.985);await later()
  game.render(0,proof)
  if(lost)return
  perf.span('first frames',mark)
  perf.span('ready')
  report?.stage('frame')
  progress(1)
  await later()
  if(proof){
    screen.hidden=true
    window.study=study(ctx,game)
    if(live){
      game.summit()
      realtime(ctx,game)
    }
  }else{
    screen.classList.add('ready')
    realtime(ctx,game)
  }
}

start().catch(error=>{
  console.error(error)
  if(lost)return
  failed(String(error).includes('WebGL')?
    'This scene needs a browser with WebGL 2 enabled.':'The scene could not load.',error)
})

// The cue for a checkpoint: a bright bell, a step up a five-note scale each time,
// and a rising chord at the last one. Played with the other sounds, through out.
const step=index=>12*Math.floor(index/5)+[0,2,4,7,9][index%5]
function chime(bell,out,index,last){
  const at=bell.currentTime, root=293.66, loud=last ? .55 : 1
  const notes=last ? [0,4,7,12].map((n,i)=>[root*2**((step(index)+n-12)/12),i*.07,.9]) : [[root*2**(step(index)/12),0,.5]]
  for(const [pitch,delay,length] of notes) for(const [type,ratio,level] of [['triangle',1,.2],['sine',2,.09],['sine',3.01,.04]]){
    const tone=bell.createOscillator(), gain=bell.createGain()
    tone.type=type; tone.frequency.value=pitch*ratio
    gain.gain.setValueAtTime(0,at+delay)
    gain.gain.linearRampToValueAtTime(level*loud,at+delay+.006)
    gain.gain.exponentialRampToValueAtTime(.0001,at+delay+length)
    tone.connect(gain).connect(out)
    tone.start(at+delay); tone.stop(at+delay+length+.05)
  }
}
