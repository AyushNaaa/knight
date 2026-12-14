import { DoubleSide, Frustum, InstancedMesh, Matrix4, Mesh, Sphere, Vector3, Vector4 } from 'three'
import { Batch } from '../batch.js'
import { crossingAir } from '../bridge/wires.js'
import { routes, sailings } from './lines.js'
import { base, fitout, passengers, shipShapes } from './decks.js'
import { launch } from './launch.js'
import { passage } from './pilotage.js'

const level = -22.2

// Positive yaw maps the local bow (+X) toward -Z. Reversing a vessel
// rotates the stairs and handrails too, including their local slopes.
function shapes(ship, templates) {
  const {scale, z, vx, id} = ship
  const sign = Math.sign(vx)
  return templates.map(({x,y,z:side,w,h,d,yaw=0,r=0,slope=0,
                         grip=true,roof=true,player=true,camera=true},i) => ({
    id:730000+id*256+i, tag:'vessel', vx, vz:0, roof, grip, player, camera,
    dx:x*scale*sign, x:0, y:level+y*scale, z:z+side*scale*sign,
    w:w*scale, h:h*scale, d:d*scale, yaw:yaw+(vx<0 ? Math.PI : 0), r:r*scale, slope
  }))
}

function platforms(ctx,templates) {
  const traffic = sailings(0)
  const solids = traffic.map(ship=>shapes(ship,templates[ship.index]))
  ctx.vessels = (t,p) => {
    const visible = []
    if (p && (p.z > -110 || p.z < -712 || p.y > 120)) return visible
    for (const ship of sailings(t,traffic)) {
      if (p && (Math.abs(ship.x-p.x)>120 || Math.abs(ship.z-p.z)>110)) continue
      for (const s of solids[ship.id]) {
        s.x = ship.x+s.dx
        visible.push(s)
      }
    }
    return visible
  }
}

export function service(ctx) {
  passengers(ctx)
  const templates=[]
  const material = ctx.material({side:DoubleSide,dynamic:true,aerial:crossingAir})
  const fleet = routes.map(({name,x,z,vx,halfLength,spacing,count,taxi},index) => {
    const b = new Batch(), gear = new Batch()
    if (taxi) templates.push(launch(b,true))
    else {
      templates.push(shipShapes(index))
      base(b,index)
      fitout(gear,index)
    }
    const mesh = new InstancedMesh(b.geometry(),material,count)
    mesh.name = name
    mesh.userData.dynamic = true
    mesh.frustumCulled = false
    ctx.scene.add(mesh)
    const deck = gear.indexCount ? new Mesh(gear.geometry(),material) : null
    if (deck) {
      deck.name = name+' • life aboard'
      deck.userData.dynamic = true
      deck.matrixAutoUpdate = false
      ctx.scene.add(deck)
    }
    const course = new Vector4(x,z,halfLength,Math.sign(vx)*spacing)
    return {mesh,deck,course}
  })
  platforms(ctx,templates)
  const traffic = sailings(0)
  const scaleVector = new Vector3()
  const frustum = new Frustum(), view = new Matrix4(), matrix = new Matrix4(), sphere = new Sphere()
  function sail(t,dt,camera) {
    if (camera) {
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,camera.reversedDepth)
    }
    for (const [i,{mesh,deck,course}] of fleet.entries()) {
      const {x,vx,spacing} = routes[i]
      const offset = x+t*vx
      course.x = offset-spacing*Math.floor(offset/spacing+.5)
      mesh.count = 0
      if (deck) deck.visible = false
    }
    for (const {index,x,z,scale,vx,halfLength} of sailings(t,traffic)) {
      const {mesh,deck} = fleet[index]
      const laneZ=passage(x,z)
      sphere.center.set(x,level+6,laneZ)
      sphere.radius = halfLength+5
      if (Math.abs(x)>2700 || (camera && !frustum.intersectsSphere(sphere))) continue
      const size = scale*Math.sign(vx)
      const yaw=Math.abs(x)>1510 ? -Math.atan((passage(x+5,z)-passage(x-5,z))*.1) : 0
      matrix.makeRotationY(yaw).scale(scaleVector.set(size,scale,size)).setPosition(x,level,laneZ)
      mesh.setMatrixAt(mesh.count++,matrix)
      if (deck && (!camera || sphere.center.distanceToSquared(camera.position)<165**2)) {
        deck.visible = true
        deck.matrix.copy(matrix)
        deck.matrixWorldNeedsUpdate = true
      }
    }
    for (const {mesh} of fleet) {
      mesh.visible = mesh.count>0
      mesh.instanceMatrix.needsUpdate = mesh.visible
    }
  }
  sail(0,0,ctx.camera)
  ctx.tick(sail)
  return fleet
}
