// The suit's sounds, synthesized live on swing's effect bus: a roar and a
// thump for each jet burst, the snap of the wings opening, and the wind
// over the membranes while gliding, rising with speed.

function noiseBuffer(ctx, seconds=2) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate*seconds, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let brown = 0
  for (let i=0; i<data.length; i++) {
    const white = Math.random()*2-1
    brown = (brown + .045*white)/1.045
    data[i] = .6*white + 2.4*brown
  }
  return buffer
}

export function suitSounds(sound) {
  let noise, wind, last = null, wasGlide = false, lastJet = Infinity
  const buffer = ctx => noise ??= noiseBuffer(ctx)

  function jet(ctx, out) {
    const at = ctx.currentTime
    const roar = ctx.createBufferSource()
    roar.buffer = buffer(ctx)
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = .8
    band.frequency.setValueAtTime(380, at)
    band.frequency.exponentialRampToValueAtTime(1900, at+.12)
    band.frequency.exponentialRampToValueAtTime(520, at+.8)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(.55, at+.025)
    gain.gain.exponentialRampToValueAtTime(.0005, at+.85)
    roar.connect(band).connect(gain).connect(out)
    roar.start(at, Math.random())
    roar.stop(at+.9)
    const thump = ctx.createOscillator(), body = ctx.createGain()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(120, at)
    thump.frequency.exponentialRampToValueAtTime(38, at+.3)
    body.gain.setValueAtTime(.5, at)
    body.gain.exponentialRampToValueAtTime(.0005, at+.35)
    thump.connect(body).connect(out)
    thump.start(at)
    thump.stop(at+.4)
  }

  function snap(ctx, out, opening) {
    const at = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = buffer(ctx)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = opening ? 900 : 1500
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(opening ? .4 : .18, at+.01)
    gain.gain.exponentialRampToValueAtTime(.0005, at+(opening ? .28 : .16))
    src.connect(hp).connect(gain).connect(out)
    src.start(at, Math.random())
    src.stop(at+.3)
  }

  function air(ctx, out) {
    if (wind && wind.out === out) return wind
    wind?.source.stop()
    const source = ctx.createBufferSource()
    source.buffer = buffer(ctx)
    source.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = .6
    band.frequency.value = 400
    const gain = ctx.createGain()
    gain.gain.value = 0
    source.connect(band).connect(gain).connect(out)
    source.start()
    return wind = {source, band, gain, out}
  }

  // Once per game tick, from the motor's state.
  return function update(action) {
    const glide = !!action.glide
    if (action.jetAge < lastJet) sound.effect(jet)
    lastJet = action.jetAge
    if (glide !== wasGlide) sound.effect((ctx, out) => snap(ctx, out, glide))
    wasGlide = glide
    if (glide || wind) sound.effect((ctx, out) => {
      const w = air(ctx, out)
      const speed = action.speed ?? 0
      const level = glide ? Math.min(.32, .06 + speed*.0032) : 0
      w.gain.gain.setTargetAtTime(level, ctx.currentTime, glide ? .08 : .25)
      w.band.frequency.setTargetAtTime(260 + speed*14, ctx.currentTime, .2)
    })
    last = action
  }
}
