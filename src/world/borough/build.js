import {foundries} from './kiln.js'
import {Box3} from 'three'
import {Batch} from '../batch.js'
import {Block,district,emit,expose} from './plan.js'
import {surfaces,paving,roof} from './shell.js'
import {sight} from './sight.js'
import {stream} from './stream.js'
import {freeze} from './pack.js'
import {atlas} from './atlas.js'

function sheet(name, material, shadow, textured, finish) {
  return {name,material,shadow,textured,finish,b:new Batch(),sections:[]}
}

// A coarse district culls whole blocks: consecutive drawings of one block
// share a section, so far fewer boxes are tested every frame.
function segment(layer,start,block,coarse=false) {
  const end=layer.b.indexCount
  if (end<=start) return
  const last=layer.sections.at(-1)
  if (coarse && last?.block===block && last.end===start) last.end=end
  else layer.sections.push({start,end,block})
}

function structures(p,walls,decks,wall,coarse) {
  const a=walls.b,b=decks.b
  a.push(p.x,0,p.z)
  b.push(p.x,0,p.z)
  const start=b.indexCount
  if (p.pave!==false) paving(b,p,decks.material)
  segment(decks,start,p.envelope,coarse)
  for (const m of p.masses) {
    const sides=a.indexCount, top=b.indexCount
    for (const f of m.faces) if (!f.hidden) wall(f,a,p)
    roof(b,m)
    segment(walls,sides,p.envelope,coarse)
    segment(decks,top,p.envelope,coarse)
  }
  a.pop()
  b.pop()
}

function* parcels(ctx,program,materials) {
  if(ctx.archipelago && program.slip) yield* foundries(ctx)
  for (let n=-1;n<=16;n++) for (let k=-11;k<=11;k++) {
    const name=district(k,n)
    if (!name || !program[name]) continue
    const p=new Block(ctx,k,n,name)
    p.ironAtlas=!!materials.iron
    p.letterAtlas=!!materials.letter
    program[name](p)
    yield p
  }
}

function architecture(p,layers,materials,coarse) {
  for (const item of p.draws) {
    const {range,layer}=item
    if (range!==Infinity) continue
    const target=layers[layer]??=sheet(layer,materials[layer],true,layer!=='solid')
    const {b}=target, start=b.indexCount
    b.push(p.x,0,p.z)
    emit(b,item)
    b.pop()
    segment(target,start,p.envelope,coarse)
  }
}

// The plan and collision are complete at load time. The facades, roof
// profiles, tanks and other major silhouettes go into the solar bake.
// Finer ornament is built and uploaded as the camera advances.
export function build(ctx,program) {
  const blocks=[]
  const {material,wall,finish}=program.fronts(ctx)
  const materials={solid:ctx.material({name:'Borough fittings'})}
  if (program.makeLetter) materials.letter=ctx.material({map:program.makeLetter(),name:'Front windows'})
  if (program.makeIron) materials.iron=ctx.material({map:atlas(ctx,program.makeIron),name:'Ironmongers'})
  if (program.paintFresco) materials.fresco=program.paintFresco(ctx)
  if (program.makePark) materials.park=ctx.material({map:program.makePark(),name:'Park enclosures'})
  if (program.materials) Object.assign(materials,program.materials(ctx))
  const layers={
    walls:sheet('Street elevations',material,true,true,finish),
    decks:sheet('Terraces and courts',materials.decks??surfaces(ctx),true,true)
  }
  const sites=program.sites??parcels
  for (const p of sites(ctx,program,materials)) {
    p.ironAtlas=!!materials.iron
    p.letterAtlas=!!materials.letter
    expose(p)
    program.decorate?.(p)
    program.shop?.(p)
    program.fresco?.(p)
    program.iron?.(p)
    program.attic?.(p)
    if (p.district!=='parks') program.yards?.(p)
    p.obstacles=null
    p.envelope=new Box3()
    // With the port island appended the district has hundreds more blocks:
    // cull each block whole, so the per-frame visibility pass stays short.
    const coarse=program.coarse??!!ctx.archipelago
    structures(p,layers.walls,layers.decks,wall,coarse)
    architecture(p,layers,materials,coarse)
    blocks.push(p)
  }
  const view=sight(blocks)
  const details=stream(ctx,blocks,materials,program.name)
  const pages=[]
  for (const key in layers) {
    const layer=layers[key]
    if (layer.b.indexCount) pages.push(freeze(ctx,layer,program.name))
    delete layers[key]
  }
  ctx.tick((time,dt,camera)=>{
    view.look(camera)
    for (const draw of pages) draw(camera.position,view)
    details(camera.position,view)
  })
}
