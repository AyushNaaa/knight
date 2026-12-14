import * as T from 'three'
import { glowBlend } from '../world/life.js'

// Data shards: cyan crystals hidden on roofs, ledges, bridges and crowns.
// A faint beam over each makes them findable from a distance.

const COUNT = 30

export function createShards(scene, city, shared, sound) {
  const rnd = (() => { let s = 777; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
  const roofs = city.roofs.filter(r => r.w > 6 && r.d > 6)
  // Spread them out: prefer high, out-of-the-way places, keep them apart.
  const scored = roofs.map(r => ({ r, s: r.y * (r.ledge ? 1.3 : 1) * (r.bridge ? 1.6 : 1) * (r.spire ? 2 : 1) * (.6 + rnd()) }))
    .sort((a, b) => b.s - a.s)
  const spots = []
  for (const { r } of scored) {
    if (spots.length >= COUNT) break
    const p = new T.Vector3(r.x + (rnd() - .5) * r.w * .5, r.y + 1.6, r.z + (rnd() - .5) * r.d * .5)
    if (spots.every(q => q.distanceTo(p) > 140)) spots.push(p)
  }
  for (const { r } of scored) {
    if (spots.length >= COUNT) break
    const p = new T.Vector3(r.x, r.y + 1.6, r.z)
    if (spots.every(q => q.distanceTo(p) > 60)) spots.push(p)
  }
  let got = new Set()
  try { got = new Set(JSON.parse(localStorage.getItem('vanta.shards') || '[]')) } catch {}

  const geo = new T.OctahedronGeometry(.9, 0)
  geo.scale(.7, 1.4, .7)
  const mat = new T.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ mat4 m=modelMatrix*instanceMatrix; vec4 w=m*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(m)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vP;
      void main(){ vec3 eye=normalize(cameraPosition-vP); float f=pow(1.-abs(dot(eye,vN)),2.);
        vec3 c=vec3(.15,.75,1.2)*(1.2+2.5*f)+vec3(1.)*step(.96,abs(dot(eye,vN)))*.6;
        gl_FragColor=vec4(c,1.); }`
  })
  const mesh = new T.InstancedMesh(geo, mat, spots.length)
  mesh.frustumCulled = false
  scene.add(mesh)
  const beamMat = glowBlend(new T.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    vertexShader: `varying float vY; void main(){ vY=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; varying float vY; void main(){ gl_FragColor=vec4(vec3(.2,.8,1.)*.18*(1.-vY)*(.7+.3*sin(vY*40.-uTime*4.)),0.); }`
  }))
  const beamGeo = new T.CylinderGeometry(.25, .25, 60, 6, 1, true)
  beamGeo.translate(0, 30, 0)
  const beams = spots.map(p => {
    const b = new T.Mesh(beamGeo, beamMat)
    b.position.copy(p)
    scene.add(b)
    return b
  })
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(1, 1, 1), hidden = new T.Vector3(0, 0, 0)

  function step(t, dt, motor, hud, award) {
    const p = motor.position
    spots.forEach((spot, i) => {
      const have = got.has(i)
      if (!have && p.distanceTo(spot) < 3.2) {
        got.add(i)
        try { localStorage.setItem('vanta.shards', JSON.stringify([...got])) } catch {}
        sound?.shard()
        award(300, `SHARD ${got.size}/${spots.length}`, 'cool', .35)
      }
      const on = !got.has(i)
      beams[i].visible = on
      q.setFromEuler(e.set(0, t * 1.6 + i, 0))
      m4.compose(spot.clone().setY(spot.y + Math.sin(t * 2 + i) * .3), q, on ? s : hidden)
      mesh.setMatrixAt(i, m4)
    })
    mesh.instanceMatrix.needsUpdate = true
    hud.shards(got.size, spots.length)
  }
  return { step, spots, get count() { return got.size } }
}
