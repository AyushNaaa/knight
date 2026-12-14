import { Box3,BufferAttribute,Frustum,Matrix4,Vector3 } from 'three'
import { Batch,rng } from '../../batch.js'
import { lot,cityMesh } from './masonry.js'
import { distanceLight } from './light.js'
import { avenue } from './avenue.js'
import { skylineBlock } from './skyline.js'
import { distantAir } from './dissolve.js'
import { slipways } from './slipways.js'
import { vast,boxed } from './vast.js'
import { attachment } from '../../attach.js'
import { annex } from '../../street/map.js'
import { limits } from '../../atlas.js'

// The playable islands, their channels and a strip of open water around
// them stay clear: the outer city starts across the water on every side.
const reserved=(x,z,pad)=>limits.some(r=>x>r.west-pad&&x<r.east+pad&&z>r.north-pad&&z<r.south+pad)
// Pave only outside that ground.
function clearEast(x,z1,z2,pad=90){
  for(const r of limits)if(r.north-pad<z2&&r.south+pad>z1&&r.east+pad>x)x=Math.max(x,r.east+pad)
  return x
}
function clearSouth(z,x1,x2,pad=90){
  for(const r of limits)if(r.west-pad<x2&&r.east+pad>x1&&r.south+pad>z)z=Math.max(z,r.south+pad)
  return z
}

// Allow the whole orbit of the camera around a player at any edge.
const borough={center:544,halfWidth:962,halfDepth:696,wall:941,end:1218,ceiling:530}
const crossing={...borough,center:-27,halfDepth:1268}
// The inland annex is a second walkable rectangle beyond the old boundary.
const south={left:annex.avenues[0],right:annex.avenues.at(-1),end:annex.crossings.at(-1)}
const inland=area=>{
  const reach=south.end+28, top=area.center-area.halfDepth
  return {...area,center:(top+reach)*.5,halfDepth:(reach-top)*.5,annex:south}
}
const center=n=>n===-1?-82.5:74*n-2

// In a long view, skip the subpixel faces of the ironwork and railings.
// Both views use the same vertices, so no facades or silhouettes move.
function streetIndices(geometry,ranges){
  const {position,surface}=geometry.attributes
  const array=geometry.index.array, result=new array.constructor(array.length*2)
  result.set(array)
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  let j=array.length
  for(const range of ranges){
    range.skip=j
    for(let i=range.first;i<range.end;i+=3){
      const v=array[i]
      if(surface.getX(v)===0){
        a.fromBufferAttribute(position,v)
        b.fromBufferAttribute(position,array[i+1]).sub(a)
        c.fromBufferAttribute(position,array[i+2]).sub(a)
        if(b.cross(c).lengthSq()<1.21)continue
      }
      result[j++]=v
      result[j++]=array[i+1]
      result[j++]=array[i+2]
    }
    range.tail=j
  }
  geometry.setIndex(new BufferAttribute(result.slice(0,j),1))
  geometry.setDrawRange(0,array.length)
}

// Each of the three outer avenues gets one chunk for the shopfronts,
// one for the distant blocks. Use the index range of just the streets
// in the view.
function strip(ctx,material,pieces,near){
  const b=new Batch(), ranges=[]
  for(const piece of pieces){
    const first=b.indexCount
    piece(b)
    ranges.push({first,end:b.indexCount,box:new Box3()})
  }
  const mesh=cityMesh(ctx,b,material,near?'Last avenue':'Beyond the EL',near?3:4,near)
  const {geometry}=mesh
  const position=geometry.attributes.position, indices=geometry.index.array, p=new Vector3()
  for(const r of ranges){
    for(let j=r.first;j<r.end;j++)r.box.expandByPoint(p.fromBufferAttribute(position,indices[j]))
  }
  if(near)streetIndices(geometry,ranges)
  return {mesh,ranges,near}
}

function trimmed({mesh,ranges,near}){
  const {geometry}=mesh
  return (frustum,camera)=>{
    const skip=near && geometry.boundingBox.distanceToPoint(camera.position)>328*camera.projectionMatrix.elements[5]
    let first=Infinity,last=0
    for(const r of ranges)if(frustum.intersectsBox(r.box)){
      first=Math.min(first,skip?r.skip:r.first)
      last=skip?r.tail:r.end
    }
    mesh.visible=last>first
    if(mesh.visible)geometry.setDrawRange(first,last-first)
  }
}

function parcel(extent,b,k,n,tiles,near=false,row=n===17){
  const roll=rng(66411+73571*k+2611*n)
  // At the edge of town the grid gives way to the winding streets
  // beyond it. Keep the waterfront and nearby lanes straight.
  const bend=near || n<2?0:Math.min(1,Math.max(0,Math.abs(k)-18,n-23)/9)
  const district=n*.19+k*.036
  const x=k*82+12+bend*(97*Math.sin(district)+15*Math.sin(k*.56+n*.16))
  const z=center(n)+bend*(69*Math.cos(k*.224+n*.098)+12*Math.sin(k*.15-n*.48))
  const yaw=near ? row ? Math.PI:-Math.sign(k)*Math.PI*.5 :
    bend*(.21*Math.cos(district)+.091*Math.sin(k*.52+n*.11))
  if(reserved(x,z,near?0:90))return
  const site=lot(b,x,z,yaw,roll,extent)
  b.push(x,0,z,yaw)
  if(near)avenue(b,site,k,n,tiles,row)
  else skylineBlock(site,k,n)
  b.pop()
}

