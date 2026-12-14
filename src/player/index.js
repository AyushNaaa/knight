import * as T from 'three'
import { movement } from './movement.js'
import { suit, silhouette } from './suit.js'
import { droplets } from './wet.js'
import { wallContacts } from './climb.js'
import { cadence, poseHold } from './cadence.js'
import { director } from './phases.js'
import { gear } from './gear.js'

const u = value => ({value})

// The packed hero arrives quantized: the root's inverse bind matrix holds
// the dequantization. Rebuild a plain metric mesh in bind space, keep the
// rig's bone order, and dress it in the suit.
function assemble(asset, uniforms) {
  const source = asset.scene.getObjectByProperty('isSkinnedMesh', true)
  const {bones, boneInverses} = source.skeleton
  const index = Object.fromEntries(bones.map((b,i) => [b.name, i]))
  const unpack = boneInverses[index.root].clone()
  const repack = unpack.clone().invert()
  const inverses = boneInverses.map(m => m.clone().multiply(repack))
  const bind = inverses.map(m => m.clone().invert())

  const from = source.geometry
  const count = from.attributes.position.count
  const position = new Float32Array(count*3), normal = new Float32Array(count*3)
  const p = new T.Vector3(), n = new T.Vector3()
  const turn = new T.Matrix3().getNormalMatrix(unpack)
  for(let i=0; i<count; i++){
    p.fromBufferAttribute(from.attributes.position,i).applyMatrix4(unpack).toArray(position,i*3)
    n.fromBufferAttribute(from.attributes.normal,i).applyMatrix3(turn).normalize().toArray(normal,i*3)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(position,3))
  geometry.setAttribute('normal', new T.BufferAttribute(normal,3))
  for(const key of ['skinIndex','skinWeight','_part']) geometry.setAttribute(key, from.attributes[key])
  geometry.setIndex(from.index)
  geometry.computeBoundingSphere()

  const actor = new T.SkinnedMesh(geometry, suit(uniforms))
  actor.name = 'Hero'
  actor.frustumCulled = false
  actor.castShadow = true
  actor.customDepthMaterial = silhouette(uniforms)
  actor.bind(new T.Skeleton(bones, inverses), new T.Matrix4())
  source.removeFromParent()
  asset.scene.add(actor)

  // The grapple launchers ride the back of each forearm, near the wrist.
  const exits = [1,-1].map(side => {
    const key = side>0 ? '_l' : '_r'
    const wrist = new T.Vector3().setFromMatrixPosition(bind[index['hand'+key]])
    const elbow = new T.Vector3().setFromMatrixPosition(bind[index['lowerarm'+key]])
    const along = wrist.clone().sub(elbow).normalize()
    const out = new T.Vector3(side*.7,.7,0).normalize()
    const point = wrist.clone().addScaledVector(along,-.004).addScaledVector(out,.059).addScaledVector(new T.Vector3(0,0,1),.012)
    const bone = bones[index['lowerarm'+key]]
    return [{point:point.applyMatrix4(inverses[index['lowerarm'+key]]), bone, weight:1}]
  })
  return { actor, bones, bind, exits }
}

// Work in local space with the feet on the floor and forward along +Z.
export function makePlayer(asset, shared = {}) {
  const root = new T.Group()
  root.name = 'Hero'
  root.add(asset.scene)
  const uniforms = {
    sun:u(new T.Vector3(.26,.225,-.94).normalize()), paint:u(1), wind:u(.65),
    night:u(0), lit:u(1), time:u(0), jet:u(0), cloak:u(0), ...shared,
    look:u(new T.Vector4()), motion:u(new T.Vector4()), recognition:u(new T.Vector3()),
    flow:u(new T.Vector3()), curlLag:u(new T.Vector3()), damp:u(new T.Vector2(-1e4,0))
  }
  const {actor,bones,bind,exits} = assemble(asset,uniforms)
  const feet = [new T.Vector3(), new T.Vector3()]
  const eyes = new T.Vector3()
  const table = {bones,bind}
  const animate = movement({table,root,uniforms,feet,eyes})
  const hold = poseHold(bones)
  const kit = gear({root, bones, bind, uniforms})
  const direct = director()
  const wrists = [new T.Vector3(), new T.Vector3()]
  const where = new T.Vector3()
  const draft = new T.Vector3()
  const up = new T.Vector3(0,1,0)
  let spray
  const player={root,actor,bones,uniforms,update,feet,eyes,wrists,action:null,
    wallContacts:wallContacts(table),cadence,pace:hold.pace}
  if(typeof __CAPTURE__!=='undefined' && __CAPTURE__) globalThis.rook=player
  function update(t,dt,speed,reset,action) {
    player.action=action
    // The solvers read the motor's state through one place: see phases.js.
    action=direct(action,dt,reset)
    hold.restore()
    animate(t,dt,speed,reset,action)
    if(hold.apply(t,dt,reset,action,feet.stunt)) root.updateMatrixWorld(true)
    const velocity = action?.velocity || where.set(0,0,speed).applyAxisAngle(up,root.rotation.y)
    draft.lerp(velocity,reset ? 1 : 1-Math.exp(-dt*13))
    uniforms.flow.value.copy(draft).applyAxisAngle(up,-root.rotation.y)
    for(let i=0; i<2; i++) {
      wrists[i].setScalar(0)
      for(const {point,bone,weight} of exits[i]){
        wrists[i].addScaledVector(where.copy(point).applyMatrix4(bone.matrixWorld),weight)
      }
    }
    kit.update(t,dt,action,action?.velocity)
    feet.stroke=0
    if(action?.mode==='swim' || spray?.active || (reset && spray)) {
      spray ??= droplets(root,bones,feet,uniforms)
      spray.update(t,dt,reset,action)
    }
  }
  return player
}
