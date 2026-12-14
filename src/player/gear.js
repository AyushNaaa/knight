import * as T from 'three'

// The suit's gear: red membrane wings that unfold between each arm and the
// side of the body, and flames from the boot jets. Both are drawn from the
// posed skeleton every frame, in the player's local space.

const COLS = 18, ROWS = 7

// Points in bind space, carried by a bone.
function socket(bones, bind, name, world) {
  const i = bones.findIndex(b => b.name === name)
  return {bone: bones[i], local: world.clone().applyMatrix4(bind[i].clone().invert())}
}

// Additive light that leaves the figure mask in the alpha channel alone.
function glow(material) {
  material.blending = T.CustomBlending
  material.blendEquation = T.AddEquation
  material.blendSrc = T.SrcAlphaFactor
  material.blendDst = T.OneFactor
  material.blendSrcAlpha = T.ZeroFactor
  material.blendDstAlpha = T.OneFactor
  material.transparent = true
  material.depthWrite = false
  return material
}

const membrane = /* glsl */`
uniform float time, night, open;
uniform vec3 sun;
varying vec2 vUv;
varying vec3 vNormal, vEye;
void main(){
  vec3 N=normalize(vNormal), V=normalize(vEye);
  float facing=dot(N,V);
  if(facing<0.) N=-N;
  float ndv=abs(facing);
  float u=vUv.x, w=vUv.y;
  // Two ribs fan from the arm to the trailing edge between the scallops.
  float rib=max(1.-smoothstep(.006,.018,abs(u-.34)),1.-smoothstep(.006,.018,abs(u-.68)));
  rib*=smoothstep(.02,.15,w);
  float spar=1.-smoothstep(.06,.12,w);
  float hem=smoothstep(.9,.985,w);
  float key=clamp(dot(N,sun)*.5+.5,0.,1.);
  // Thin membrane: light comes through it from the red sky behind.
  float through=pow(1.-ndv,1.6)*.6+.4*clamp(-dot(V,normalize(vec3(sun.x,.3,sun.z))),0.,1.);
  vec3 red=vec3(.42,.018,.035)*(.45+.75*key);
  red+=vec3(.9,.06,.1)*through*(.5+.5*night);
  red+=vec3(.25,.01,.04)*(1.-w)*key;
  vec3 c=mix(red,vec3(.018,.012,.02),max(rib*.9,spar*.85));
  c+=vec3(1.3,.16,.18)*hem*(.35+.5*through);
  float veins=smoothstep(.55,1.,sin(u*160.+w*30.)*.5+.5)*.08*(1.-spar);
  c*=1.-veins;
  gl_FragColor=vec4(c,0.);
}`

const flame = /* glsl */`
uniform float time, power;
varying vec2 vUv;
float hash(float n){return fract(sin(n)*43758.5453);}
void main(){
  float along=1.-vUv.y;
  float flick=.75+.25*sin(time*61.+along*19.)+.15*hash(floor(time*40.)+along*7.);
  float core=exp(-pow(abs(vUv.x-.5)*2.6/(1.-along*.8+.05),2.)*3.);
  float body=(1.-along)*core*flick;
  vec3 c=mix(vec3(1.6,.22,.08),vec3(2.2,1.6,1.25),smoothstep(.55,.95,core*(1.-along)));
  c=mix(vec3(.8,.05,.2),c,smoothstep(.0,.35,1.-along));
  gl_FragColor=vec4(c*body*power*1.6,1.);
}`

const shared = /* glsl */`
varying vec2 vUv;
varying vec3 vNormal, vEye;
void main(){
  vUv=uv;
  vNormal=mat3(modelMatrix)*normal;
  vec4 p=modelMatrix*vec4(position,1.);
  vEye=cameraPosition-p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`