function paving(b,x1,x2,z1,z2){
  const l=Math.min(x1,x2), r=Math.max(x1,x2), h=-19.2
  b.quad([l,h,z2],[r,h,z2],[r,h,z1],[l,h,z1],{kind:-3})
}

export function outskirts(ctx,atlas,washes,tiles){
  const material=distanceLight(ctx,atlas,washes,tiles)
  const skyline=distantAir(ctx)
  const place=parcel.bind(null,inland(ctx.crossing===true?crossing:borough))
  const banks=vast(ctx,material,skyline)
  for(const dir of [-1,0,1]){
    const row=[],district=[]
    if(dir){
      for(let n=-1;n<=16;n++)row.push(b=>place(b,dir*12,n,tiles,true))
      for(let n=-1;n<=40;n++)district.push(b=>{
        if(n===0)slipways(b,dir)
        const a=n<0?-135:n===0?-42:n*74-39, c=n<0?-42:n*74+35
        let k=n<18?13:12
        // East of the new island the detailed city carries on further, so
        // the far shore is built, not a void.
        const reach=dir>0&&n<=26?2850:1820, most=dir>0?48:31
        for(;k<=most;k++){
          // Keep the far corners low in detail and inside the far clip.
          if(Math.hypot((k-12)*82,Math.max(0,n-17)*74)>reach)break
          place(b,dir*k,n)
        }
        const inner=12+dir*(n<=17?1004:943), outer=12+dir*(k*82-29)
        if(k>12){
          if(dir>0){const from=clearEast(inner,a,c);if(outer>from)paving(b,from,outer,a,c)}
          else paving(b,inner,outer,a,c)
        }
        if(n===17&&dir<0)paving(b,12+dir*943,12+dir*1004,1280,c)
      })
    }else{
      // The annex pushes the last row inland between two of the avenues
      // and turns a column of fronts to face it on either side.
      const {west,east,north,south:last,bottom}=annex
      for(let k=-12;k<=12;k++){
        if(k<west||k>east)row.push(b=>place(b,k,17,tiles,true))
        else row.push(b=>place(b,k,last+1,tiles,true,true))
      }
      for(const k of [west-1,east+1])for(let n=north+1;n<=last;n++){
        row.push(b=>place(b,k,n,tiles,true,false))
      }
      for(let k=-11;k<=11;k++)district.push(b=>{
        const beside=k===west-1||k===east+1, within=k>=west&&k<=east
        paving(b,-29+k*82,53+k*82,clearSouth(beside||within?bottom:1280,-29+k*82,53+k*82),2995)
        for(let n=within?last+2:beside?last+1:18;n<=40;n++)place(b,k,n)
      })
    }
    banks.push(strip(ctx,material,row,true),strip(ctx,material,district,false))
  }
  // North of the river, beside the old quarter: the banks continue on
  // both sides so no direction looks out on bare ground.
  const north=[]
  for(const dir of [-1,1])for(let n=-17;n<=-10;n++){
    north.push(b=>{
      const first=dir>0?19:13, last=dir>0?36:31
      for(let k=first;k<=last;k++)place(b,dir*k,n)
      paving(b,12+dir*(first*82-41),12+dir*(last*82+41),74*n-39,74*n+35)
    })
  }
  banks.push(strip(ctx,material,north,false))
  // Across the northern bay, facing the old quarter's waterfront.
  const bay=[]
  for(let n=-27;n<=-19;n++)bay.push(b=>{
    for(let k=-31;k<=36;k++)place(b,k,n)
    paving(b,12-31*82-41,12+36*82+41,74*n-39,74*n+35)
  })
  banks.push(strip(ctx,material,bay,false))
  view(ctx,skyline,banks)
}

// The outer city follows the camera on the stage: each bank shows only the
// parts in view, and the haze only when the horizon is.
const view=attachment('outskirts',(ctx,skyline,banks)=>{
  const trims=banks.map(bank=>bank.ranges?trimmed(bank):boxed(bank))
  const frustum=new Frustum(),clip=new Matrix4()
  ctx.tick((t,dt,camera)=>{
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,camera.reversedDepth)
    // Skip the full-screen haze on a dive or when looking straight
    // up. Include both upper corners, even when the camera is banked.
    const world=camera.matrixWorld.elements,projection=camera.projectionMatrix.elements
    const w=1/projection[0],h=1/projection[5],span=Math.hypot(1,w,h)
    const extent=Math.abs(world[1])*w+Math.abs(world[5])*h
    skyline.visible=-world[9]+extent>=-.16*span && -world[9]-extent<=.063*span
    for(const trim of trims)trim(frustum,camera)
  })
})
