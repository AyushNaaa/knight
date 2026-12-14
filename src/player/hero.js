import * as T from 'three'
import { skyGLSL } from '../render/common.js'

// The suit: a procedural figure in matte black with a red chevron, white
// eye slits, light-lined gauntlets, jet boots and membrane wings that open
// for gliding. Every pose is computed per frame from the motor's state.

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const { clamp, smoothstep: ss, lerp } = T.MathUtils
const smooth = (x, a, b) => ss(x, a, b)
const TAU = Math.PI * 2

const suitVert = /* glsl */`
varying vec3 vN; varying vec3 vP; varying vec3 vObj;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vP=w.xyz; vObj=position;
  vN=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*w;
}`
const suitFrag = /* glsl */`
precision highp float;
${skyGLSL}
uniform vec3 uKeyDir;
uniform vec3 uColor;
uniform vec3 uEmit;
uniform float uGloss;
uniform float uPulse;
varying vec3 vN; varying vec3 vP; varying vec3 vObj;
void main(){
  vec3 N=normalize(vN);
  vec3 eye=normalize(cameraPosition-vP);
  float ndl=dot(N,uKeyDir);
  // Hard bands: the suit is drawn in black with red light cut into it.
  float key=smoothstep(.0,.06,ndl)*.55+smoothstep(.5,.56,ndl)*.45;
  float rim=pow(1.-clamp(dot(eye,N),0.,1.),2.6);
  vec3 h=normalize(uKeyDir+eye);
  float spec=smoothstep(.9,.93,dot(N,h))*uGloss;
  // A cold sheen from the sky above, like rubber under a street lamp.
  float top=smoothstep(.55,.95,N.y);
  vec3 col=uColor*(.25+key*.9)*vec3(1.,.35,.3);
  col+=vec3(1.,.14,.06)*key*rim*1.4;
  col+=vec3(1.,.25,.15)*spec*.9;
  col+=vec3(.22,.25,.4)*top*.06*uGloss;
  col+=skyColor(normalize(vec3(-eye.x,.08,-eye.z)))*rim*.18;
  col+=uEmit*(1.+.25*sin(uTime*6.+uPulse));
  gl_FragColor=vec4(col,0.);
}`

const wingFrag = /* glsl */`
precision highp float;
${skyGLSL}
uniform vec3 uKeyDir;
uniform float uOpen;
varying vec2 vUv; varying vec3 vP; varying vec3 vN;
void main(){
  vec3 eye=normalize(cameraPosition-vP);
  vec3 N=normalize(vN);
  float back=pow(clamp(dot(-eye,uMoonDir)*.5+.5,0.,1.),2.);
  // Thin membrane: lit through from behind by the red sky.
  vec3 col=vec3(.012,.008,.014)+vec3(.55,.04,.02)*back*.35;
  col+=vec3(1.,.12,.05)*smoothstep(.0,.06,dot(N,uKeyDir)*sign(dot(N,eye)))*.06;
  // Ribs and the glowing trailing edge.
  float rib=smoothstep(.04,0.,abs(fract(vUv.x*4.)-.5)-.44);
  float edge=smoothstep(.08,0.,vUv.y);
  col+=vec3(1.,.1,.04)*(edge*2.2+rib*.12)*uOpen;
  gl_FragColor=vec4(col,0.);
}`

function suit(shared, color = [.02, .02, .026], emit = [0, 0, 0], gloss = 1, pulse = 0) {
  return new T.ShaderMaterial({
    vertexShader: suitVert, fragmentShader: suitFrag,
    uniforms: {
      uTime: shared.uTime, uMoonDir: shared.uMoonDir, uKeyDir: shared.uKeyDir,
      uColor: { value: new T.Color(...color) }, uEmit: { value: new T.Color(...emit) },
      uGloss: { value: gloss }, uPulse: { value: pulse }
    }
  })
}

