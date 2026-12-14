import { Box3, DoubleSide, Frustum, InstancedMesh, Matrix4, Mesh } from 'three'
import { Batch } from './batch.js'
import { line, bents, west, east, schedule } from './el/plan.js'
import { bay, lastBent } from './el/steel.js'
import { barns } from './el/barns.js'
import { model } from './rail/train.js'
import { overlays } from './rail/overlay.js'

export const bounds = {
  left: west-60, right: east+60, near: line.z-12, far: line.z+12, ceiling: 12
}

// The same bay is instanced along the whole line at three levels of detail.
// Every bay starts at the coarse level so the first shadow bake sees it all.
function instances(ctx, material, level, name, shadow) {
  const b = new Batch()
  bay(b,level)
  const end = new Batch()
  lastBent(end,level)
  const mesh = new InstancedMesh(b.geometry(),material,bents.length-1)
  const cap = new InstancedMesh(end.geometry(),material,1)
  mesh.name = cap.name = name
  mesh.castShadow = cap.castShadow = shadow
  mesh.frustumCulled = false
  const poses = bents.slice(0,-1).map(x => new Matrix4().makeTranslation(x,0,line.z))
  poses.forEach((pose,i) => mesh.setMatrixAt(i,pose))
  cap.setMatrixAt(0,new Matrix4().makeTranslation(east,0,line.z))
  ctx.scene.add(mesh,cap)
  const shown = new Uint8Array(poses.length).fill(level === 1 ? 1 : 0)
  mesh.count = level === 1 ? poses.length : 0
  return levels => {
    let changed = false
    for (let i = 0; i < poses.length; i++) {
      const on = levels[i] === level ? 1 : 0
      if (shown[i] !== on) {
        shown[i] = on
        changed = true
      }
    }
    cap.visible = levels.at(-1) === level
    if (!changed) return
    let n = 0
    for (let i = 0; i < poses.length; i++) if (shown[i]) mesh.setMatrixAt(n++,poses[i])
    mesh.count = n
    mesh.visible = n > 0
    if (n) mesh.instanceMatrix.needsUpdate = true
  }
}

// The deck is one walking surface. Each truss is a wall with a top chord
// to stand on; below the girders only the columns reach the street.
function collisions(ctx) {
  const {z, under, deck, truss, columns} = line
  const rail = {tag:'rail'}, wall = {tag:'rail', roof:false}
  for (let i = 0; i < bents.length-1; i += 4) {
    const a = bents[i], c = bents[Math.min(i+4,bents.length-1)], x = (a+c)*.5, w = c-a
    ctx.solid(x,deck-.25,z,w,.5,2*truss,rail)
    for (const s of [-1,1]) {
      ctx.solid(x,(under-.05)*.5,z+s*truss,w,-.05-under,.52,rail)
    }
  }
  for (const x of bents) {
    ctx.solid(x,under+.8,z,1.0,1.6,2*columns+1.4,wall)
    for (const s of [-1,1]) {
      ctx.solid(x,(-19.2+under)*.5,z+s*columns,.9,under+19.2,.9,wall)
      ctx.box(x,-18.63,z+s*columns,1.34,1.14,1.28)
    }
  }
}

function trains(ctx) {
  const map = ctx.carriagePaint
  if (!map) return
  const options = {dynamic:true, shadow:false, side:DoubleSide, alphaTest:.48, depthWrite:true, opacity:1}
  const steel = ctx.material({...options,map})
  const layers = []
  const shapes = [model(0,false,line.floor),model(1,false,line.floor)]
  const running = schedule(0).map(({line:service}) => {
    const shape = shapes[service]
    const {geometry,cull} = shape.select()
    const body = new Mesh(geometry,steel)
    body.name = 'Inland El • carriage'
    body.visible = false
    body.userData.dynamic = true
    body.position.y = line.floor
    ctx.scene.add(body)
    const far = new InstancedMesh(shape.far,steel,1)
    far.name = 'Inland El • distant carriage'
    far.visible = far.frustumCulled = false
    far.userData.dynamic = true
    ctx.scene.add(far)
    return {body,far,cull,slot:layers.push(shape)-1}
  })
  const effects = overlays(ctx,map,layers,line.floor,'Inland El')
  const frustum = new Frustum(), clip = new Matrix4(), box = new Box3(), at = new Matrix4()
  let frame = -1, boxes = []
  ctx.inlandTrains = t => {
    if (t !== frame) {
      frame = t
      boxes = schedule(t)
    }
    return boxes
  }
  ctx.tick((t,dt,camera) => {
    const p = camera.position
    effects.clear()
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const crowd = ctx.quality?.crowd ?? 1
    for (const [i,train] of ctx.inlandTrains(t).entries()) {
      const {body,far,cull,slot} = running[i]
      body.visible = far.visible = false
      if (!train.inside) continue
      const {x,z,w} = train
      const dx = Math.max(0,Math.abs(x-p.x)-w*.5)
      const d2 = dx*dx+(z-p.z)**2+(p.y-line.floor)**2
      if (d2 < (128*crowd)**2) {
        if (cull(x,z,box,frustum,p)) {
          body.position.set(x,line.floor,z)
          body.visible = true
          if (Math.abs(p.z-z) > 1.484) effects.glass(slot,x,z,0)
        }
      } else {
        box.min.set(x-w*.5,line.floor,z-1.63)
        box.max.set(x+w*.5,line.floor+3.7,z+1.63)
        if (frustum.intersectsBox(box)) {
          far.setMatrixAt(0,at.makeTranslation(x,line.floor,z))
          far.instanceMatrix.needsUpdate = true
          far.visible = true
        }
      }
    }
  })
}

export function el(ctx) {
  if (ctx.borough !== true) return
  const material = ctx.material({})
  const near = instances(ctx,material,2,'Inland El • steel detail',false)
  const mid = instances(ctx,material,1,'Inland El • steel',true)
  const far = instances(ctx,material,0,'Inland El • girders',false)
  barns(ctx)
  collisions(ctx)
  trains(ctx)
  const boxes = bents.slice(0,-1).map((x,i) => {
    const box = new Box3()
    box.min.set(x,-19.3,line.z-8)
    box.max.set(bents[i+1],0,line.z+8)
    return box
  })
  const levels = new Uint8Array(bents.length)
  const frustum = new Frustum(), clip = new Matrix4()
  ctx.tick((_t,_dt,camera) => {
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const p = camera.position, detail = ctx.quality?.detail ?? 1
    for (let i = 0; i < boxes.length; i++) {
      const d = frustum.intersectsBox(boxes[i]) ? boxes[i].distanceToPoint(p) : Infinity
      levels[i] = d < 55*detail ? 2 : d < 320*detail ? 1 : d < Infinity ? 0 : 3
    }
    levels[boxes.length] = levels[boxes.length-1]
    near(levels)
    mid(levels)
    far(levels)
  })
}
