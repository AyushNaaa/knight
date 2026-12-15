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
      <div class="instruments">
        <button data-do="map" aria-label="Open city map" aria-keyshortcuts="Tab"><canvas width="360" height="300"></canvas></button>
        <div class="telemetry"><b></b><span></span></div>
        <div class="reserve"><i></i></div>
      </div>
      <div class="readout"><b></b><span></span><small></small></div>
      <div class="cue">
        <div class="keys">
          <span>${key('WASD')} Move</span>
          <span>${key('E')} Grapple</span>
          <span>${key('Space')} Jump</span>
          <span>${key('Q')} Dive</span>
          <span>${key('X')} Glide</span>
          <span>${key('Z')} Jet</span>
          <span>${key('B')} Car</span>
          <span>${key('Tab')} Map</span>
          <span>${key('Esc')} Controls</span>
        </div>
        <div class="thumbs">Drag to look &middot; Tap pause for controls</div>
        <div class="gamepad">RT grapple &middot; X glide &middot; Y jet &middot; R3 car &middot; Menu controls</div>
      </div>
      <div class="pad">
        <div class="stick" aria-hidden="true">${ring}<i></i></div>
        ${touch('jump','Jump')}${touch('dive','Dive')}${touch('grip','Hold and drag to grapple')}${touch('glide','Hold to glide')}${touch('jet','Fire the jets')}${touch('car','Summon or exit car')}
      </div>
      <button class="pause" type="button" data-do="togglePause" aria-label="Pause and show controls"
              aria-keyshortcuts="P Escape" aria-haspopup="dialog">${ring}${icon('pause')}</button>
      <output></output>
    </div>
    <dialog aria-labelledby="pause-title">
      <article>
        <header>
          <div><small>Knight &nbsp; / &nbsp; 01</small><h2 id="pause-title">Paused</h2></div>
          ${config('resume','Resume','play','Esc')}
        </header>
        <div class="guide">
          <dl class="keys">
            ${control('Move / Jump',key('WASD')+' / '+key('Space'))}
            ${control('Walk / Sprint','Hold '+key('C')+' / '+key('Shift'))}
            ${control('Grapple / Dive','Hold '+key('E')+' / '+key('Q'))}
            ${control('Pull / Corner',key('Space')+' in air / '+key('E')+' + '+key('A')+key('D'))}
            ${control('Glide / Jets','Hold '+key('X')+' / '+key('Z'))}
            ${control('Look','Click, drag or arrows')}
            ${control('Summon / Exit',key('B'))}
            ${control('Zoom','Scroll wheel')}
          </dl>
          <dl class="thumbs">
            ${control('Walk / Run','Push left stick farther')}
            ${control('Jump / Dive',icon('jump')+' / '+icon('dive'))}
            ${control('Grapple','Hold '+icon('grip')+' + drag to aim')}
            ${control('Pull / Corner',icon('jump')+' in air / flick '+icon('grip'))}
            ${control('Glide / Jets','Hold '+icon('glide')+' / tap '+icon('jet'))}
            ${control('Look','Drag on the right')}
            ${control('Summon / Exit',icon('car'))}
            ${control('Zoom','Pinch above the sticks')}
          </dl>
          <dl class="gamepad">
            ${control('Move / Run','Left stick / '+key('LT'))}
            ${control('Jump / Dive',key('A')+' / '+key('B'))}
            ${control('Grapple','Hold '+key('RT'))}
            ${control('Pull / Corner',key('A')+' in air / '+key('RT')+' + stick')}
            ${control('Glide / Jets','Hold '+key('X')+' / '+key('Y'))}
            ${control('Look','Right stick')}
            ${control('Summon / Exit','Click right stick')}
            ${control('Zoom',key('LB')+' / '+key('RB'))}
            ${control('Choose / Back','D-pad · '+key('A')+' / '+key('B'))}
          </dl>
          <p>Aim high to reel onto a roof. Hold glide as you arrive to vault past it. Dive to build speed, then look up to climb.</p>
          <p class="keys">Click to capture the mouse. Right button glides, left fires a jet. Drive with WASD, brake with Space and eject with X + B.</p>
          <p class="thumbs">Use the stick to drive. Hold jump to brake. Hold glide and tap car to eject. Tap the minimap to navigate.</p>
          <p class="gamepad">Steer and drive with the left stick. Hold A to brake. Eject with X + R3.</p>
        </div>
        <div class="options">
          ${config('map','City map','map','Tab')}
          ${config('toggleEffects','Sound on','sound')}
          ${config('toggleMusic','Music on','music')}
          ${config('toggleRain','Rain on','rain')}
          ${config('reset','Restart','reset','R')}
          ${config('quality','Auto graphics','gauge')}
          ${config('fullscreen','Fullscreen','full')}
        </div>
        ${__SIGNUP__ ? '<div class="news"></div>' : ''}
        ${credit}
      </article>
      <article class="chart" hidden>
        <header><div><small>Knight &nbsp; / &nbsp; 02</small><h2 id="chart-title">City map</h2></div>${config('map','Back','exit','Tab')}</header>
        <canvas width="1440" height="980" aria-label="City plan, north up. Select a destination to set a waypoint."></canvas>
        <footer><div><span aria-live="polite"></span><div class="keys">Arrows cycle landmarks &middot; Delete clears pin</div><div class="gamepad">D-pad cycles landmarks &middot; X clears pin</div></div><button type="button" class="clear" hidden>Clear pin</button></footer>
      </article>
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
  const pauseCard = get('article'), chart = get('article.chart')
  // Get Updates, under the options, in a build that has it. Once the
  // address is on the list it says so instead.
  const signup = __SIGNUP__ ? form('menu') : null
  if (signup) get('.news').append(signup.node)
  full.hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled)
  const options = [...get('.options').children].filter(b=>!b.hidden)
  if (options.length%2) options[0].classList.add('wide')
  function view() {
    chart.hidden = !state.map
    pauseCard.hidden = !!state.map
    menu.setAttribute('aria-labelledby',state.map?'chart-title':'pause-title')
    if (menu.open) (state.map ? chart : pauseCard).querySelector('button').focus()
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
    if (chart.hidden === state.map) view()
    if (menu.open !== state.paused) {
      if (state.paused) menu.showModal()
      else {
        menu.close()
        if (root.contains(document.activeElement)) document.activeElement.blur()
      }
    }
    if (state.paused) signup?.paint()
    const {sound,music} = state
    option('toggleEffects',sound,sound?'Sound on':'Sound off',sound?'sound':'muted')
    option('toggleMusic',music,music?'Music on':'Music off',music?'music':'quiet')
    option('toggleRain',state.rain,state.rain?'Rain on':'Rain off',state.rain?'rain':'dry')
    // Auto picks the level from frame times. High and Low hold it.
    grade.textContent = state.quality[0].toUpperCase()+state.quality.slice(1)+' graphics'
    if (fade && (state.boundary || state.paused || state.hide)) {
      clearTimeout(fade)
      fade = null
    }
    if (!fade) notice()
    // Announce changes made outside the pause menu.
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
    const panel = state.map ? chart : pauseCard
    const buttons = [...panel.querySelectorAll('button:not([hidden])')].filter(b=>!b.closest('[hidden]'))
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
  return {pad, update, fullscreen, activity, stick, aim, press, navigate, unplug, dispose, root, chart,
    get device(){return mode==='controller'?'gamepad':mode==='touch'?'touch':'keyboard'}}
}
