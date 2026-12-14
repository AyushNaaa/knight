// npm run sound [-- music|city]
// No samples, VSTs, Python packages or network. lamejs (a JavaScript port of
// LAME) encodes the MP3s, so no ffmpeg install is needed.
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Mp3Encoder } from '@breezystack/lamejs'
import { guard, durations, lengths, starts } from '../../src/sound/scene.js'

const rate = 48000
const toSamples = t => Math.round(t*rate)
const out = fileURLToPath(new URL('../../out/sound/',import.meta.url))
mkdirSync(out,{recursive:true})

// Guard bands keep the MP3 synthesis windows continuous across each
// individual loop boundary, including the first and last bars.
function pad(dest,channels,start) {
  const length = channels[0].length
  const offset = toSamples(start)
  const size = toSamples(guard)
  for (const [ch,samples] of channels.entries()) {
    for (let i=-size; i<length+size; i++) {
      const fade = Math.min(1,(i+size)/480,(length+size-i-1)/480)
      dest[(offset+i)*channels.length+ch] = samples[(i+length)%length]*fade
    }
  }
}

async function encode(name,samples,channels,kbps) {
  const path = out+name+'.mp3'
  const encoder = new Mp3Encoder(channels,rate,kbps)
  const frames = samples.length/channels, block = 1152*16
  const pcm = Array.from({length:channels},()=>new Int16Array(block))
  const chunks = []
  for (let start=0; start<frames; start+=block) {
    const n = Math.min(block,frames-start)
    for (let ch=0; ch<channels; ch++) {
      const dest = pcm[ch]
      for (let i=0; i<n; i++) {
        const v = samples[(start+i)*channels+ch]
        dest[i] = Math.max(-32768,Math.min(32767,Math.round(v*32767)))
      }
    }
    const views = pcm.map(a=>a.subarray(0,n))
    const data = channels===1 ? encoder.encodeBuffer(views[0]) : encoder.encodeBuffer(views[0],views[1])
    if (data.length) chunks.push(Buffer.from(data.buffer,data.byteOffset,data.length))
  }
  const tail = encoder.flush()
  if (tail.length) chunks.push(Buffer.from(tail.buffer,tail.byteOffset,tail.length))
  writeFileSync(path,Buffer.concat(chunks))
  console.log(path)
}

const only = process.argv[2]
if (!only || only==='music') {
  const { score } = await import('./score.mjs')
  const stereo = new Float32Array(toSamples(lengths.music)*2)
  pad(stereo,score(),guard)
  // Bass and drums need fewer bits than the minutes they fill: about 3.4 MB.
  await encode('rooftops',stereo,2,128)
}
if (!only || only==='city') {
  const { foley } = await import('./foley.mjs')
  const bank = new Float32Array(toSamples(lengths.city))
  const { lift, drive } = await import('./score.mjs')
  const sounds = {...foley(),lift:lift(),drive:drive()}
  for (const [name,length] of Object.entries(durations)) {
    if (sounds[name]?.length!==toSamples(length)) throw new Error('Bad clip duration for '+name)
    pad(bank,[sounds[name]],starts[name])
  }
  // Average bitrate leaves space for more detail in impacts and the
  // flight music, borrowing bits from the quieter ambient beds.
  await encode('crossings',bank,1,83)
}
