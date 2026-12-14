import { Block } from './plan.js'
import { kilnRows } from '../street/map.js'
import { shaft, parallels, curve } from './press/slabs.js'
import { hotel, hall, printYard, row } from './press/streets.js'
import { flue, lights, steamMain } from './slip/works.js'
import { davit, vault } from './slip/shops.js'
import { dryDock } from './parks/market.js'
import { site } from './parks/site.js'
import { parksPlan } from './parks/locations.js'

const ink={kind:'iron',color:0x252434}, gunmetal={kind:'zinc',color:0x686071}
const brass={kind:'zinc',color:0xe1986e}, ceramic={kind:'paint',color:0xae253f}
const ember={kind:'light',color:0xff1539,glow:1.87}, white={kind:'light',color:0xffeff3,glow:1.21}
const glass={kind:'glass',color:0x392f4f}
const shades=[0x714254,0x886171,0x724e62,0x586079,0x795363]
const colors=['currant','print','dusk','bottle','oak','bay']
const sides=[-1,1]
const closed={roof:false,trim:false,shop:false,mural:false}

// The old turbine halls use the same glazed roof lights, steam conduits,
// gantries and masonry as the far side of the port. A tram of red conduit
// lamps follows the service doors, below the diagonal roof monitors.
function mill(p,r){
  const a=13+Math.floor(r()*15),h=a+16+r()*26,s=21+Math.floor(r()*8)
  const front=p.mass(0,0,s,29,a,'mill',shades[p.seed%5],{roof:false})
  const main=p.mass(s+6,0,56,29,h,'arc',0x995165,{roof:false})
  const boiler=p.mass(0,35,56,54,10+r()*12,'mill',0x7c4a56,{roof:false})
  lights(p,front,2,false,r()<.35,gunmetal)
  if(r()<.63)flue(p,main,48,9,h+31+r()*44,1.51+r()*.91,ceramic)
  else vault(p,main,44,14,13,21,5.1,gunmetal)
  if(r()<.5)davit(p,main,45,23,1.1+r()*.65,ceramic)
  steamMain(p,boiler,4,44,52,44,ceramic)
  p.draw(246,b=>{
    b.box(28,boiler.top+5,42.4,44,.19,.17,ember)
    for(const x of [4,51]){
      b.box(x,-12.6,34.7,3.65,.29,.7,gunmetal)
      b.box(x,-12.78,34.56,3.25,.12,.48,white)
    }
  })
}

// Arc Works: a pair of ringed exhaust stacks, climbing galleries, a high
// maintenance bridge and the conduits taking waste heat to a glasshouse.
function works(p){
  const base=p.mass(0,0,56,44,58,'mill',0x7f4756,{roof:false,cut:4})
  p.mass(1,47,55,54,18,'arc',0x995967)
  for(const x of [13,43]){
    flue(p,base,x,22,237,5.34,ceramic)
    for(const h of [90,154,212]){
      p.solid(x,h,22,22,.68,22,{r:11})
      p.draw(Infinity,b=>{
        b.rod([x,h-.39,22],[x,h+.29,22],11,ink,20)
        b.rod([x,h-.21,22],[x,h+.08,22],11.1,ember,20,11.1,false)
        for(const d of sides)for(const e of sides){
          b.beam([x+d*5,h-9,22+e*5],[x+d*7.4,h,22+e*7.4],.57,.57,ceramic)
        }
      })
      p.draw(217,b=>{
        const at=(i,y)=>[x+10.7*Math.cos(i*Math.PI/12),y,22+10.7*Math.sin(i*Math.PI/12)]
        for(let i=0;i<24;i++){
          b.rod(at(i,h+.32),at(i,h+1.41),.073,brass,5)
          b.beam(at(i,h+1.41),at(i+1,h+1.41),.093,.115,gunmetal)
        }
      })
    }
  }
  for(const h of [90,154]){
    p.solid(28,h,22,10,.78,4.3)
    p.draw(Infinity,b=>{
      b.box(28,h,22,10,.78,4.3,gunmetal)
      for(const d of sides)b.box(28,h+.24,22+2.17*d,10,.17,.19,white)
    })
  }
  steamMain(p,base,4,39,52,39,ceramic)
}

// In the uplands, a sequence of trapezoidal setbacks walks around the
// fixed lift core. Keep the lit ribs at the actual corners of each slab.
function prism(p,height,twist){
  const color=shades[(p.seed>>>3)%shades.length]
  const base=23+(p.seed%15)
  const w=40+p.seed%6
  p.mass(0,0,56,54,base,'deco',color,{cut:4,roof:false})
  const tiers=twist?11:3+Math.floor(p.random()*3)
  for(let j=0;j<tiers;j++){
    const f=j/tiers, y=base+(height-base)*f, top=base+(height-base)*(j+1)/tiers
    const yaw=twist?1.82*f:0
    const u=(twist?18:w*.5)-5*f,v=(twist?16:20)-6*f
    const cut=twist?4:2
    const wall=p.mass(28-u,27-v,28+u,27+v,top,j===tiers-1?'office':'glass',color,
      {...closed,yaw,base:y,cut,accent:0x9c273b})
    p.draw(Infinity,b=>{
      b.push(28,y,27,yaw)
      const h=top-y
      for(const s of sides){
        b.box(0,h-.57,s*(v+.15),u*2-2*cut,1.09,.48,ink)
        b.box(s*(u+.15),h-.57,0,.48,1.09,v*2-2*cut,ink)
        for(const k of sides){
          const x=s*(u-cut-.26),z=k*(v+.31)
          b.box(x,h*.5,z,.64,h,.64,gunmetal)
          b.box(x,h*.5,z+k*.35,.243,h,.13,j===tiers-1?white:ember)
        }
        if(twist||j===tiers-1){
          b.box(0,h-.46,s*(v+.44),u*2-2*cut,.32,.16,j%4===0?white:ember)
          b.box(s*(u+.44),h-.46,0,.16,.32,v*2-2*cut,ember)
        }
      }
      b.pop()
    })
    if(j===tiers-1)beacon(p,wall,twist?64:14+p.seed%16)
  }
}

