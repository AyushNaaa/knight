import {bounds,islands,roads,landmarks,limits} from '../world/atlas.js'
import {footprints,band} from './routes/minimap.js'

export {footprints as cityBlocks}

const margin=95, x0=bounds.west-margin, z0=bounds.north-margin
const width=bounds.east+margin-x0, height=bounds.south+margin-z0
const white='#fff7f4', crimson='#ff3150', pinColor='#ffd097'
const tiers=['#4a3945','#674051','#8e4257','#b34558','#dd5564']

// Cache the static city at two metres per pixel. The HUD blits a crop of
// the same plan that Tab shows, including the actual collision footprints.
function cityPlan(blocks){
  const map=document.createElement('canvas')
  map.width=Math.ceil(width/2)
  map.height=Math.ceil(height/2)
  const c=map.getContext('2d')
  c.setTransform(.5,0,0,.5,-x0*.5,-z0*.5)
  c.fillStyle='#100e19'
  c.fillRect(x0,z0,width,height)
  c.strokeStyle='#29202d'
  c.lineWidth=1.5
  c.beginPath()
  for(let x=-1000;x<2450;x+=100){c.moveTo(x,z0);c.lineTo(x,z0+height)}
  for(let z=-1300;z<1800;z+=100){c.moveTo(x0,z);c.lineTo(x0+width,z)}
  c.stroke()
  c.beginPath()
  for(const {outline} of islands){
    c.moveTo(...outline[0])
    for(const p of outline.slice(1))c.lineTo(...p)
    c.closePath()
  }
  c.fillStyle='#2c2432'
  c.strokeStyle='#cc6571'
  c.lineWidth=5
  c.fill()
  c.stroke()
  for(const r of roads){
    c.beginPath()
    c.moveTo(r.x1,r.z1)
    c.lineTo(r.x2,r.z2)
    c.lineWidth=r.width
    c.strokeStyle=r.bridge?'#ed7885':'#191520'
    c.stroke()
    if(r.bridge){
      c.lineWidth=r.width*.55
      c.strokeStyle='#442535'
      c.stroke()
    }
  }
  for(let i=0;i<blocks.length;i+=6){
    const x=blocks[i],z=blocks[i+1],w=blocks[i+2],d=blocks[i+3],a=blocks[i+4]
    const co=Math.cos(a)*.5,si=Math.sin(a)*.5
    c.setTransform(co,-si,si,co,(x-x0)*.5,(z-z0)*.5)
    c.fillStyle=tiers[band(blocks[i+5])]
    c.fillRect(-w,-d,2*w,2*d)
  }
  return map
}

function marker(c,x,y,angle,scale){
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  c.scale(scale,scale)
  c.beginPath()
  c.moveTo(0,-13)
  c.lineTo(9,9)
  c.lineTo(0,5)
  c.lineTo(-9,9)
  c.closePath()
  c.lineWidth=5
  c.strokeStyle='#140a14'
  c.stroke()
  c.fillStyle=white
  c.fill()
  c.restore()
}

