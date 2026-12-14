import {Batch} from '../batch.js'
import {watch} from '../bridge/visibility.js'
import {crane} from './dock/crane.js'
import {quay,slip} from './dock/quay.js'
import {cargoWharf} from './dock/working.js'
import {freight} from './dock/freight.js'
import {dockPrint,setPrintUV} from './dock/press.js'
import {loft} from './dock/loft.js'
import {taxi} from './dock/taxi.js'
import {park} from './dock/park.js'
import {club} from './dock/club.js'

function portal(ctx,b,n) {
  quay(ctx,b,n,-34,4,-165,'07')
  slip(ctx,b,n,-3,-165)
  crane(ctx,b,n)
  cargoWharf(ctx,b,n)
}

export function dock(ctx) {
  if (!ctx.crossing) return
  const horizon=new Batch()
  function pier(draw,name,x,z,radius) {
    const detail=new Batch()
    draw(ctx,horizon,detail)
    const mesh=detail.build(ctx,{name})
    mesh.userData.noReflect=true
    ctx.tick((t,dt,camera)=>{
      const p=camera.position
      mesh.visible=(p.x-x)**2+(p.z-z)**2+p.y**2<radius**2
    })
  }
  pier(portal,'Pier 07 • portal works',-15,-150,177)
  pier(freight,'Pier 12 • freight',-328,-173,136)
  pier(loft,'Pier 19 • sail loft',-657,-165,169)
  pier(taxi,'Pier 04 • river taxi',202,-153,153)
  pier(park,'Pier 02 • bandstand',530,-161,159)
  pier(club,'Pier 01 • marina',760,-169,177)
  const piers=horizon.build(ctx,{name:'Brooklyn • piers',map:dockPrint(ctx.low),alphaTest:0})
  setPrintUV(piers.geometry)
  watch(ctx,piers)
}
