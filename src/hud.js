// Heads-up display: speed, altitude, jet charges, style chain and callouts,
// the race clock, and the start / pause cards.

const el = (tag, cls, parent, html = '') => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  parent?.appendChild(e)
  return e
}

export const CONTROLS = [
  ['Move', 'W A S D', 'Left stick'],
  ['Look', 'Mouse (click to capture)', 'Right stick'],
  ['Swing line', 'Hold E or Left mouse', 'Hold RT'],
  ['Jump / line zip in mid-air', 'Space', 'A'],
  ['Sprint, glide in mid-air', 'Hold Shift', 'Hold LT'],
  ['Dive', 'Hold Q or Ctrl', 'Hold B'],
  ['Jet boost', 'F or Right mouse', 'X'],
  ['Night Run race', 'T', 'Y'],
  ['Restart on the tower', 'R', 'View'],
  ['Mute / pause / hide HUD', 'M / Esc / H', 'Menu']
]

export function createHud(root) {
  root.innerHTML = ''
  const hud = el('div', 'hud', root)
  const reticle = el('div', 'reticle', hud)
  const speed = el('div', 'speed', hud, '<b>0</b><span>KM/H</span><i></i><em>ALT 0 M</em>')
  const speedNum = speed.querySelector('b'), speedBar = speed.querySelector('i'), alt = speed.querySelector('em')
  const right = el('div', 'kit', hud)
  const jets = el('div', 'jets', right, '<span>JET</span><u></u><u></u>')
  const pips = [...jets.querySelectorAll('u')]
  const style = el('div', 'style', right, '<span>STYLE</span><b>0</b><em>x1</em><i><s></s></i>')
  const styleNum = style.querySelector('b'), styleMul = style.querySelector('em'), styleBar = style.querySelector('s')
  const calls = el('div', 'calls', hud)
  const race = el('div', 'race', hud, '<b>00:00.00</b><span></span>')
  const raceTime = race.querySelector('b'), raceInfo = race.querySelector('span')
  const tip = el('div', 'tip', hud)
  const shards = el('div', 'shards', hud, '<span>SHARDS</span><b>0</b>')
  const shardNum = shards.querySelector('b')

  const card = el('div', 'card', root)
  const rows = CONTROLS.map(([a, k, p]) => `<tr><td>${a}</td><td><kbd>${k}</kbd></td><td class="pad">${p}</td></tr>`).join('')
  card.innerHTML = `
    <div class="brand">VANTA</div>
    <div class="tag">NEO CITY // AFTER DARK</div>
    <p class="lede">Swing the canyons, glide the smog, burn the jets. Chain clean releases to build your style.</p>
    <table>${rows}</table>
    <div class="settings">
      <label>Look speed <input type="range" name="sens" min="0.3" max="2.5" step="0.05"></label>
      <label><input type="checkbox" name="invert"> Invert look</label>
      <label>Graphics <select name="quality"><option value="auto">Auto</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
      <label><input type="checkbox" name="music"> Music</label>
    </div>
    <button type="button" class="go">Click to play</button>
    <p class="fine">Best with a mouse or a gamepad. An original homage to neo-noir animation; movement physics adapted from the MIT-licensed <a href="https://github.com/earthtojake/swing" target="_blank" rel="noopener">swing</a>.</p>`
  const go = card.querySelector('.go')
  // Settings, remembered in the browser.
  const defaults = { sens: 1, invert: false, quality: 'auto', music: true }
  let settings = { ...defaults }
  try { settings = { ...defaults, ...JSON.parse(localStorage.getItem('vanta.settings') || '{}') } } catch {}
  const listeners = []
  const form = card.querySelector('.settings')
  for (const el of form.querySelectorAll('input, select')) {
    const name = el.name
    if (el.type === 'checkbox') el.checked = !!settings[name]
    else el.value = settings[name]
    el.addEventListener('input', () => {
      settings[name] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value
      try { localStorage.setItem('vanta.settings', JSON.stringify(settings)) } catch {}
      for (const fn of listeners) fn(name, settings[name], settings)
    })
  }

  let shown = []
  function call(text, kind = '') {
    const c = el('div', 'call ' + kind, calls, text)
    shown.push(c)
    setTimeout(() => c.classList.add('out'), 1100)
    setTimeout(() => { c.remove(); shown = shown.filter(x => x !== c) }, 1600)
    while (shown.length > 3) shown.shift().remove()
  }

  let tipTimer = 0
  function hint(text, seconds = 4) {
    tip.textContent = text
    tip.classList.toggle('on', !!text)
    clearTimeout(tipTimer)
    if (text) tipTimer = setTimeout(() => tip.classList.remove('on'), seconds * 1000)
  }

  const fmt = s => {
    const m = Math.floor(s / 60), r = s - m * 60
    return String(m).padStart(2, '0') + ':' + r.toFixed(2).padStart(5, '0')
  }

  return {
    card, go, call, hint, fmt,
    get settings() { return settings },
    onSetting(fn) { listeners.push(fn); fn(null, null, settings) },
    update({ kmh, altitude, boosts, boostMax, score, mult, chain, locked }) {
      speedNum.textContent = Math.round(kmh)
      speedBar.style.transform = `scaleX(${Math.min(1, kmh / 360)})`
      alt.textContent = 'ALT ' + Math.round(altitude) + ' M'
      pips.forEach((p, i) => p.classList.toggle('on', i < boosts))
      styleNum.textContent = Math.round(score).toLocaleString()
      styleMul.textContent = 'x' + mult
      styleBar.style.transform = `scaleX(${chain})`
      reticle.classList.toggle('on', locked)
    },
    race(on, time = 0, info = '') {
      race.classList.toggle('on', on)
      if (on) { raceTime.textContent = fmt(time); raceInfo.textContent = info }
    },
    shards(n, total) { shardNum.textContent = `${n} / ${total}` },
    showCard(on, paused = false) {
      card.classList.toggle('on', on)
      const tap = document.body.classList.contains('touch')
      go.textContent = paused ? 'Resume' : tap ? 'Tap to play' : 'Click to play'
    },
    hide(on) { hud.classList.toggle('hidden', on) }
  }
}