// A tapered limb along -Y from the joint, with a muscle swell.
function limb(r0, r1, len, swell = .15, sx = 1, sz = 1, segs = 12) {
  const pts = []
  const n = 10
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const r = lerp(r0, r1, t) * (1 + swell * Math.sin(Math.PI * Math.min(1, t * 1.15)))
    pts.push(new T.Vector2(Math.max(.002, r * (i === 0 || i === n ? .55 : 1)), -t * len))
  }
  pts.unshift(new T.Vector2(0.001, 0.02 * len))
  pts.push(new T.Vector2(0.001, -len - .02 * len))
  const g = new T.LatheGeometry(pts, segs)
  g.scale(sx, 1, sz)
  g.computeVertexNormals()
  return g
}

function torsoGeometry() {
  // Profile from the hips up to the collar: a V-taper.
  const prof = [[0, -.05], [.14, -.04], [.155, .04], [.135, .16], [.145, .24], [.195, .36], [.225, .46], [.23, .52], [.18, .58], [.075, .62], [0.001, .63]]
  const g = new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(Math.max(.001, r), y)), 20)
  // Flatter front to back, a little chest.
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const chest = Math.exp(-((y - .42) ** 2) / .012) * .03
    p.setXYZ(i, x * 1.12, y, z * .66 + (z > 0 ? chest : 0))
  }
  g.computeVertexNormals()
  return g
}

function helmetGeometry() {
  const g = new T.SphereGeometry(.118, 24, 18)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    y *= 1.14; z *= 1.04
    // A narrower jaw and a faceplate brow.
    if (y < 0) { x *= 1 - Math.min(.28, -y * 2.2); z *= 1 - Math.min(.12, -y) }
    if (z > .05 && y > -.02 && y < .05) z += .008
    p.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals()
  return g
}

function emblemGeometry() {
  // A sharp chevron with a diamond core: speed, not a creature.
  const s = new T.Shape()
  s.moveTo(-.15, .06); s.lineTo(0, -.07); s.lineTo(.15, .06); s.lineTo(.11, .065); s.lineTo(0, -.025); s.lineTo(-.11, .065); s.closePath()
  const d = new T.Shape()
  d.moveTo(0, .055); d.lineTo(.03, .02); d.lineTo(0, -.012); d.lineTo(-.03, .02); d.closePath()
  return new T.ShapeGeometry([s, d])
}

function eyeGeometry(side) {
  const s = new T.Shape()
  s.moveTo(0, 0); s.lineTo(.042 * side, .013); s.lineTo(.05 * side, .004); s.lineTo(.008 * side, -.009); s.closePath()
  return new T.ShapeGeometry(s)
}

