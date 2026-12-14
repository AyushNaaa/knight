import './controls.css'
import { icon, ring, credit } from './ink.js'
import { form } from '../signup.js'

const key = text => '<kbd>'+text+'</kbd>'
const control = (name, keys) => '<dt>'+name+'</dt><dd>'+keys+'</dd>'
const config = (action, label, glyph, code='') => `
  <button data-do="${action}" type="button"${code ? ` aria-keyshortcuts="${code === 'Esc'?'Escape':code}"` : ''}>
    ${icon(glyph)}<span>${label}</span>${code ? key(code) : ''}
  </button>`
const touch = (role, label) => `
  <button data-hold="${role}" type="button" aria-label="${label}">
    ${ring}${icon(role)}
  </button>`

function markup() {
  return `
    <div class="play">
      <div class="cue">
        <div class="keys">
          <span>${key('WASD')} Move</span>
          <span>${key('Shift')} Sprint</span>
          <span>${key('E')} Hold to swing</span>
          <span>${key('Space')} Jump</span>
          <span>${key('Q')} Dive</span>
          <span>${key('X')} Glide</span>
          <span>${key('Z')} Jets</span>
          <span>${key('Click')} <i>or drag</i> to look</span>
          <span class="summit-key">${key('R')} Restart</span>
          <span>${key('Esc')} Controls</span>
        </div>
        <div class="thumbs">Hold ${icon('grip')} to swing<span> · Drag to aim</span> · ${icon('pause')} for Restart</div>
        <div class="gamepad">
          <span>${key('A')} Jump</span>
          <span>${key('RT')} Hold to swing</span>
          <span>${key('X')} Glide</span>
          <span>${key('Y')} Jets</span>
          <span>${key('Menu')} <i>Controls &amp;</i> Restart</span>
        </div>
      </div>
      <div class="pad">
        <div class="stick" aria-hidden="true">${ring}<i></i></div>
        ${touch('jump','Jump')}${touch('dive','Dive')}${touch('grip','Hold and drag to swing')}${touch('glide','Hold to glide')}${touch('jet','Fire the jets')}
      </div>
      <button class="pause" type="button" data-do="togglePause" aria-label="Pause and show controls"
              aria-keyshortcuts="P Escape" aria-haspopup="dialog">${ring}${icon('pause')}</button>
      <button class="race-chip" type="button" data-do="reset" aria-label="Restart on the summit">${ring}${icon('flag')}</button>
      <output></output>
    </div>
    <dialog aria-labelledby="pause-title">
      <article>
        <header>
          <h2 id="pause-title">Paused</h2>
          ${config('resume','Resume','play','Esc')}
        </header>
        <div class="guide">
          <dl class="keys">
            ${control('Move / Jump',key('WASD')+' / '+key('Space'))}
            ${control('Walk / Sprint','Hold '+key('C')+' / '+key('Shift'))}
            ${control('Swing / Dive','Hold '+key('E')+' / '+key('Q'))}
            ${control('Zip / Corner',key('Space')+' in air / '+key('E')+' + '+key('A')+key('D'))}
            ${control('Glide / Jets','Hold '+key('X')+' / '+key('Z'))}
            ${control('Look','Click, drag or arrows')}
            ${control('Face sphere',key('F'))}
            ${control('Zoom','Scroll wheel')}
          </dl>
          <dl class="thumbs">
            ${control('Walk / Run','Push left stick farther')}
            ${control('Jump / Dive',icon('jump')+' / '+icon('dive'))}
            ${control('Swing','Hold '+icon('grip')+' + drag to aim')}
            ${control('Zip / Corner',icon('jump')+' in air / flick '+icon('grip'))}
            ${control('Look','Drag on the right')}
            ${control('Face sphere','Tap the arrow')}
            ${control('Zoom','Pinch above the sticks')}
          </dl>
          <dl class="gamepad">
            ${control('Move / Run','Left stick / '+key('LT'))}
            ${control('Jump / Dive',key('A')+' / '+key('B'))}
            ${control('Swing','Hold '+key('RT'))}
            ${control('Zip / Corner',key('A')+' in air / '+key('RT')+' + stick')}
            ${control('Glide / Jets','Hold '+key('X')+' / '+key('Y'))}
            ${control('Look','Right stick')}
            ${control('Face sphere','Click right stick')}
            ${control('Zoom',key('LB')+' / '+key('RB'))}
            ${control('Choose / Back','D-pad · '+key('A')+' / '+key('B'))}
          </dl>
          <p>Move into walls to climb. Release on the upswing to soar.<br>Wings and jets: also the right and left mouse buttons once the mouse is captured.</p>
        </div>
        <div class="options">
          ${config('board','Leaderboard','trophy','Tab')}
          ${config('toggleEffects','Sound on','sound')}
          ${config('toggleMusic','Music on','music')}
          ${config('toggleNight','Sunset','sun')}
          ${config('reset','Restart','reset','R')}
          ${config('quality','Auto graphics','gauge')}
          ${config('fullscreen','Fullscreen','full')}
        </div>
        ${__SIGNUP__ ? '<div class="news"></div>' : ''}
        ${credit}
      </article>
      <article class="race" tabindex="-1" hidden></article>
    </dialog>`
}

