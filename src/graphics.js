import {createQuality,createGovernor,resolution,modes} from './quality.js'
import {createHud} from './hud.js'

// The page's side of live quality: the saved Graphics choice, the lighter
// tier after a lost context, and the governor and HUD for the frame loop.
const modeKey='swing-quality',lostKey='swing-lost'

function stored(store,key,value){
  try{
    if(value===undefined)return store().getItem(key)
    if(value===null)store().removeItem(key)
    else store().setItem(key,value)
  }catch{/* Storage unavailable. */}
  return null
}
const local=()=>localStorage,session=()=>sessionStorage

export function graphics(params,proof){
  // ?quality=auto|high|low overrides the saved pause-menu choice for one visit.
  const mode=[params.get('quality'),proof?null:stored(local,modeKey)].find(m=>modes.includes(m))??'auto'
  // A page that lost its graphics context reloads on the lighter tier:
  // smaller atlases and shadow maps and fewer pixels, whatever the device.
  const recovering=!proof&&stored(session,lostKey)==='1'
  const low=proof?params.has('low'):
    matchMedia('(pointer:coarse)').matches||navigator.deviceMemory<=4||mode==='low'||recovering
  // In the capture build ?level=0..3 pins one quality level and ?effort=0..2
  // one main-thread effort, for measurements.
  const pin=proof&&params.has('level')?Number(params.get('level')):undefined
  const hold=proof&&params.has('effort')?Number(params.get('effort')):undefined
  const quality=createQuality({tier:low?'low':'high',mode,pin,hold})
  return {
    quality,low,recovering,
    // Drawing-buffer pixels per CSS pixel at full scale.
    nominal(w,h){return resolution(quality,w,h,devicePixelRatio).nominal},
    // The pause menu's Graphics button: Auto, High, Low, and round again.
    cycle(){
      const next=modes[(modes.indexOf(quality.mode)+1)%modes.length]
      quality.setMode(next)
      stored(local,modeKey,next==='auto'?null:next)
    },
    lost(){stored(session,lostKey,'1')},
    // The frame loop's part. resized() is called whenever the buffers must
    // change size: a new scale, level or mode.
    pace(renderer,resized){
      const governor=createGovernor(quality)
      const hud=params.has('hud')?createHud(quality,renderer,governor):null
      quality.on(resized)
      return {
        // The drawing-buffer size for a canvas of w by h CSS pixels.
        size(w,h){
          const {nominal,lowest}=resolution(quality,w,h,devicePixelRatio)
          governor.fit(lowest)
          governor.reset()
          const f=nominal*quality.scale
          return [w*f,h*f]
        },
        reset:governor.reset,
        // Once per drawn frame: seconds since the last one, main-thread
        // milliseconds spent on it, and the frame's timestamp.
        frame(seconds,cpu,now){
          if(governor.frame(seconds,cpu))resized()
          hud?.frame(seconds,now)
        }
      }
    }
  }
}
