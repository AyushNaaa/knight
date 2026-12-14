// One small line on the summit before the leap: the best time on the board
// and who set it. It reads the board's last answer and asks for nothing, so
// it never holds up the start. It stays a few seconds, then fades, and comes
// back on the next arrival on the summit.
import { time, arrived } from './hud.js'
import { shown } from './board.js'

// Milliseconds on screen before it fades.
const hold = 4500

// The line's words from a board answer: the label, the time and the name.
export function summit(read,board=shown[0]) {
  const best = read?.boards?.[board]?.rows?.[0]
  const day = board === 'day'
  if (!best) return [day ? 'No times yet today' : 'No times yet','','']
  return [day ? 'Best today' : 'Record',time(best.time),best.name]
}

const style = `
.ink-today {
  --top:env(safe-area-inset-top,0px);
  position:fixed;
  z-index:1;
  top:calc(var(--top) + 4.5%);
  left:50%;
  transform:translateX(-50%) rotate(-.6deg);
  display:flex;
  align-items:baseline;
  gap:7px;
  max-width:calc(100% - 24px);
  padding:4px 11px 5px;
  white-space:nowrap;
  color:#ffedcf;
  background:#161328df;
  clip-path:polygon(0 8%,100% 0,98% 92%,2% 100%);
  font:500 14px/1.1 Barlow,sans-serif;
  pointer-events:none;
  user-select:none;
  -webkit-user-select:none;
}
.ink-today[hidden] {display:none}
/* Faded, it keeps its box, so nothing around it moves. */
.ink-today {transition:opacity .6s ease}
.ink-today.gone {opacity:0;visibility:hidden;transition:opacity .6s ease,visibility 0s .6s}
@media(prefers-reduced-motion:reduce){.ink-today,.ink-today.gone {transition:none}}
.ink-today .label {font:italic 800 14px/1 'Barlow Condensed',sans-serif;text-transform:uppercase;color:#ffbd75;letter-spacing:.03em}
.ink-today b {font:italic 800 17px/1 'Barlow Condensed',sans-serif;font-variant-numeric:tabular-nums}
.ink-today .name {overflow:hidden;text-overflow:ellipsis;white-space:pre;min-width:0}
/* Under the first-visit line when it shows, in its place when it does not. */
body:has(.ink-route .hint:not([hidden])) .ink-today {top:calc(var(--top) + 4.5% + 46px)}
body:has(.ink-controls.touch) .ink-today {top:calc(var(--top) + 70px)}
body:has(.ink-controls.touch):has(.ink-route .hint:not([hidden])) .ink-today {top:calc(var(--top) + 152px)}
`

export function summitLine(board) {
  let root, read, shown = false, seen, left = 0, last = 0

  function build() {
    root = document.createElement('div')
    root.className = 'ink-today'
    root.setAttribute('role','status')
    root.innerHTML = `<style>${style}</style><span class="label"></span><b></b><span class="name"></span>`
    root.hidden = true
    document.body.append(root)
  }

  // Set as text: a name is never markup.
  function fill() {
    read = board.latest
    const [label,best,name] = summit(read)
    root.querySelector('.label').textContent = label
    root.querySelector('b').textContent = best
    root.querySelector('.name').textContent = name
  }

  // Called every drawn frame; touches the page only when something changed.
  // The seconds count only while the line is up, from when it first shows:
  // a late answer from the board gets its full time, and a pause keeps the
  // rest for after it.
  function show(on) {
    on = on && !!board.latest && board.status !== 'none'
    if (!on && !shown) return
    if (!root) build()
    if (on && read !== board.latest) fill()
    const now = performance.now()
    if (on) {
      const at = arrived()
      if (at !== seen) {
        seen = at
        left = hold
        root.classList.remove('gone')
      } else if (shown && left > 0) {
        left -= Math.min(1000,now-last)
        if (left <= 0) root.classList.add('gone')
      }
    }
    last = now
    if (on !== shown) root.hidden = !(shown = on)
  }
  return {show}
}