export function navigation(menu,game,blocks){
  const {root,chart}=menu, {motor,car,state}=game
  const city=cityPlan(blocks), p=motor.position
  const small=root.querySelector('.instruments canvas').getContext('2d')
  const big=chart.querySelector('canvas').getContext('2d')
  const info=chart.querySelector('footer span'), clear=chart.querySelector('.clear')
  const area=root.querySelector('.telemetry b'), status=root.querySelector('.telemetry span')
  const bar=root.querySelector('.reserve i'), notice=root.querySelector('.readout small')
  const speed=root.querySelector('.readout b'), units=root.querySelector('.readout span')
  const {width:w,height:h}=big.canvas
  const k=Math.min(w/width,h/height), dx=(w-width*k)*.5-x0*k, dy=(h-height*k)*.5-z0*k
  let pin=null, last=-1
  const range=spot=>Math.hypot(p.x-spot.x,p.z-spot.z)
  function diamond(c,x,y,color,r){
    c.beginPath()
    c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y)
    c.closePath()
    c.lineWidth=4
    c.strokeStyle='#100815'
    c.stroke()
    c.fillStyle=color
    c.fill()
  }
  function label(text,x,y,size,color=white){
    big.font='bold '+size+'px Barlow, sans-serif'
    big.lineWidth=8
    big.lineJoin='round'
    big.strokeStyle='#140b18'
    big.strokeText(text,x,y)
    big.fillStyle=color
    big.fillText(text,x,y)
  }
  function map(){
    big.fillStyle='#100e19'
    big.fillRect(0,0,w,h)
    big.drawImage(city,dx+x0*k,dy+z0*k,width*k,height*k)
    big.textAlign='center'
    for(const island of islands){
      const [x,z]=island.label
      label(island.name.toUpperCase().split('').join(' '),dx+x*k,dy+z*k,27)
    }
    for(const spot of landmarks){
      const x=dx+spot.x*k,y=dy+spot.z*k
      diamond(big,x,y,crimson,11)
      label(spot.name,x,y-18,22)
    }
    if(car.position&&!car.active){
      const x=dx+car.position.x*k,y=dy+car.position.z*k
      diamond(big,x,y,white,14)
      label('SABLE',x,y+36,22)
    }
    if(pin){
      const x=dx+pin.x*k,y=dy+pin.z*k
      big.beginPath()
      big.moveTo(dx+p.x*k,dy+p.z*k)
      big.lineTo(x,y)
      big.lineWidth=3
      big.setLineDash([8,7])
      big.strokeStyle=pinColor
      big.stroke()
      big.setLineDash([])
      diamond(big,x,y,pinColor,18)
    }
    label('N',w-62,60,28)
    label('↑',w-62,100,34)
    marker(big,dx+p.x*k,dy+p.z*k,Math.PI-motor.yaw,1.8)
    info.textContent=pin?pin.name+'  /  '+Math.round(range(pin))+' m':'Select a destination to pin it on the minimap.'
    clear.hidden=!pin
  }
  big.canvas.addEventListener('click',e=>{
    const box=big.canvas.getBoundingClientRect()
    const x=((e.clientX-box.left)*w/box.width-dx)/k,z=((e.clientY-box.top)*h/box.height-dy)/k
    if(!limits.some(b=>x>=b.west&&x<=b.east&&z>=b.north&&z<=b.south))return
    pin=landmarks.find(s=>Math.hypot(s.x-x,s.z-z)<62)??{x,z,name:'Waypoint'}
    map()
  })
  clear.addEventListener('click',()=>{pin=null;map()})
  menu.waypoint=step=>{
    const i=landmarks.indexOf(pin)
    const start=i<0&&step<0?0:i
    pin=step?landmarks[(start+step+landmarks.length)%landmarks.length]:null
    map()
  }

  function radar(){
    const yaw=game.lens.yaw, s=car.active?.55:.46
    small.fillStyle='#100e19'
    small.fillRect(0,0,360,300)
    small.save()
    small.translate(180,150)
    small.rotate(yaw)
    small.drawImage(city,(x0-p.x)*s,(z0-p.z)*s,width*s,height*s)
    small.restore()
    const co=Math.cos(yaw),si=Math.sin(yaw)
    function target(dest,color){
      const x=(dest.x-p.x)*s,z=(dest.z-p.z)*s
      const u=co*x-si*z,v=si*x+co*z,clamp=Math.max(1,Math.abs(u)/165,Math.abs(v)/135)
      diamond(small,180+u/clamp,150+v/clamp,color,12)
    }
    if(car.position&&!car.active)target(car.position,white)
    if(pin)target(pin,pinColor)
    small.font='bold 24px monospace'
    small.fillStyle=white
    small.textAlign='center'
    small.strokeStyle='#160913'
    small.lineWidth=6
    small.strokeText('N',180+si*123,158-co*123)
    small.fillText('N',180+si*123,158-co*123)
    marker(small,180,150,yaw+Math.PI-motor.yaw,1.55)
  }
  function update(force=false){
    if(state.map){if(force)map();return}
    if(state.paused||!force&&game.t>=last&&game.t-last<.075)return
    last=game.t
    if(pin&&range(pin)<14)pin=null
    radar()
    const district=p.z< -662?'Vesper':p.z< -135?'The Sound':p.x>1050?'Kiln':'Meridian'
    area.textContent=district
    status.textContent=car.active?'Gear '+car.gear:'Jet '+Math.floor(motor.fuel*100)+'%'
    bar.style.transform='scaleX('+(car.active?Math.min(1,car.rpm/8500):motor.fuel)+')'
    speed.textContent=Math.round((car.active?Math.abs(car.speed):motor.velocity.length())*3.6)
    units.textContent='km/h'
    notice.textContent=car.notice||(pin?pin.name+' / '+Math.round(range(pin))+' m':
      car.active?'Sable':car.position?'Sable / '+Math.round(range(car.position))+' m':Math.round(p.y+19)+' m ALT')
    root.classList.toggle('driving',car.active)
  }
  return {update}
}
