// A four-stroke cross-plane engine. The fundamental follows shaft speed.
// The fourth harmonic supplies the firing order. A separate band of
// tread hiss opens as the rear tyres break traction.
function voices(ctx,out){
  const now=ctx.currentTime
  const engine=ctx.createOscillator(),filter=ctx.createBiquadFilter(),gain=ctx.createGain()
  const partials=Float32Array.from([0,.34,.22,.21,1,.18,.25,.19,.57,.09,.12,.14,.28])
  engine.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length),partials))
  filter.type='lowpass'
  filter.frequency.value=550
  gain.gain.value=0
  engine.connect(filter).connect(gain).connect(out)
  engine.start(now)
  const buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
  const samples=buffer.getChannelData(0)
  for(let i=0;i<samples.length;i++)samples[i]=2*Math.random()-1
  const tyres=ctx.createBufferSource(),band=ctx.createBiquadFilter(),road=ctx.createGain()
  tyres.buffer=buffer
  tyres.loop=true
  band.type='bandpass'
  band.Q.value=1.7
  road.gain.value=0
  tyres.connect(band).connect(road).connect(out)
  tyres.start(now)
  let hit=-Infinity
  return {
    out,
    stop(){
      const t=ctx.currentTime
      gain.gain.setTargetAtTime(0,t,.025)
      road.gain.setTargetAtTime(0,t,.018)
      engine.stop(t+.18)
      tyres.stop(t+.18)
    },
    update({rpm,throttle,slip,speed,impact,opening}){
      const t=ctx.currentTime,load=Math.abs(throttle)
      engine.frequency.setTargetAtTime(rpm/60,t,.043)
      filter.frequency.setTargetAtTime(342+.072*rpm+591*load,t,.055)
      gain.gain.setTargetAtTime(.067+.115*load+.000007*rpm,t,.043)
      const hiss=Math.min(1,Math.abs(speed)*.022)
      band.frequency.setTargetAtTime(570+614*slip+1735*opening,t,.061)
      road.gain.setTargetAtTime(.085*hiss+.32*slip+.158*opening,t,.036)
      if(impact<3||t-hit<.19)return
      hit=t
      const strength=Math.min(.72,impact*.026)
      const thud=ctx.createOscillator(),strike=ctx.createGain()
      thud.frequency.setValueAtTime(107,t)
      thud.frequency.exponentialRampToValueAtTime(30,t+.18)
      strike.gain.setValueAtTime(strength,t)
      strike.gain.exponentialRampToValueAtTime(.0001,t+.21)
      thud.connect(strike).connect(out)
      thud.start(t)
      thud.stop(t+.23)
    }
  }
}

export function engineSounds(sound){
  let mix
  return (car,paused)=>{
    let playing=false
    if(car.active&&!paused)sound.effect((ctx,out)=>{
      playing=true
      if(mix?.out!==out){
        mix?.stop()
        mix=voices(ctx,out)
      }
      mix.update(car)
    })
    if(!playing&&mix){
      mix.stop()
      mix=null
    }
  }
}