export function overlay(on, state, invoke) {
  const root = document.createElement('div')
  root.className = 'ink-controls'
  root.innerHTML = markup()
  const get = query => root.querySelector(query)
  const menu = get('dialog'), pad = get('.pad'), cue = get('.cue')
  const output = get('output'), base = get('.stick'), knob = get('.stick i')
  const swing = get('[data-hold="grip"] svg:last-child')
  const full = get('[data-do="fullscreen"]')
  const initial = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
  let mode = initial
  let lastSound = state.sound || state.music, hidden = state.hide, fade, summit = false, shown = false
  const notice = () => {
    output.textContent = state.boundary ? 'City limit · Turn back' : ''
  }
  root.classList.add(mode)
  document.body.append(root)

  function option(name, on, label, glyph) {
    const button = get('[data-do="'+name+'"]')
    if (button.getAttribute('aria-pressed') === String(on)) return
    button.setAttribute('aria-pressed',String(on))
    button.querySelector('span').textContent = label
    button.querySelector('svg').outerHTML = icon(glyph)
  }

  function showFull() {
    const active = !!(document.fullscreenElement || document.webkitFullscreenElement)
    option('fullscreen',active,active?'Windowed':'Fullscreen',active?'exit':'full')
  }
  const grade = get('[data-do="quality"] span')
  const leaders = get('[data-do="board"]')
  const pauseCard = get('article'), raceCard = get('article.race')
  // Get Updates, under the options, in a build that has it. Once the
  // address is on the list it says so instead.
  const signup = __SIGNUP__ ? form('menu') : null
  if (signup) get('.news').append(signup.node)
  let raceKeys = null
  full.hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled)
  // The leaderboard, when there is one, leads the options across the full
  // width. Whichever option is left alone on a row below takes it too.
  function arrange() {
    leaders.hidden = !state.board
    leaders.classList.add('wide')
    const rest = [...get('.options').children].filter(b=>!b.hidden && b !== leaders)
    rest.forEach((b,i)=>b.classList.toggle('wide',i === rest.length-1 && rest.length%2 === 1))
  }
  arrange()
  // The dialog shows the pause card, or the race's results and leaderboard.
  function view(name) {
    raceCard.hidden = name !== 'race'
    pauseCard.hidden = !raceCard.hidden
    if (name === 'menu' && menu.open) leaders.focus()
  }
  on(document,'fullscreenchange',showFull)
  on(document,'webkitfullscreenchange',showFull)
  showFull()

  async function fullscreen() {
    if (full.hidden) return
    const doc = document, page = doc.documentElement
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc)
      } else {
        await (page.requestFullscreen || page.webkitRequestFullscreen).call(page)
      }
    } catch { showFull() }
  }
  on(root,'click',e=>{
    if (e.target === menu) invoke('togglePause')
    else {
      const action = e.target.closest('[data-do]')?.dataset.do
      if (action) invoke(action,e)
    }
  })
  on(menu,'cancel',e=>{
    e.preventDefault()
    invoke('togglePause',e)
  })
  function update() {
    get('.play').hidden = state.hide || state.paused
    if (summit !== state.summit) {
      summit = state.summit
      if (summit && !shown && !state.hide && !state.paused) {
        cue.hidden = false
        cue.classList.remove('done')
        shown = true
      }
    }
    if (state.hide || state.paused) cue.hidden = true
    else if (hidden) {
      cue.hidden = false
      cue.classList.remove('done')
    }
    hidden = state.hide
    if (menu.open !== state.paused) {
      if (state.paused) menu.showModal()
      else {
        menu.close()
        if (root.contains(document.activeElement)) document.activeElement.blur()
        view('menu')
      }
    }
    if (leaders.hidden === state.board) arrange()
    if (state.paused) signup?.paint()
    const {sound,music,night} = state
    option('toggleEffects',sound,sound?'Sound on':'Sound off',sound?'sound':'muted')
    option('toggleMusic',music,music?'Music on':'Music off',music?'music':'quiet')
    option('toggleNight',night,night?'Neon night':'Sunset',night?'moon':'sun')
    // Auto picks the level from frame times. High and Low hold it.
    grade.textContent = state.quality[0].toUpperCase()+state.quality.slice(1)+' graphics'
    if (fade && (state.boundary || state.paused || state.hide)) {
      clearTimeout(fade)
      fade = null
    }
    if (!fade) notice()
    // M switches sound and music together.
    if (lastSound !== (sound || music)) {
      lastSound = sound || music
      if (!state.paused && !state.hide && !state.boundary) {
        cue.hidden = true
        output.textContent = lastSound?'Sound on':'Sound off'
        clearTimeout(fade)
        fade = setTimeout(()=>{ fade=null; notice() },1300)
      }
    }
  }
  function activity(device) {
    if (mode !== device) {
      if (mode === 'touch' && pad.querySelector('.down,.moving')) return
      root.classList.replace(mode,device)
      mode = device
      if (mode === 'controller' && !state.paused && !state.hide) {
        cue.hidden = false
        cue.classList.remove('done')
      }
    }
    if (mode !== 'controller') cue.classList.add('done')
  }
  function unplug() {
    if (mode === 'controller') activity(initial)
  }
  function navigate(step) {
    if (!raceCard.hidden) return raceKeys?.(step)
    const buttons = [...pauseCard.querySelectorAll('button:not([hidden])')].filter(b=>!b.closest('[hidden]'))
    const i = Math.max(0,buttons.indexOf(document.activeElement))
    if (!step) return buttons[i].click()
    if (Math.abs(step) === 1) {
      buttons[(i+step+buttons.length)%buttons.length].focus()
      return
    }
    // Follow the visible rows, whichever options this browser shows.
    const rows = [[buttons[0]]]
    for (const button of buttons.slice(1)) {
      if (rows.length === 1 || rows.at(-1)[0].offsetTop !== button.offsetTop) rows.push([])
      rows.at(-1).push(button)
    }
    const row = rows.findIndex(r=>r.includes(buttons[i]))
    const column = rows[row].indexOf(buttons[i])
    const next = rows[(row+Math.sign(step)+rows.length)%rows.length]
    const target = next[column] || next[0]
    target.focus()
  }
  function stick(x,y,dx,dy,run) {
    if (x === undefined) {
      base.classList.remove('moving','run')
      base.style.transform = knob.style.transform = ''
      return
    }
    base.classList.add('moving')
    base.classList.toggle('run',run)
    base.style.transform = 'translate('+x+'px,'+y+'px)'
    knob.style.transform = 'translate('+dx+'px,'+dy+'px)'
  }
  function aim(x,y) {
    swing.style.transform = 'translate('+x*16+'px,'+y*16+'px)'
  }
  function press(role, pressed) {
    get('[data-hold="'+role+'"]').classList.toggle('down',pressed)
  }
  function dispose() {
    clearTimeout(fade)
    if (menu.open) menu.close()
    root.remove()
  }
  update()
  return {pad, update, fullscreen, activity, stick, aim, press, navigate, unplug, dispose, view,
    raceCard, set raceKeys(fn){raceKeys=fn},
    get device(){return mode==='controller'?'gamepad':mode==='touch'?'touch':'keyboard'}}
}