export function gear({root, bones, bind, uniforms}) {
  const at = (name, x, y, z) => socket(bones, bind, name, new T.Vector3(x, y, z))
  const joint = name => {
    const i = bones.findIndex(b => b.name === name)
    return {bone: bones[i], local: new T.Vector3()}
  }
  const wings = [1, -1].map(s => {
    const k = s > 0 ? '_l' : '_r'
    const lead = [joint('hand'+k), joint('lowerarm'+k), joint('upperarm'+k), at('spine_03', s*.15, 1.33, -.02)]
    const tail = at('hip', s*.13, .95, -.012)
    const count = (COLS+1)*(ROWS+1)
    const geometry = new T.BufferGeometry()
    const position = new T.BufferAttribute(new Float32Array(count*3), 3)
    position.setUsage(T.DynamicDrawUsage)
    const uv = new Float32Array(count*2)
    const index = []
    for (let j=0; j<=ROWS; j++) for (let i=0; i<=COLS; i++) {
      const n = j*(COLS+1)+i
      uv[n*2] = i/COLS
      uv[n*2+1] = j/ROWS
      if (i && j) {
        const a = n-COLS-2, b = n-COLS-1, c = n, d = n-1
        if (s > 0) index.push(a, b, d, b, c, d)
        else index.push(a, d, b, b, d, c)
      }
    }
    geometry.setAttribute('position', position)
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geometry.setIndex(index)
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
      name:'Wing', side:T.DoubleSide,
      uniforms:{time:uniforms.time, night:uniforms.night, sun:uniforms.sun, open:{value:0}},
      vertexShader:shared, fragmentShader:membrane
    }))
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.name = 'Wing'+k
    root.add(mesh)
    return {s, lead, tail, mesh, position, points:lead.map(() => new T.Vector3()), hip:new T.Vector3()}
  })

  const flames = [1, -1].map(s => {
    const k = s > 0 ? '_l' : '_r'
    const sole = at('foot'+k, s*.108, .0, -.01)
    const under = at('foot'+k, s*.108, -.5, -.03)
    const geometry = new T.PlaneGeometry(.16, 1, 1, 8)
    geometry.translate(0, -.5, 0)
    const material = glow(new T.ShaderMaterial({
      name:'Jet', side:T.DoubleSide, uniforms:{time:uniforms.time, power:{value:0}},
      vertexShader:shared, fragmentShader:flame
    }))
    const cross = new T.Group()
    for (let r=0; r<3; r++) {
      const plane = new T.Mesh(geometry, material)
      plane.rotation.y = r*Math.PI/3
      plane.frustumCulled = false
      cross.add(plane)
    }
    cross.visible = false
    cross.name = 'Jet'+k
    root.add(cross)
    return {sole, under, cross, material, a:new T.Vector3(), b:new T.Vector3()}
  })

  const inverse = new T.Matrix4(), world = new T.Vector3(), down = new T.Vector3()
  const L = new T.Vector3(), Tr = new T.Vector3(), chord = new T.Vector3(), q = new T.Quaternion()
  const up = new T.Vector3(0, 1, 0), drift = new T.Vector3()
  const place = (s, out) => out.copy(s.local).applyMatrix4(s.bone.matrixWorld).applyMatrix4(inverse)

  // Arc length along the arm: wrist, elbow, shoulder, armpit.
  function leading(points, u, out) {
    const lengths = [0]
    for (let i=1; i<points.length; i++) lengths.push(lengths[i-1]+points[i].distanceTo(points[i-1]))
    const total = lengths[lengths.length-1]*u
    let i = 1
    while (i < points.length-1 && lengths[i] < total) i++
    const f = (total-lengths[i-1])/Math.max(1e-6, lengths[i]-lengths[i-1])
    return out.copy(points[i-1]).lerp(points[i], Math.min(1, Math.max(0, f)))
  }

  let jet = 0
  function update(t, dt, action, velocity) {
    root.updateMatrixWorld(true)
    inverse.copy(root.matrixWorld).invert()
    // Folded away on the ground, in the water and on a line.
    const aloft = action && (action.mode === 'air' || action.mode === 'jump') && !action.anchor
    if (!aloft) root.userData.soaring = 0
    const open = aloft ? Math.min(1, root.userData.soaring ?? 0) : 0
    const speed = velocity ? velocity.length() : 0
    for (const wing of wings) {
      wing.mesh.visible = open > .02
      wing.mesh.material.uniforms.open.value = open
      if (!wing.mesh.visible) continue
      wing.lead.forEach((s, i) => place(s, wing.points[i]))
      place(wing.tail, wing.hip)
      const wrist = wing.points[0]
      const array = wing.position.array
      for (let i=0; i<=COLS; i++) {
        const u = i/COLS
        leading(wing.points, u, L)
        chord.copy(wrist).lerp(wing.hip, u)
        // Scallops between the ribs, a fuller belly in the middle.
        const scallop = 1-.24*Math.sin(3*Math.PI*u)**2
        const belly = 1+.12*Math.sin(Math.PI*u)
        Tr.copy(chord).sub(L).multiplyScalar(scallop*belly)
        for (let j=0; j<=ROWS; j++) {
          const w = j/ROWS
          const n = j*(COLS+1)+i
          const flutter = Math.sin(t*24+u*11+w*3)*.012*w*Math.min(1, speed/40)*open
          world.copy(L).addScaledVector(Tr, w*open)
          world.y += flutter - .03*w*(1-w)*open
          array[n*3] = world.x
          array[n*3+1] = world.y
          array[n*3+2] = world.z
        }
      }
      wing.position.needsUpdate = true
      wing.mesh.geometry.computeVertexNormals()
    }

    // A burst on each jet, then a short afterglow.
    const age = action?.jetAge ?? Infinity
    const burst = age < .6 ? Math.exp(-age*5)*1.3 + (age < .08 ? 1 : 0) : 0
    jet = Math.max(burst, jet - dt*3)
    uniforms.jet.value = Math.min(1.5, jet)
    for (const f of flames) {
      f.cross.visible = jet > .02
      if (!f.cross.visible) continue
      place(f.sole, f.a)
      place(f.under, f.b)
      // Flames leave the sole along the leg's line of thrust, swept back by the air.
      down.copy(f.b).sub(f.a).normalize()
      // At speed the exhaust streams back along the flight path.
      if (velocity && speed > 1) {
        drift.copy(velocity).applyAxisAngle(up, -root.rotation.y).divideScalar(-speed)
        down.lerp(drift, T.MathUtils.smoothstep(speed, 4, 22)*.85).normalize()
      }
      f.cross.position.copy(f.a)
      f.cross.quaternion.setFromUnitVectors(up, down.clone().negate())
      const length = .35+.9*Math.min(1.2, jet)
      f.cross.scale.set(1+.4*jet, length, 1+.4*jet)
      f.material.uniforms.power.value = Math.min(1.4, jet)
    }
  }
  return {update}
}
