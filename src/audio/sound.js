// Everything is synthesized at runtime with WebAudio: no samples.
// Wind and wings follow the motor; a darksynth loop follows the chase.

const BPM = 108
const STEP = 60 / BPM / 4

// A minor, dark: i - VI - iv - V
const CHORDS = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [50, 53, 57], // Dm
  [52, 56, 59]  // E
]
const BASS = [33, 33, 45, 33, 33, 33, 43, 45, 29, 29, 41, 29, 29, 29, 40, 41, 26, 26, 38, 26, 26, 26, 36, 38, 28, 28, 40, 28, 28, 32, 35, 40]
const ARP = [0, 1, 2, 1, 2, 0, 1, 2]
const hz = m => 440 * Math.pow(2, (m - 69) / 12)

export function createSound() {
  let ctx = null, master, music, sfx, comp, noiseBuf, enabled = true, started = false, musicOn = true
  let windNode, windFilter, windGain, rumbleGain, wingGain, wingLfoGain, cityGain, sirenTimer = 0
  let intensity = 0, targetIntensity = 0, nextTime = 0, step = 0, timer = null
  const layers = {}
  try { enabled = localStorage.getItem('vanta.muted') !== '1' } catch {}

  function init() {
    if (ctx) return
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = new AC()
    comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2
    master = ctx.createGain(); master.gain.value = enabled ? .9 : 0
    master.connect(comp).connect(ctx.destination)
    music = ctx.createGain(); music.gain.value = musicOn ? .5 : 0; music.connect(master)
    sfx = ctx.createGain(); sfx.gain.value = .9; sfx.connect(master)
    // Two seconds of white noise, reused everywhere.
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // A tape-ish echo for the music and the sirens.
    const echo = ctx.createDelay(1.5), fb = ctx.createGain(), wet = ctx.createGain(), tone = ctx.createBiquadFilter()
    echo.delayTime.value = STEP * 3; fb.gain.value = .32; wet.gain.value = .28; tone.type = 'lowpass'; tone.frequency.value = 2600
    echo.connect(tone).connect(fb).connect(echo); tone.connect(wet).connect(master)
    layers.echo = echo
    // Wind: band-passed noise that opens with speed, plus a low rumble.
    windNode = loopNoise()
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.Q.value = .7; windFilter.frequency.value = 400
    windGain = ctx.createGain(); windGain.gain.value = 0
    windNode.connect(windFilter).connect(windGain).connect(sfx)
    const rumble = loopNoise(), low = ctx.createBiquadFilter()
    low.type = 'lowpass'; low.frequency.value = 90
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0
    rumble.connect(low).connect(rumbleGain).connect(sfx)
    // Wings: a flutter, noise chopped by an LFO.
    const wing = loopNoise(), wf = ctx.createBiquadFilter()
    wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 1.2
    wingGain = ctx.createGain(); wingGain.gain.value = 0
    const lfo = ctx.createOscillator(); lfo.frequency.value = 19
    wingLfoGain = ctx.createGain(); wingLfoGain.gain.value = 0
    const flutter = ctx.createGain(); flutter.gain.value = .5
    lfo.connect(wingLfoGain).connect(flutter.gain)
    wing.connect(wf).connect(flutter).connect(wingGain).connect(sfx)
    lfo.start()
    // The city: a brown-noise traffic bed far below.
    const city = loopNoise(), cf = ctx.createBiquadFilter()
    cf.type = 'lowpass'; cf.frequency.value = 220
    cityGain = ctx.createGain(); cityGain.gain.value = .0
    city.connect(cf).connect(cityGain).connect(sfx)
    // Music buses.
    for (const name of ['drums', 'bass', 'pad', 'arp']) {
      layers[name] = ctx.createGain()
      layers[name].gain.value = 0
      layers[name].connect(music)
    }
    layers.pad.gain.value = .5
    layers.bass.gain.value = .5
    layers.arp.connect(echo)
  }

  function loopNoise() {
    const s = ctx.createBufferSource()
    s.buffer = noiseBuf; s.loop = true
    s.loopStart = Math.random(); s.start(0, Math.random() * 2)
    return s
  }

  function burst(time, dur, { type = 'bandpass', f0 = 1000, f1 = f0, q = 1, gain = .5, out = sfx, attack = .002 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(f0, time); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), time + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(gain, time + attack)
    g.gain.exponentialRampToValueAtTime(.0001, time + dur)
    s.connect(f).connect(g).connect(out)
    s.start(time, Math.random() * 1.5); s.stop(time + dur + .05)
  }

  function tone(time, dur, { type = 'sine', f0 = 440, f1 = f0, gain = .3, out = sfx, attack = .003, detune = 0 } = {}) {
    const o = ctx.createOscillator(); o.type = type; o.detune.value = detune
    o.frequency.setValueAtTime(f0, time); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), time + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(gain, time + attack)
    g.gain.exponentialRampToValueAtTime(.0001, time + dur)
    o.connect(g).connect(out)
    o.start(time); o.stop(time + dur + .05)
  }

  // --- music -------------------------------------------------------------------
  function schedule() {
    while (nextTime < ctx.currentTime + .12) {
      const bar = Math.floor(step / 16) % 8
      const s = step % 16
      const t = nextTime
      const chord = CHORDS[Math.floor(bar / 2) % 4]
      // Drums.
      if (s % 8 === 0 || (s === 10 && bar % 2)) {
        tone(t, .32, { f0: 120, f1: 38, gain: .9, out: layers.drums })
        burst(t, .03, { type: 'highpass', f0: 3000, gain: .15, out: layers.drums })
      }
      if (s === 4 || s === 12) {
        burst(t, .2, { type: 'bandpass', f0: 1800, f1: 900, q: .6, gain: .5, out: layers.drums })
        tone(t, .12, { type: 'triangle', f0: 220, f1: 140, gain: .25, out: layers.drums })
      }
      if (s % 2 === 0) burst(t, s % 4 === 2 ? .07 : .03, { type: 'highpass', f0: 8000, gain: s % 4 === 2 ? .12 : .07, out: layers.drums })
      // Bass: sawtooth through a plucked filter.
      const note = BASS[(bar % 4) * 8 + Math.floor(s / 2)]
      if (s % 2 === 0) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(note)
        const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = hz(note) / 2
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6
        f.frequency.setValueAtTime(1400 + 900 * intensity, t); f.frequency.exponentialRampToValueAtTime(140, t + STEP * 1.8)
        const g = ctx.createGain(); g.gain.setValueAtTime(.0, t); g.gain.linearRampToValueAtTime(.32, t + .005); g.gain.exponentialRampToValueAtTime(.001, t + STEP * 1.9)
        o.connect(f); o2.connect(f); f.connect(g).connect(layers.bass)
        o.start(t); o2.start(t); o.stop(t + STEP * 2); o2.stop(t + STEP * 2)
      }
      // Pad: one swell per two bars.
      if (s === 0 && bar % 2 === 0) {
        const dur = STEP * 32
        for (const n of chord) for (const det of [-9, 8]) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n - 12); o.detune.value = det
          const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = .5
          const g = ctx.createGain()
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + 1.2); g.gain.setValueAtTime(.05, t + dur - 1); g.gain.linearRampToValueAtTime(0, t + dur)
          o.connect(f).connect(g).connect(layers.pad)
          o.start(t); o.stop(t + dur + .1)
        }
      }
      // Arp: sixteenth notes up the chord.
      if (intensity > .15) {
        const n = chord[ARP[s % 8] % 3] + 12 + (s >= 8 ? 12 : 0)
        tone(t, STEP * .9, { type: 'square', f0: hz(n), gain: .045, out: layers.arp, attack: .002 })
      }
      nextTime += STEP
      step++
    }
  }

  function setLayer(name, value, time = .6) {
    const g = layers[name]
    if (!g) return
    g.gain.cancelScheduledValues(ctx.currentTime)
    g.gain.setTargetAtTime(value, ctx.currentTime, time)
  }

  // --- public ------------------------------------------------------------------
  const api = {
    start() {
      init()
      if (!ctx) return
      ctx.resume()
      if (started) return
      started = true
      nextTime = ctx.currentTime + .1
      timer = setInterval(() => schedule(), 25)
    },
    pause(on) {
      if (!ctx) return
      if (on) ctx.suspend(); else ctx.resume()
    },
    toggle() {
      enabled = !enabled
      try { localStorage.setItem('vanta.muted', enabled ? '0' : '1') } catch {}
      if (master) master.gain.setTargetAtTime(enabled ? .9 : 0, ctx.currentTime, .05)
      return enabled
    },
    get enabled() { return enabled },
    music(on) {
      musicOn = on
      if (music) music.gain.setTargetAtTime(on ? .5 : 0, ctx.currentTime, .3)
    },
    update(dt, motor, lens) {
      if (!ctx || !started) return
      const a = motor.action, v = motor.velocity
      const speed = a.speed || 0, now = ctx.currentTime
      const air = !(a.mode === 'ground' || a.mode === 'land')
      const w = Math.min(1, Math.pow(speed / 70, 1.5))
      windGain.gain.setTargetAtTime(.04 + .5 * w * (air ? 1 : .4), now, .08)
      windFilter.frequency.setTargetAtTime(250 + speed * 22, now, .1)
      rumbleGain.gain.setTargetAtTime(.5 * Math.max(0, (speed - 45) / 60), now, .15)
      const gliding = !!a.glide
      wingGain.gain.setTargetAtTime(gliding ? .12 + .25 * Math.min(1, speed / 60) : 0, now, .08)
      wingLfoGain.gain.setTargetAtTime(gliding ? .5 : 0, now, .1)
      const altitude = motor.position.y
      cityGain.gain.setTargetAtTime(.18 * Math.max(0, 1 - altitude / 260), now, .5)
      // Distant sirens now and then, louder near the streets.
      sirenTimer -= dt
      if (sirenTimer < 0) {
        sirenTimer = 9 + Math.random() * 16
        const t = now + .05, far = Math.max(.02, .07 * (1 - altitude / 400))
        const o = ctx.createOscillator(); o.type = 'triangle'
        const g = ctx.createGain(); g.gain.value = 0
        const p = ctx.createStereoPanner?.(); if (p) p.pan.value = Math.random() * 2 - 1
        for (let i = 0; i < 6; i++) {
          o.frequency.setValueAtTime(i % 2 ? 640 : 820, t + i * .55)
        }
        g.gain.linearRampToValueAtTime(far, t + .6); g.gain.setValueAtTime(far, t + 2.6); g.gain.linearRampToValueAtTime(0, t + 3.3)
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800
        o.connect(f).connect(g); (p ? g.connect(p) : g).connect(layers.echo); (p || g).connect(sfx)
        o.start(t); o.stop(t + 3.4)
      }
      // Music follows the chase.
      targetIntensity = air ? Math.min(1, speed / 55) : Math.min(.6, speed / 25)
      intensity += (targetIntensity - intensity) * Math.min(1, dt * (targetIntensity > intensity ? 1.5 : .35))
      if (Math.random() < dt * 4) {
        setLayer('drums', intensity > .25 ? .55 + .3 * intensity : 0, 1.2)
        setLayer('bass', .35 + .3 * intensity, 1.2)
        setLayer('arp', intensity > .4 ? .7 : 0, 1.5)
        setLayer('pad', .55 - .15 * intensity, 1.5)
      }
    },
    catch(power = .5) {
      if (!ctx || !started) return
      const t = ctx.currentTime
      burst(t, .09, { type: 'highpass', f0: 5000, f1: 1500, gain: .35 })
      tone(t, .14, { type: 'triangle', f0: 1900 + 600 * power, f1: 900, gain: .12 })
      tone(t + .01, .22, { f0: 90, f1: 45, gain: .4 * power })
    },
    release(q = 0) {
      if (!ctx || !started) return
      const t = ctx.currentTime
      burst(t, .35, { type: 'bandpass', f0: 500, f1: 2400 + q * 2000, q: 1.5, gain: .18 + .2 * q, attack: .03 })
      if (q > .8) tone(t, .25, { type: 'sine', f0: 1320, f1: 1980, gain: .08 })
    },
    zip() {
      if (!ctx || !started) return
      const t = ctx.currentTime
      tone(t, .3, { type: 'sawtooth', f0: 180, f1: 1100, gain: .07 })
      burst(t, .12, { type: 'highpass', f0: 6000, f1: 2000, gain: .25 })
    },
    boost() {
      if (!ctx || !started) return
      const t = ctx.currentTime
      burst(t, .7, { type: 'lowpass', f0: 4000, f1: 300, q: .8, gain: .7, attack: .01 })
      burst(t, .25, { type: 'bandpass', f0: 1200, f1: 3000, q: 2, gain: .25 })
      tone(t, .35, { f0: 70, f1: 32, gain: .7 })
    },
    wings(open) {
      if (!ctx || !started) return
      const t = ctx.currentTime
      burst(t, open ? .22 : .15, { type: 'bandpass', f0: open ? 700 : 1500, f1: open ? 2200 : 500, q: 2, gain: .3, attack: .01 })
      if (open) tone(t, .12, { f0: 140, f1: 70, gain: .25 })
    },
    land(power = .3) {
      if (!ctx || !started) return
      const t = ctx.currentTime
      tone(t, .2 + .3 * power, { f0: 110, f1: 35, gain: .3 + .6 * power })
      burst(t, .16 + .2 * power, { type: 'lowpass', f0: 2500, f1: 200, gain: .2 + .4 * power })
    },
    chain(mult) {
      if (!ctx || !started) return
      const t = ctx.currentTime, root = 69 + Math.min(12, mult * 2)
      for (const [i, n] of [0, 4, 7, 12].entries()) tone(t + i * .045, .4, { type: 'square', f0: hz(root + n), gain: .05 })
    },
    gate(n = 0) {
      if (!ctx || !started) return
      const t = ctx.currentTime, r = 72 + (n % 8) * 2
      tone(t, .5, { type: 'triangle', f0: hz(r), gain: .14 })
      tone(t + .06, .6, { type: 'sine', f0: hz(r + 7), gain: .1 })
    },
    thunder(delay = 1.5) {
      if (!ctx || !started) return
      const t = ctx.currentTime + delay
      burst(t, 2.8, { type: 'lowpass', f0: 600, f1: 60, q: .5, gain: .55, attack: .05 })
      burst(t + .1, 1.6, { type: 'lowpass', f0: 1800, f1: 120, q: .7, gain: .25, attack: .01 })
      tone(t, 1.6, { f0: 55, f1: 30, gain: .4, attack: .04 })
    },
    shard() {
      if (!ctx || !started) return
      const t = ctx.currentTime
      for (const [i, n] of [84, 88, 91, 96].entries()) tone(t + i * .05, .3, { type: 'sine', f0: hz(n), gain: .09 })
    }
  }
  return api
}
