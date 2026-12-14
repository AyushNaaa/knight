import * as T from 'three'
const smoothstep = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// The grapple line: shot out from the hand, slack and ringing on the catch,
// then drawn taut. A camera-facing ribbon rebuilt every frame.
const N = 28

export function createCable(scene, shared) {
  const positions = new Float32Array((N + 1) * 2 * 3)
  const along = new Float32Array((N + 1) * 2)
  const idx = []
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  for (let i = 0; i <= N; i++) along[i * 2] = along[i * 2 + 1] = i / N
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setAttribute('along', new T.BufferAttribute(along, 1))
  g.setIndex(idx)
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { uTime: shared.uTime, uHeat: { value: 0 }, uReady: { value: 0 } },
    vertexShader: `attribute float along; varying float vA; void main(){ vA=along; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; uniform float uHeat; uniform float uReady; varying float vA;
      void main(){
        float pulse=smoothstep(.06,0.,abs(fract(vA*1.5-uTime*3.)-.5)-.44);
        vec3 c=mix(vec3(.9,.16,.08),vec3(1.4,1.2,1.1),uHeat*.6)*(1.1+uHeat*1.4)+vec3(1.,.3,.2)*pulse*.8;
        // Ready to let go: white-hot, racing pulses toward the hand.
        float race=smoothstep(.08,0.,abs(fract(vA*4.+uTime*9.)-.5)-.4);
        c=mix(c,vec3(2.6,2.3,2.)+vec3(.6,.9,1.4)*race,uReady);
        gl_FragColor=vec4(c,1.);
      }`
  })
  const mesh = new T.Mesh(g, mat)
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)

  const tip = new T.Vector3(), from = new T.Vector3(), to = new T.Vector3(), pts = []
  for (let i = 0; i <= N; i++) pts.push(new T.Vector3())
  const side = new T.Vector3(), view = new T.Vector3(), tan = new T.Vector3(), sag = new T.Vector3(), wob = new T.Vector3()
  let anchor = null, age = 0, shot = 0, heat = 0, seed = 0

  function step(dt, hand, target, tension, camera, ready = 0) {
    mat.uniforms.uReady.value += (smoothstep(ready, .55, .8) - mat.uniforms.uReady.value) * Math.min(1, dt * 20)
    if (target && (!anchor || anchor.distanceToSquared(target) > .01)) {
      anchor = target.clone(); age = 0; shot = 0; seed = Math.random() * 10; heat = 1
    } else if (!target) anchor = null
    if (!anchor) { mesh.visible = false; return }
    age += dt
    const length = hand.distanceTo(anchor)
    // The line travels out at ~900 m/s, then rings down.
    shot = Math.min(1, shot + dt * 900 / Math.max(length, 1))
    heat = Math.max(0, heat - dt * 2.5)
    mat.uniforms.uHeat.value = heat + tension * .4
    from.copy(hand)
    to.copy(hand).lerp(anchor, shot)
    tan.subVectors(to, from)
    const len = tan.length()
    tan.divideScalar(len || 1)
    // Slack bows the line down; a fresh catch rings in two harmonics.
    const slack = Math.max(0, 1 - tension) * (1 - shot * .6) * .04 * len
    side.set(-tan.z, 0, tan.x).normalize()
    const ring = Math.exp(-age * 7) * Math.min(.6, len * .02)
    for (let i = 0; i <= N; i++) {
      const u = i / N
      const bell = Math.sin(Math.PI * u)
      pts[i].copy(from).lerp(to, u)
      pts[i].y -= slack * bell
      wob.copy(side).multiplyScalar(ring * (Math.sin(Math.PI * u * 2 + age * 40 + seed) * .6 + Math.sin(Math.PI * u + age * 25) * .4) * bell)
      pts[i].add(wob)
    }
    // Ribbon facing the camera, never thinner than about a pixel and a half.
    for (let i = 0; i <= N; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)]
      sag.subVectors(b, a).normalize()
      view.subVectors(camera.position, pts[i])
      const d = view.length()
      side.crossVectors(sag, view).normalize()
      const w = Math.max(.012, d * .0016)
      positions.set([pts[i].x + side.x * w, pts[i].y + side.y * w, pts[i].z + side.z * w,
        pts[i].x - side.x * w, pts[i].y - side.y * w, pts[i].z - side.z * w], i * 6)
    }
    g.attributes.position.needsUpdate = true
    mesh.visible = true
  }
  return { step, get anchor() { return anchor } }
}