// A rooftop aerial: twin signal fins flank a ladder spine. Also fitted
// to the larger civic buildings on the other two islands.
export function beacon(p,m,height){
  const {x,z,top}=m
  const size=Math.min(3,m.w*.14,m.d*.14)
  if(size<1)return
  p.solid(x,top+height*.5,z,1.38,height,1.38,{tag:'mast'})
  p.draw(Infinity,b=>{
    b.push(x,top,z)
    b.box(0,1.5,0,size*2,3,size*2,ink)
    b.box(0,3,0,size*2+.25,.32,size*2+.25,ember)
    b.rod([0,0,0],[0,height,0],.86,gunmetal,7,.43)
    b.rod([0,height-.65,0],[0,height+1,0],.61,white,7)
    for(const s of sides){
      const a=[s*size,2,0],c=[s*.56,height*.81,0]
      b.beam(a,c,.63,.79,ceramic)
      b.beam([s*(size+.37),2,0],[s*.94,height*.81,0],.32,.34,ember)
    }
    b.pop()
  })
  p.draw(178,b=>{
    for(let i=4;i<height-2;i+=1.53)b.box(x,top+i,z+.75,1.74,.12,.17,brass)
  })
}

function cantilever(p,r){
  const h=39+r()*58
  p.mass(0,0,18,54,h,'stack',0x875669)
  p.mass(28,0,56,24,21,'mill',0x874851)
  p.mass(28,30,56,54,h*.73,'office',0x5c5266)
  for(const [y,z] of [[6,14],[h*.53,42]]){
    p.solid(23,y+1.84,z,10,3.68,5.1)
    p.draw(Infinity,b=>{
      b.box(23,y+1.84,z,10,3.68,5.1,glass)
      for(const s of sides){
        b.box(23,y+.29,z+s*2.58,10,.29,.18,ember)
        b.box(23,y+3.52,z+s*2.58,10,.31,.18,ink)
      }
    })
    p.draw(117,b=>{
      for(let i=0;i<6;i++)for(const s of sides){
        const x=18+10*i/6,w=z+s*2.58
        b.beam([x,y,w],[x+10/6,y+3.55,w],.11,.14,gunmetal)
      }
    })
  }
}

function plan(p,r){
  const {k,n}=p
  if(k===21&&n===7)return works(p)
  if(k===23&&n===13)return prism(p,318,true)
  if(k===17&&n===3){
    const yard=site(p,parksPlan['-9,-1'][1])
    dryDock(yard)
    yard.finish()
    return
  }
  const turn=Math.floor(r()*4), variation=Math.floor(r()*4)
  const palette=colors[(k*7+3*n)%colors.length]
  const crest=Math.exp(-.14*((k-23)**2+(n-13)**2))+.8*Math.exp(-.19*((k-17)**2+(n-6)**2))
  const h=83+116*crest+49*r()
  if(crest>.26&&r()<.37)return prism(p,h,false)
  if(crest>.66)return (r()<.48?shaft:curve)(turn,palette,h,variation)(p)
  const use=r()
  if(use<.23||n<=0&&use<.61)return mill(p,r)
  if(use<.39)return printYard(turn,palette,32+r()*47,variation)(p)
  if(use<.52)return hall(turn,palette,46+r()*41,variation)(p)
  if(use<.68)return cantilever(p,r)
  if(use<.76)return row(turn,palette,28+r()*19,variation)(p)
  if(use<.84)return hotel(turn,palette,39+r()*31,variation)(p)
  if(use<.93)return parallels(turn,palette,h,variation)(p)
  return prism(p,h,false)
}

export function* foundries(ctx){
  for(const {left,right,n} of kilnRows)for(let k=left;k<right;k++){
    const p=new Block(ctx,k,n,n<4?'slip':n>10?'press':'mint')
    p.kiln=true
    p.activity=(f,avenue)=>avenue?.44:.13
    plan(p,p.random)
    yield p
  }
  // Vesper's tide station projects into the sound, linking its old
  // street grid to the sea crossing at the end of the new east boulevard.
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){
    const p=new Block(ctx,31+i,24+j,'slip',{
      x:969+109*i,z:-967+96*j,width:83,depth:72
    })
    p.kiln=true
    const top=43+p.seed%31+28*(2-j)
    const factory=p.mass(0,0,34,72,top,'arc',0x7c5264,{cut:3,roof:false})
    const west=p.mass(42,0,83,31,24,'mill',0x964652,{roof:false})
    p.mass(42,38,83,72,top*.69,'office',0x685976,{cut:5})
    lights(p,west,3,false,true,gunmetal)
    if(i===1&&j===1)beacon(p,factory,79)
    else vault(p,factory,17,35,24,46,8,gunmetal)
    yield p
  }
}