export function createHero(shared) {
  const root = new T.Group()
  const body = new T.Group()
  root.add(body)
  const black = suit(shared, [.022, .021, .028], [0, 0, 0], 1)
  const plate = suit(shared, [.04, .036, .045], [0, 0, 0], 1.3)
  const red = suit(shared, [.2, .01, .01], [2.6, .12, .05], 0, 0)
  const white = suit(shared, [1, 1, 1], [3.2, 3, 2.8], 0)
  const jet = suit(shared, [.1, .02, .02], [1.6, .18, .06], 0, 1.3)

  const J = {}
  const joint = (name, parent, x, y, z) => {
    const o = new T.Group(); o.position.set(x, y, z); parent.add(o); J[name] = o; return o
  }
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m
  }

  // Skeleton.
  joint('spine', body, 0, .06, 0)
  joint('chest', J.spine, 0, .2, 0)
  joint('neck', J.chest, 0, .33, 0)
  joint('head', J.neck, 0, .075, 0)
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    joint('sh' + side, J.chest, .23 * s, .25, -.01)
    joint('el' + side, J['sh' + side], 0, -.29, 0)
    joint('wr' + side, J['el' + side], 0, -.265, 0)
    joint('hip' + side, body, .1 * s, -.04, 0)
    joint('kn' + side, J['hip' + side], 0, -.45, 0)
    joint('an' + side, J['kn' + side], 0, -.45, 0)
  }

  // Flesh.
  const torso = add(J.spine, torsoGeometry(), black, 0, -.1, 0)
  torso.scale.setScalar(1)
  add(body, limb(.13, .1, .14, .1, 1.15, .8), black, 0, .02, 0)
  const belt = add(J.spine, new T.CylinderGeometry(.142, .142, .045, 20, 1, true), plate, 0, -.05, 0)
  belt.scale.set(1.1, 1, .7)
  add(J.spine, new T.BoxGeometry(.06, .035, .01), red, 0, -.05, .1)
  const emblem = add(J.chest, emblemGeometry(), red, 0, .2, .118)
  emblem.rotation.x = -.18
  add(J.neck, limb(.058, .062, .08, 0), black, 0, .04, 0)
  const helmet = add(J.head, helmetGeometry(), black, 0, .07, .005)
  for (const s of [1, -1]) {
    const eye = add(J.head, eyeGeometry(s), white, .012 * s, .082, .116)
    eye.rotation.y = .32 * s
    eye.rotation.x = -.1
    // Swept fins at the back of the helmet.
    const fin = add(J.head, new T.ConeGeometry(.018, .11, 4), plate, .07 * s, .11, -.07)
    fin.rotation.set(-1.9, 0, .35 * s)
  }
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    add(J['sh' + side], new T.SphereGeometry(.088, 14, 10), plate, 0, -.01, 0).scale.set(1.15, .95, 1.05)
    add(J['sh' + side], limb(.072, .056, .29, .24), black)
    add(J['el' + side], limb(.06, .046, .265, .16, 1, .95), plate)
    // A line of light along the outside of each gauntlet.
    add(J['el' + side], new T.BoxGeometry(.008, .19, .012), red, .046 * s, -.13, 0)
    const hand = add(J['wr' + side], new T.BoxGeometry(.08, .105, .045), black, 0, -.05, .004)
    hand.geometry.translate(0, 0, 0)
    add(J['wr' + side], new T.BoxGeometry(.03, .06, .03), black, .035 * s, -.035, .025).rotation.z = .4 * s
    add(J['hip' + side], limb(.105, .07, .45, .18, 1, 1.05), black)
    add(J['kn' + side], limb(.07, .052, .45, .22, .95, 1.08), black)
    add(J['kn' + side], new T.SphereGeometry(.062, 10, 8), plate, 0, 0, .012)
    // Boot: a wedge with a glowing jet in the heel.
    const boot = add(J['an' + side], new T.BoxGeometry(.1, .09, .27), plate, 0, -.045, .05)
    boot.geometry.translate(0, 0, 0)
    const p = boot.geometry.attributes.position
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0 && p.getY(i) > 0) p.setY(i, p.getY(i) - .05)
    boot.geometry.computeVertexNormals()
    add(J['an' + side], new T.BoxGeometry(.085, .012, .25), red, 0, -.088, .05)
    add(J['an' + side], new T.CylinderGeometry(.028, .034, .03, 10), jet, 0, -.07, -.075).rotation.x = Math.PI / 2
  }

  // Wings: one membrane per side, rebuilt from the arm each frame.
  const wingMat = new T.ShaderMaterial({
    vertexShader: `varying vec2 vUv; varying vec3 vP; varying vec3 vN; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: wingFrag, side: T.DoubleSide,
    uniforms: { uTime: shared.uTime, uMoonDir: shared.uMoonDir, uKeyDir: shared.uKeyDir, uOpen: { value: 0 } }
  })
  const RIBS = 6
  const wings = ['L', 'R'].map(() => {
    const g = new T.BufferGeometry()
    const count = (RIBS + 1) * 2
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3))
    const uv = new Float32Array(count * 2), idx = []
    for (let i = 0; i <= RIBS; i++) {
      uv.set([i / RIBS, 1, i / RIBS, 0], i * 4)
      if (i < RIBS) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2))
    g.setIndex(idx)
    const m = new T.Mesh(g, wingMat)
    m.frustumCulled = false
    m.visible = false
    return m
  })

  // Boost flames.
  const flameMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uTime: shared.uTime, uPower: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; uniform float uPower; varying vec2 vUv;
      void main(){ float t=vUv.y; float core=smoothstep(.5,.0,abs(vUv.x-.5))*(1.-t);
        float flick=.75+.25*sin(uTime*60.+t*20.);
        vec3 c=mix(vec3(1.2,1.6,2.4),vec3(2.2,.3,.1),smoothstep(.1,.7,t))*core*flick*uPower*2.;
        gl_FragColor=vec4(c,0.); }`
  })
  const flames = ['L', 'R'].map(side => {
    const g = new T.ConeGeometry(.045, .6, 10, 1, true)
    g.translate(0, -.3, 0)
    const m = new T.Mesh(g, flameMat)
    m.position.set(0, -.07, -.09)
    m.visible = false
    J['an' + side].add(m)
    return m
  })

  // --- animation ---------------------------------------------------------------
  const names = ['spine', 'chest', 'neck', 'head', 'shL', 'elL', 'wrL', 'shR', 'elR', 'wrR', 'hipL', 'knL', 'anL', 'hipR', 'knR', 'anR']
  const target = {}, quat = {}
  for (const n of names) { target[n] = new T.Euler(); quat[n] = new T.Quaternion() }
  const bodyQ = new T.Quaternion(), bodyTarget = new T.Quaternion()
  const e = new T.Euler(), q = new T.Quaternion(), q2 = new T.Quaternion()
  let phase = 0, lift = 1.0, liftTarget = 1.0, wing = 0, lean = 0, prevVel = V(), lastMode = 'ground', heroic = 0
  let landing = 0, flip = 0, rollSpin = 0, climbPhase = 0, idleT = 0, boostT = 0
  const pace = { peak: 0 }
  const hands = [V(), V()]
  const tmp = V(), tmp2 = V(), tmp3 = V(), up = V(0, 1, 0)

  function set(n, x, y = 0, z = 0) { target[n].set(x, y, z) }
  function arms(sx, sz, el, rx = sx, rz = sz, er = el) {
    set('shL', sx, 0, sz); set('elL', el)
    set('shR', rx, 0, -rz); set('elR', er)
  }
  function legs(hl, kl, hr, kr, spread = 0) {
    set('hipL', hl, 0, spread); set('knL', kl); set('anL', -kl * .4 - hl * .2)
    set('hipR', hr, 0, -spread); set('knR', kr); set('anR', -kr * .4 - hr * .2)
  }
  function trunk(spine, chest, head = 0, twist = 0) {
    set('spine', spine, twist * .5); set('chest', chest, twist * .5); set('neck', 0); set('head', head)
  }

  // Set body orientation from an up direction and the forward axis (root space).
  function orient(upLocal, extraPitch = 0, roll = 0) {
    bodyTarget.setFromUnitVectors(up, tmp.copy(upLocal).normalize())
    q2.setFromEuler(e.set(extraPitch, 0, roll))
    bodyTarget.multiply(q2)
  }

  function update(t, dt, motor, extra = {}) {
    const a = motor.action, v = motor.velocity
    const mode = a.mode, move = a.move
    const speed = v.length(), run = motor.runSpeed
    const yaw = motor.yaw
    // Velocity in the figure's own frame.
    const cy = Math.cos(-yaw), sy = Math.sin(-yaw)
    const lv = V(v.x * cy + v.z * sy, v.y, -v.x * sy + v.z * cy)
    const accel = tmp3.subVectors(v, prevVel).divideScalar(Math.max(dt, 1e-3))
    prevVel.copy(v)
    const lateral = (accel.x * Math.cos(yaw) - accel.z * Math.sin(yaw))
    lean += (clamp(-lateral * .012, -.5, .5) - lean) * Math.min(1, dt * 5)
    let rate = 12
    let open = 0
    liftTarget = 1.0
    bodyTarget.identity()
    const gliding = !!extra.glide, diving = !!a.dive
    idleT += dt

    if (mode !== lastMode) {
      if (mode === 'land') landing = 0
      lastMode = mode
    }

    if ((mode === 'ground' || mode === 'land') && move !== 'roll' && move !== 'skid') {
      const k = smooth(run, .5, 14)
      const sprint = smooth(run, 9, 17)
      phase += dt * (run * 1.55 / (1.1 + .5 * k)) + dt * .0
      const s = Math.sin(phase), c = Math.cos(phase)
      if (run > .3) {
        const A = .35 + .5 * k + .2 * sprint
        legs(-s * A - .1 * sprint, .25 + Math.max(0, -c) * (.9 + .6 * sprint) + .1,
          s * A - .1 * sprint, .25 + Math.max(0, c) * (.9 + .6 * sprint) + .1)
        const armA = .3 + .55 * k
        arms(s * armA, .1 + .05 * sprint, -.5 - .7 * k, -s * armA, .1 + .05 * sprint, -.5 - .7 * k)
        trunk(.05 + .12 * k + .14 * sprint, .05 + .08 * sprint, -.1 * sprint, s * .25 * k)
        liftTarget = 1.0 - .05 * k - .03 * Math.abs(Math.sin(phase * 2))
        q2.setFromEuler(e.set(.06 * k + .12 * sprint, 0, -lean * .6))
        bodyTarget.copy(q2)
      } else {
        // Idle: weight on one leg, breathing, a look around.
        const breath = Math.sin(idleT * 1.7) * .02
        legs(-.05, .08, .06, .12, .06)
        arms(.05 + breath, .16, -.25, .02, .16, -.3)
        trunk(.02 + breath, .02, Math.sin(idleT * .4) * .05, Math.sin(idleT * .3) * .1)
        liftTarget = .99 + breath * .3
      }
      if (mode === 'land') {
        landing += dt
        const hard = a.impactSpeed > 26 || a.impact > 24
        const crouch = Math.max(0, 1 - landing / (hard ? .9 : .35))
        if (hard && landing < .9) {
          // The three-point landing: one knee down, one fist on the deck.
          heroic = 1
          legs(-1.35, 2.2, .35, 2.2, .1)
          set('anL', -.2); set('anR', .9)
          arms(-1.2, .25, -.15, .4, .7, -.9)
          trunk(.45, .25, .35)
          liftTarget = .48
          rate = 20
        } else {
          const c2 = crouch * crouch
          set('hipL', target.hipL.x - .9 * c2); set('hipR', target.hipR.x - .9 * c2)
          set('knL', target.knL.x + 1.5 * c2); set('knR', target.knR.x + 1.5 * c2)
          set('spine', target.spine.x + .4 * c2)
          liftTarget -= .3 * c2
          rate = 22
        }
      }
    } else if (move === 'roll') {
      rollSpin = Math.min(1, a.moveAge / .62)
      legs(-2.2, 2.4, -2.1, 2.4)
      arms(-1.5, .2, -1.6)
      trunk(.6, .5, .5)
      q2.setFromEuler(e.set(rollSpin * TAU, 0, 0))
      bodyTarget.copy(q2)
      liftTarget = .45
      rate = 30
    } else if (move === 'skid') {
      legs(-.8, .5, .4, 1.9, .2)
      arms(-.3, .9, -.4, .2, .5, -.6)
      trunk(-.1, .1, -.1, .4)
      liftTarget = .62
      q2.setFromEuler(e.set(-.15, .5, .1))
      bodyTarget.copy(q2)
    } else if (mode === 'swing' || move === 'corner' || ((move === 'zip' || move === 'point') && a.anchor)) {
      // Hanging from the line: the body lines up with it.
      const anchor = a.anchor
      if (anchor) {
        tmp.subVectors(anchor, motor.position)
        tmp.y -= 1.4
        const rx = tmp.x * cy + tmp.z * sy, rz = -tmp.x * sy + tmp.z * cy
        const ropeUp = tmp2.set(rx, tmp.y, rz).normalize()
        const zipping = move === 'zip' || move === 'point'
        // Lean the body with the swing; legs trail the motion.
        const fwd = clamp(lv.z / 30, -1, 1)
        orient(zipping ? V(0, .5, 1) : ropeUp.lerp(up, .25), zipping ? .2 : -fwd * .25, lean * .5)
        const kick = smooth(-lv.y, -10, 20)
        legs(-.35 - .5 * fwd * kick, .5 + .5 * (1 - kick), -.15 - .3 * fwd, .9 - .3 * kick, .05)
        const hand = a.hand >= 0 ? 'L' : 'R'
        if (hand === 'L') arms(Math.PI, -.05, -.05, .3, .9, -1.2)
        else arms(.3, .9, -1.2, Math.PI, -.05, -.05)
        trunk(-.1, -.15, -.25, lean)
        rate = 14
      }
    } else if (mode === 'wall' || mode === 'vault' || a.ascent) {
      climbPhase += dt * (Math.abs(v.y) * 2.2 + (a.ascent ? 9 : 2))
      const s = Math.sin(climbPhase), c = Math.cos(climbPhase)
      if (mode === 'vault') {
        legs(-1.3, 1.6, -.6, 1.2, .3)
        arms(-1.6, .3, -.2, -1.4, .3, -.3)
        trunk(.5, .3, .2)
        liftTarget = .9
      } else if (a.ascent) {
        // Running up the face: short, fast strides and reaching hands.
        legs(-.9 - .6 * s, 1.1 + .6 * Math.max(0, c), -.9 + .6 * s, 1.1 + .6 * Math.max(0, -c))
        arms(-2.4 - .5 * s, .2, -.4, -2.4 + .5 * s, .2, -.4)
        trunk(-.15, -.1, -.4)
        q2.setFromEuler(e.set(-.25, 0, 0))
        bodyTarget.copy(q2)
      } else {
        legs(-.9 - .4 * s, 1.4, -.9 + .4 * s, 1.4, .25)
        arms(-2.6 - .4 * s, .3, -.5 - .3 * c, -2.6 + .4 * s, .3, -.5 + .3 * c)
        trunk(-.05, -.1, -.3)
        liftTarget = 1.0
      }
      rate = 16
    } else {
      // In the air.
      const rising = v.y > 2
      const vy = v.y, horiz = Math.hypot(lv.x, lv.z)
      const pitchV = Math.atan2(-vy, Math.max(horiz, .1))
      if (gliding) {
        open = 1
        // Wings out, body flat along the flight path, legs together.
        const pitch = Math.PI / 2 - .25 + clamp(pitchV, -.6, 1.2) * .8
        q2.setFromEuler(e.set(pitch, 0, lean * 1.4))
        bodyTarget.copy(q2)
        arms(.1, 1.45, -.08, .1, 1.45, -.08)
        legs(.05, .1, .05, .1, .03)
        trunk(-.15, -.2, -.9)
        rate = 9
      } else if (diving || move === 'zip' || move === 'point') {
        // Arrow: head first along the fall.
        const pitch = clamp(Math.PI / 2 + pitchV * .9, .2, Math.PI * .98)
        q2.setFromEuler(e.set(diving ? pitch : .9, 0, lean))
        bodyTarget.copy(q2)
        arms(.4, .25, -.1, .4, .25, -.1)
        legs(.08, .15, .12, .2)
        trunk(-.1, -.1, -1.1)
        open = diving ? .25 : 0
        rate = 10
      } else if (mode === 'jump' || (rising && a.age < .6) || move === 'launch') {
        legs(-1.3, 1.9, -.3, .8, .1)
        arms(-2.4, .4, -.5, .8, .5, -.8)
        trunk(.2, .1, -.2)
        q2.setFromEuler(e.set(.15 + (move === 'launch' ? Math.min(1, a.moveAge * 3) * TAU : 0), 0, lean))
        bodyTarget.copy(q2)
        rate = 14
      } else {
        // Freefall: limbs out, reaching for the next line.
        const fall = smooth(-vy, 5, 40)
        const flail = Math.sin(t * 5) * .15 * fall
        const pitch = .25 + fall * .7 + clamp(pitchV, -.3, .6) * .3
        q2.setFromEuler(e.set(pitch, 0, lean))
        bodyTarget.copy(q2)
        arms(-.9 + flail, 1.0, -.6, -.6 - flail, 1.1, -.7)
        legs(-.6 - .3 * fall, 1.0, .1, .6 + .3 * fall, .15)
        trunk(-.05, -.1, -.5 * fall)
        rate = 8
      }
    }
    if (mode !== 'land') heroic = 0

    // Blend everything toward the targets.
    const k = 1 - Math.exp(-rate * dt)
    for (const n of names) {
      q.setFromEuler(target[n])
      quat[n].slerp(q, k)
      J[n].quaternion.copy(quat[n])
    }
    bodyQ.slerp(bodyTarget, 1 - Math.exp(-(move === 'roll' ? 40 : rate * .8) * dt))
    body.quaternion.copy(bodyQ)
    lift += (liftTarget - lift) * (1 - Math.exp(-rate * dt))
    body.position.y = lift + .03

    // The grip arm reaches straight for the anchor.
    root.updateMatrixWorld(true)
    if (a.anchor && (mode === 'swing' || move === 'corner' || move === 'zip' || move === 'point')) {
      const side = a.hand >= 0 ? 'L' : 'R'
      const sh = J['sh' + side]
      sh.parent.updateWorldMatrix(true, false)
      const local = tmp.copy(a.anchor)
      sh.parent.worldToLocal(local)
      local.sub(sh.position).normalize()
      q.setFromUnitVectors(V(0, -1, 0), local)
      sh.quaternion.copy(q)
      J['el' + side].quaternion.identity()
      quat['sh' + side].copy(q)
      quat['el' + side].identity()
      root.updateMatrixWorld(true)
    }
    J.wrL.getWorldPosition(hands[0]); J.wrR.getWorldPosition(hands[1])
    hands[0].y -= .06; hands[1].y -= .06

    // Wings follow the arms.
    wing += (open - wing) * (1 - Math.exp(-(open > wing ? 14 : 8) * dt))
    wingMat.uniforms.uOpen.value = wing
    for (let i = 0; i < 2; i++) {
      const w = wings[i], side = i ? 'R' : 'L'
      w.visible = wing > .02
      if (!w.visible) continue
      const sh = J['sh' + side].getWorldPosition(V())
      const wr = J['wr' + side].getWorldPosition(V())
      const el = J['el' + side].getWorldPosition(V())
      const hip = J['hip' + side].getWorldPosition(V())
      const kn = J['kn' + side].getWorldPosition(V())
      const tip = wr.clone().addScaledVector(wr.clone().sub(el).normalize(), .12 * wing)
      const leading = [sh, el, wr, tip]
      const pos = w.geometry.attributes.position
      for (let r = 0; r <= RIBS; r++) {
        const u = r / RIBS
        // Leading edge along shoulder-elbow-wrist-tip; trailing edge from hip
        // down to the knee, scalloped between ribs.
        const s = u * 3, i0 = Math.min(2, Math.floor(s)), f = s - i0
        const lead = leading[i0].clone().lerp(leading[i0 + 1], f)
        const trail = hip.clone().lerp(kn, .55 * (1 - u)).lerp(lead, .15)
        const span = trail.clone().lerp(lead, 1 - wing)
        // Flatten toward a sail as it opens.
        pos.setXYZ(r * 2, lead.x, lead.y, lead.z)
        pos.setXYZ(r * 2 + 1, span.x, span.y, span.z)
      }
      pos.needsUpdate = true
      w.geometry.computeVertexNormals()
    }

    // Jets.
    boostT = Math.max(0, boostT - dt)
    const power = Math.max(boostT * 2.2, extra.thrust || 0)
    flameMat.uniforms.uPower.value = power
    for (const f of flames) { f.visible = power > .02; f.scale.set(1, .6 + power * 1.4, 1) }

    pace.peak = smooth(speed, 45, 80) * (a.flow ?? 0)
  }

  return {
    root, wings, hands, pace, update,
    boost() { boostT = .55 },
    get heroic() { return heroic }
  }
}
