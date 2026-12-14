import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'meshoptimizer/decoder'
import {aerial} from '../render/aerial.js'

// The neo city's life above the streets: aerocars streaming along sky lanes,
// mech dragons circling the skyline, advertising airships, police drones
// scanning the roofs, searchlights and rain. The models are built in Blender
// by scripts/props.py. Paths are checked against the city's collision shapes
// so nothing flies through a tower.

export async function loadProps(url) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.loadAsync(url)
  const meshes = {}
  gltf.scene.traverse(o => { if (o.isMesh) meshes[o.name] = o })
  // Quantized meshes carry their scale on the node: bake it into the geometry.
  for (const name in meshes) {
    const mesh = meshes[name]
    mesh.updateWorldMatrix(true, false)
    const geometry = mesh.geometry.clone()
    for (const key of ['position', 'normal']) {
      const a = geometry.getAttribute(key)
      if (a && (a.normalized || !(a.array instanceof Float32Array))) {
        const plain = new Float32Array(a.count*a.itemSize)
        for (let i=0; i<a.count; i++) for (let j=0; j<a.itemSize; j++) plain[i*a.itemSize+j] = a.getComponent(i, j)
        geometry.setAttribute(key, new T.BufferAttribute(plain, a.itemSize))
      }
    }
    geometry.applyMatrix4(mesh.matrixWorld)
    meshes[name] = geometry
  }
  return meshes
}

// Additive light that leaves the figure mask in the alpha channel alone.
function glow(material) {
  Object.assign(material, {blending:T.CustomBlending, blendEquation:T.AddEquation, blendSrc:T.SrcAlphaFactor,
    blendDst:T.OneFactor, blendSrcAlpha:T.ZeroFactor, blendDstAlpha:T.OneFactor, transparent:true, depthWrite:false})
  return material
}

const lit = /* glsl */`
uniform float time, night;
uniform vec3 sun;
${aerial}
// Dark painted metal under a red sky: crimson fill from above, a hard key,
// pink and cyan rims, then the city's air.
vec3 metal(vec3 base,vec3 N,vec3 V,vec3 p){
  float sky=N.y*.5+.5;
  vec3 c=base*(vec3(.16,.05,.1)+vec3(.35,.06,.12)*sky);
  float key=max(dot(N,sun),0.);
  c+=base*vec3(.9,.5,.55)*smoothstep(.0,.25,key)*.55;
  vec3 H=normalize(sun+V);
  c+=vec3(1.,.55,.65)*smoothstep(.9,.97,dot(N,H))*.35;
  float rim=pow(1.-max(dot(N,V),0.),3.);
  c+=mix(vec3(.15,.5,1.),vec3(1.,.2,.4),sky)*rim*.45;
  return c;
}
`

const carVertex = /* glsl */`
attribute float _part;
varying float part;
varying vec3 vN, vP, tint;
void main(){
  part=_part;
  tint=vec3(1.);
  #ifdef USE_INSTANCING_COLOR
  tint=instanceColor;
  #endif
  mat4 m=modelMatrix*instanceMatrix;
  vN=normalize(mat3(m)*normal);
  vec4 w=m*vec4(position,1.);
  vP=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const carFragment = lit + /* glsl */`
varying float part;
varying vec3 vN, vP, tint;
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  int k=int(part+.5);
  vec3 c;
  if(k==0) c=metal(tint*.55+.05,N,V,vP);
  else if(k==1) c=metal(vec3(.03,.04,.07),N,V,vP)+vec3(.5,.15,.3)*pow(1.-max(dot(N,V),0.),2.)*.6;
  else if(k==2) c=vec3(3.2,3.,3.4);
  else if(k==3) c=vec3(3.,.35,.25);
  else c=mix(vec3(.2,1.6,2.6),vec3(2.6,.3,1.4),step(.5,fract(tint.r*7.)));
  float glow=k>=2?1.:0.;
  vec3 fogged=air(c,vP);
  gl_FragColor=vec4(mix(fogged,max(fogged,c*.65),glow),1.);
}`

const streakVertex = /* glsl */`
attribute vec4 lane;     // x: along offset, y: side, z: colour, w: unused
varying vec2 vUv;
varying float hue, near;
void main(){
  vUv=uv;
  hue=lane.z;
  mat4 m=modelMatrix*instanceMatrix;
  vec4 w=m*vec4(position,1.);
  // Far trails would thin to a pixel and catch the ink: let them go.
  near=1.-smoothstep(140.,320.,distance(w.xyz,cameraPosition));
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const streakFragment = /* glsl */`
varying vec2 vUv;
varying float hue, near;
void main(){
  float across=1.-abs(vUv.y-.5)*2.;
  float along=pow(vUv.x,1.6)*smoothstep(0.,.15,1.-vUv.x);
  vec3 c=hue>.5?vec3(1.6,.12,.18):vec3(1.2,1.1,1.5);
  float a=across*across*across*along*near;
  if(a<.002) discard;
  gl_FragColor=vec4(c*a*.9,clamp(a*.5,0.,1.));
}`

const dragonVertex = /* glsl */`
uniform float time, flap, phase;
attribute float _part, _spine, _wing;
varying float part, spine, wing;
varying vec3 vN, vP;
void main(){
  part=_part; spine=_spine; wing=_wing;
  vec3 p=position, n=normal;
  // Undulate: a wave runs down the spine, growing toward the tail.
  float s=_spine;
  float wave=sin(phase*1.1-s*7.)*s*s*2.6;
  float heave=sin(phase*.9-s*5.5)*(.4+s)*1.1;
  p.x+=wave;
  p.y+=heave;
  // Beat the wings about the shoulder line, the tips trailing the stroke.
  float w=abs(_wing);
  if(w>0.){
    float side=sign(_wing);
    float beat=sin(flap)*.55+.12+sin(flap-.7)*.25*w*w;
    float a=side*beat*smoothstep(0.,.12,w);
    float px=p.x-side*2.;
    float c=cos(a), sn=sin(a);
    p.x=side*2.+px*c-p.y*sn*side*side;
    p.y=px*sn+p.y*c;
    n.xy=mat2(c,sn,-sn,c)*n.xy;
  }
  vN=normalize(mat3(modelMatrix)*n);
  vec4 wp=modelMatrix*vec4(p,1.);
  vP=wp.xyz;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`

const dragonFragment = lit + /* glsl */`
varying float part, spine, wing;
varying vec3 vN, vP;
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  int k=int(part+.5);
  if(k==3 && dot(N,V)<0.) N=-N;
  vec3 c;
  if(k==0) c=metal(vec3(.09,.08,.1),N,V,vP);
  else if(k==1) c=metal(vec3(.03,.03,.04),N,V,vP);
  else if(k==2) c=vec3(4.,.5,.18)*(.8+.2*sin(time*7.));
  else if(k==3){
    float panel=smoothstep(.85,.97,abs(sin(vP.x*.9+vP.z*.4)))+smoothstep(.9,.98,abs(sin(vP.z*1.3-vP.x*.2)));
    float through=pow(1.-abs(dot(N,V)),2.);
    c=vec3(.16,.01,.03)+vec3(.6,.02,.07)*through+vec3(1.4,.1,.2)*panel*(.4+.3*sin(time*2.+vP.x*.1));
  } else c=metal(vec3(.12,.1,.12),N,V,vP);
  // Seen against the sky: keep the silhouette and its lights through the haze.
  vec3 fogged=mix(c,air(c,vP),.42);
  gl_FragColor=vec4(k==2?max(fogged,c*.8):fogged,1.);
}`

const shipVertex = /* glsl */`
attribute float _part;
varying float part;
varying vec3 vN, vP, vL;
void main(){
  part=_part;
  vL=position;
  vN=normalize(mat3(modelMatrix)*normal);
  vec4 w=modelMatrix*vec4(position,1.);
  vP=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const shipFragment = lit + /* glsl */`
uniform float channel;
varying float part;
varying vec3 vN, vP, vL;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  int k=int(part+.5);
  vec3 c;
  if(k==2){
    // A neon advertisement: scrolling glyph rows and a pulsing frame.
    vec2 uv=vec2(vL.z*.12+time*.35*(channel>.5?1.:-1.),vL.y*.3);
    vec2 cell=floor(uv*vec2(2.,1.));
    float glyph=step(.45,h(cell+floor(time*.5+channel*3.)))*step(.15,fract(uv.x*2.))*step(.2,fract(uv.y));
    vec3 a=channel<.33?vec3(1.8,.15,.5):channel<.66?vec3(.2,1.4,2.):vec3(2.,.5,.15);
    float frame=step(2.85,abs(vL.y))+step(8.,abs(vL.z-1.5));
    c=a*(.25+glyph*.9)+vec3(2.)*frame*.6;
    c*=.8+.2*sin(time*3.+vL.z);
  } else if(k==3) c=vec3(3.,.4,.3)*step(.5,fract(time*.8));
  else if(k==1) c=metal(vec3(.04,.04,.05),N,V,vP);
  else c=metal(vec3(.12,.1,.13),N,V,vP);
  vec3 fogged=mix(c,air(c,vP),.55);
  gl_FragColor=vec4(k>=2?max(fogged,c*.6):fogged,1.);
}`

const beamVertex = /* glsl */`
varying vec3 vN, vP;
varying float along;
void main(){
  along=uv.y;
  vN=normalize(mat3(modelMatrix)*normal);
  vec4 w=modelMatrix*vec4(position,1.);
  vP=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const beamFragment = /* glsl */`
uniform vec3 tone;
uniform float strength, flip;
varying vec3 vN, vP;
varying float along;
void main(){
  vec3 V=normalize(cameraPosition-vP);
  float edge=pow(abs(dot(normalize(vN),V)),1.5);
  float fade=pow(mix(along,1.-along,flip),1.4);
  float a=edge*fade*strength;
  gl_FragColor=vec4(tone*a,clamp(a,0.,1.));
}`

const shaftVertex = /* glsl */`
attribute float tone;
varying vec2 vUv;
varying float warm;
void main(){
  vUv=uv;
  warm=tone;
  vec3 p=position;
  p.y*=mix(.03,1.,uv.x);
  gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(p,1.);
}`

const shaftFragment = /* glsl */`
varying vec2 vUv;
varying float warm;
void main(){
  float across=1.-abs(vUv.y-.5)*2.;
  float a=across*across*pow(1.-vUv.x,1.5)*.11;
  vec3 c=warm>.5?vec3(1.,.78,.84):vec3(.72,.88,1.);
  gl_FragColor=vec4(c*a,clamp(a,0.,1.));
}`

const rainVertex = /* glsl */`
uniform float time;
uniform vec3 eye;
attribute vec3 seed;
varying float fade;
void main(){
  // Each drop falls through a box that follows the camera.
  vec3 box=vec3(70.,46.,70.);
  vec3 p=seed*box;
  p.y-=time*34.;
  p=mod(p-eye+box*.5,box)-box*.5+eye;
  vec3 dir=normalize(vec3(.18,-1.,.08));
  vec3 view=normalize(cameraPosition-p);
  float near=length(p-cameraPosition);
  vec3 side=normalize(cross(dir,view))*.012;
  vec3 q=p+side*(position.x)+dir*position.y*.6;
  fade=smoothstep(2.5,7.,near)*(1.-smoothstep(14.,34.,near));
  gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
}`

const rainFragment = /* glsl */`
uniform float night;
varying float fade;
void main(){
  gl_FragColor=vec4(mix(vec3(.5,.5,.6),vec3(.75,.38,.5),night)*fade*.13,fade*.1);
}`

export function neo(ctx, game, props) {
  const {scene, u} = ctx
  const beam = material => (ctx.beam ? ctx.beam(material) : glow(material))
  const {motor} = game
  const shared = {time:u.time, night:u.night, sun:u.sun, mist:u.mist}
  let seed = 9001
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)/4294967296
  const a = new T.Vector3(), b = new T.Vector3()
  // cast() gives the distance to the first shape along a segment.
  const clear = (x0, y0, z0, x1, y1, z1, r) =>
    motor.cast(a.set(x0, y0, z0), b.set(x1, y1, z1), r, false) >= a.distanceTo(b)-.05
  const roof = (x, z, r=2) => 900 - motor.cast(a.set(x, 900, z), b.set(x, -20, z), r, false)

  // ---- Sky lanes. Straight runs along the grid at several heights, kept
  // only where a car's width clears every shape along the way.
  const lanes = []
  const step = 60
  for (const y of [46, 70, 98, 135, 185, 240]) {
    for (const axis of ['x', 'z']) {
      const across = axis === 'x' ? [-100, 1150] : [-880, 900]
      const along = axis === 'x' ? [-900, 930] : [-1150, 1180]
      for (let c=across[0]+rand()*40; c<across[1]; c+=150+rand()*80) {
        let start = null
        for (let s=along[0]; s<=along[1]; s+=step) {
          const p0 = axis === 'x' ? [s, y, c] : [c, y, s]
          const p1 = axis === 'x' ? [s+step, y, c] : [c, y, s+step]
          const ok = clear(...p0, ...p1, 5) && clear(p0[0]+(axis==='z'?7:0), y, p0[2]+(axis==='x'?7:0),
            p1[0]+(axis==='z'?7:0), y, p1[2]+(axis==='x'?7:0), 5)
          if (ok && start === null) start = s
          if ((!ok || s+step > along[1]) && start !== null) {
            const end = ok ? s+step : s
            if (end-start >= 300) lanes.push({axis, c, y, start, end})
            start = null
          }
        }
      }
    }
  }
  lanes.sort(() => rand()-.5)
  const used = lanes.slice(0, 34)
  const cars = []
  for (const lane of used) {
    const n = 2+Math.floor(rand()*3)
    for (let i=0; i<n; i++) {
      const dir = rand() < .5 ? 1 : -1
      cars.push({lane, dir, offset:rand(), speed:24+rand()*22, side:dir*3.5, bob:rand()*6.28})
    }
  }
  const carGeo = props.Aerocar
  const carMat = new T.ShaderMaterial({name:'Aerocar', uniforms:shared, vertexShader:carVertex, fragmentShader:carFragment})
  const carMesh = new T.InstancedMesh(carGeo, carMat, cars.length)
  const paints = [0xc41a2e, 0x1e2330, 0x3a3f4a, 0x6b0f1c, 0x162a40, 0xd4d0d6, 0x0e5c66, 0x2a1036]
  cars.forEach((car, i) => carMesh.setColorAt(i, new T.Color(paints[Math.floor(rand()*paints.length)])))
  carMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  carMesh.frustumCulled = false
  carMesh.name = 'Sky lanes'
  scene.add(carMesh)
  const streakGeo = new T.PlaneGeometry(1, 1)
  streakGeo.translate(-.5, 0, 0)
  const streaks = new T.InstancedMesh(streakGeo, beam(new T.ShaderMaterial({name:'Light trails', side:T.DoubleSide,
    vertexShader:streakVertex, fragmentShader:streakFragment})), cars.length*2)
  const hues = new Float32Array(cars.length*2*4)
  for (let i=0; i<cars.length*2; i++) hues[i*4+2] = i%2 ? 1 : 0
  streakGeo.setAttribute('lane', new T.InstancedBufferAttribute(hues, 4))
  streaks.frustumCulled = false
  streaks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(streaks)

  // ---- Mech dragons on wide loops above the skyline.
  const loop = (cx, cz, rx, rz, base, samples=48) => {
    const heights = []
    for (let i=0; i<samples; i++) {
      const t = i/samples*Math.PI*2
      heights.push(Math.max(base, roof(cx+Math.cos(t)*rx, cz+Math.sin(t)*rz, 30)+55))
    }
    return {cx, cz, rx, rz, heights}
  }
  const heightOn = (path, t) => {
    const n = path.heights.length, f = ((t/(Math.PI*2))%1+1)%1*n
    const i = Math.floor(f), w = f-i
    return path.heights[i%n]*(1-w)+path.heights[(i+1)%n]*w
  }
  const dragons = [
    {path:loop(94, 294, 420, 360, 335), speed:.03, phase:0, scale:1.6},
    {path:loop(-160, 620, 520, 400, 290), speed:-.036, phase:2.4, scale:1.3}
  ].map(d => {
    const material = new T.ShaderMaterial({name:'Mech dragon', uniforms:{...shared, flap:{value:0}, phase:{value:0}},
      vertexShader:dragonVertex, fragmentShader:dragonFragment})
    const mesh = new T.Mesh(props.Dragon, material)
    mesh.frustumCulled = false
    mesh.scale.setScalar(d.scale)
    mesh.name = 'Mech dragon'
    scene.add(mesh)
    return {...d, mesh, material}
  })

  // ---- Airships with advertising screens.
  const ships = [
    {path:loop(300, -60, 260, 200, 215), speed:.012, phase:1},
    {path:loop(-420, 620, 300, 220, 240), speed:-.01, phase:3},
    {path:loop(520, 820, 220, 260, 200), speed:.014, phase:5}
  ].map((s, i) => {
    const material = new T.ShaderMaterial({name:'Airship', uniforms:{...shared, channel:{value:i/3+.1}},
      vertexShader:shipVertex, fragmentShader:shipFragment})
    const mesh = new T.Mesh(props.Airship, material)
    mesh.frustumCulled = false
    mesh.name = 'Airship'
    scene.add(mesh)
    return {...s, mesh}
  })

  // ---- Searchlights sweeping from the tallest roofs: soft shafts that
  // turn about their own axis to face the camera, so no rim is ever drawn.
  const shaftGeo = new T.PlaneGeometry(1, 1)
  shaftGeo.translate(.5, 0, 0)
  const shaftMat = beam(new T.ShaderMaterial({name:'Searchlight', side:T.DoubleSide,
    vertexShader:shaftVertex, fragmentShader:shaftFragment}))
  const origins = []
  for (let tries=0; tries<400 && origins.length<9; tries++) {
    const x = -850+rand()*1750, z = -100+rand()*1250
    const h = roof(x, z, .5)
    if (h < 95 || origins.some(o => Math.hypot(o.x-x, o.z-z) < 220)) continue
    origins.push({x, z, y:h+1, phase:rand()*6.3, rate:.05+rand()*.06, tilt:.3+rand()*.3, warm:rand()<.6})
  }
  const shafts = new T.InstancedMesh(shaftGeo, shaftMat, Math.max(1, origins.length))
  const shaftTone = new Float32Array(Math.max(1, origins.length))
  origins.forEach((o, i) => shaftTone[i] = o.warm ? 1 : 0)
  shaftGeo.setAttribute('tone', new T.InstancedBufferAttribute(shaftTone, 1))
  shafts.frustumCulled = false
  shafts.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(shafts)
  const beams = origins

  // ---- Police drones patrolling near the player, each with a scan beam.
  const droneMat = new T.ShaderMaterial({name:'Drone', uniforms:shared, vertexShader:carVertex, fragmentShader:carFragment.replace(
    'else if(k==2) c=vec3(3.2,3.,3.4);', 'else if(k==2) c=mix(vec3(3.,.2,.2),vec3(.2,.6,3.),step(.5,fract(time*2.+tint.g*3.)));')})
  const drones = Array.from({length:8}, () => ({p:new T.Vector3(), target:new T.Vector3(), wait:0, yaw:0, ready:false}))
  const droneMesh = new T.InstancedMesh(props.Drone, droneMat, drones.length)
  drones.forEach((d, i) => droneMesh.setColorAt(i, new T.Color(.3, i/drones.length, .3)))
  droneMesh.frustumCulled = false
  droneMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  droneMesh.scale.setScalar(1)
  scene.add(droneMesh)
  const scans = new T.InstancedMesh(shaftGeo, beam(new T.ShaderMaterial({name:'Scan beam', side:T.DoubleSide,
    vertexShader:shaftVertex, fragmentShader:shaftFragment.replace('*.11;', '*.2;')})), drones.length)
  shaftGeo.setAttribute('tone', shaftGeo.getAttribute('tone') ?? new T.InstancedBufferAttribute(new Float32Array(16), 1))
  scans.frustumCulled = false
  scans.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(scans)

  // ---- Rain around the camera.
  const drops = 2600
  const rainGeo = new T.InstancedBufferGeometry()
  rainGeo.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
  rainGeo.setIndex([0, 1, 2, 0, 2, 3])
  const seeds = new Float32Array(drops*3)
  for (let i=0; i<seeds.length; i++) seeds[i] = rand()
  rainGeo.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 3))
  rainGeo.instanceCount = drops
  const rainMat = beam(new T.ShaderMaterial({name:'Rain', uniforms:{time:u.time, night:u.night, eye:{value:new T.Vector3()}},
    vertexShader:rainVertex, fragmentShader:rainFragment}))
  const rain = new T.Mesh(rainGeo, rainMat)
  rain.frustumCulled = false
  scene.add(rain)

  const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(1, 1, 1)
  const pos = new T.Vector3(), dir = new T.Vector3(), up = new T.Vector3(0, 1, 0)
  const hidden = new T.Matrix4().makeScale(0, 0, 0)

  ctx.tick((t, dt, camera, player) => {
    // Cars along their lanes, fading in and out at the ends of each run.
    cars.forEach((car, i) => {
      const {lane} = car
      const length = lane.end-lane.start
      const run = ((car.offset*length + car.dir*car.speed*t) % length + length) % length
      const along = lane.start + run
      const edge = Math.min(run, length-run)
      const grow = Math.min(1, edge/25)
      const bob = Math.sin(t*1.3+car.bob)*.35
      if (lane.axis === 'x') pos.set(along, lane.y+bob, lane.c+car.side)
      else pos.set(lane.c+car.side, lane.y+bob, along)
      const yaw = lane.axis === 'x' ? (car.dir > 0 ? Math.PI/2 : -Math.PI/2) : (car.dir > 0 ? 0 : Math.PI)
      e.set(0, yaw, Math.sin(t*.7+car.bob)*.04)
      q.setFromEuler(e)
      s.setScalar(grow)
      m.compose(pos, q, s)
      carMesh.setMatrixAt(i, m)
      // Two trails: red behind, white ahead dimmer.
      dir.set(lane.axis === 'x' ? car.dir : 0, 0, lane.axis === 'z' ? car.dir : 0)
      for (let j=0; j<2; j++) {
        const back = j === 1
        const length = back ? 16+car.speed*.35 : 6
        const tail = pos.clone().addScaledVector(dir, back ? -2.3 : 2.4)
        tail.y += back ? .7 : .55
        // A quad along the lane, its long side toward the camera.
        const xAxis = dir.clone().multiplyScalar(back ? 1 : -1)
        const toEye = camera.position.clone().sub(tail)
        const yAxis = toEye.cross(xAxis).normalize()
        const zAxis = xAxis.clone().cross(yAxis)
        m.makeBasis(xAxis.multiplyScalar(length*grow), yAxis.multiplyScalar(1.1*grow), zAxis)
        m.setPosition(tail)
        streaks.setMatrixAt(i*2+j, m)
      }
    })
    carMesh.instanceMatrix.needsUpdate = true
    streaks.instanceMatrix.needsUpdate = true

    for (const d of dragons) {
      const angle = d.phase + d.speed*t*6.283
      const {cx, cz, rx, rz} = d.path
      pos.set(cx+Math.cos(angle)*rx, heightOn(d.path, angle)+Math.sin(t*.4+d.phase)*14, cz+Math.sin(angle)*rz)
      const ahead = d.speed > 0 ? 1 : -1
      dir.set(-Math.sin(angle)*rx*ahead, 0, Math.cos(angle)*rz*ahead).normalize()
      d.mesh.position.copy(pos)
      d.mesh.rotation.set(0, Math.atan2(dir.x, dir.z), -ahead*.18)
      d.material.uniforms.flap.value = t*1.45+d.phase
      d.material.uniforms.phase.value = t*1.2+d.phase
    }

    for (const sh of ships) {
      const angle = sh.phase + sh.speed*t*6.283
      const {cx, cz, rx, rz} = sh.path
      sh.mesh.position.set(cx+Math.cos(angle)*rx, heightOn(sh.path, angle), cz+Math.sin(angle)*rz)
      const ahead = sh.speed > 0 ? 1 : -1
      sh.mesh.rotation.set(0, Math.atan2(-Math.sin(angle)*rx*ahead, Math.cos(angle)*rz*ahead), 0)
    }

    origins.forEach((o, i) => {
      const yaw = o.phase + t*o.rate*6.283
      const lean = o.tilt + .18*Math.sin(t*.21+o.phase)
      dir.set(Math.sin(yaw)*Math.sin(lean), Math.cos(lean), Math.cos(yaw)*Math.sin(lean))
      pos.set(o.x, o.y, o.z)
      const toEye = camera.position.clone().sub(pos)
      const side = dir.clone().cross(toEye).normalize()
      const normal = dir.clone().cross(side)
      m.makeBasis(dir.clone().multiplyScalar(520), side.multiplyScalar(46), normal)
      m.setPosition(pos)
      shafts.setMatrixAt(i, m)
    })
    shafts.instanceMatrix.needsUpdate = true

    // Drones pick a new hover spot near the player when they arrive or are
    // blocked, and only along paths that clear every shape.
    drones.forEach((d, i) => {
      if (!d.ready) {
        d.p.set(player.x+(rand()-.5)*120, player.y+20+rand()*20, player.z+(rand()-.5)*120)
        d.target.copy(d.p)
        d.ready = true
      }
      d.wait -= dt
      const far = d.p.distanceTo(player) > 190
      if (d.wait <= 0 || far) {
        for (let k=0; k<4; k++) {
          const r = 25+rand()*70, angle = rand()*6.283
          a.set(player.x+Math.cos(angle)*r, Math.max(player.y, 0)+8+rand()*24, player.z+Math.sin(angle)*r)
          const next = a.clone()
          if (far) { d.p.copy(next).add(b.set(0, 30, 0)); d.target.copy(next); break }
          if (motor.cast(d.p.clone(), next, 1.2, false) >= d.p.distanceTo(next)-.05) { d.target.copy(next); break }
        }
        d.wait = 2.5+rand()*4
      }
      dir.copy(d.target).sub(d.p)
      const gap = dir.length()
      if (gap > .01) d.p.addScaledVector(dir, Math.min(1, dt*.8))
      if (gap > .5) d.yaw = Math.atan2(dir.x, dir.z)
      e.set(Math.min(.35, gap*.01), d.yaw, Math.sin(t*2+i)*.05)
      q.setFromEuler(e)
      pos.copy(d.p).add(b.set(0, Math.sin(t*1.7+i)*.3, 0))
      m.compose(pos, q, s.setScalar(1.6))
      droneMesh.setMatrixAt(i, m)
      // The scan beam points down and slowly sweeps.
      dir.set(.35*Math.sin(t*.9+i), -1, .35*Math.cos(t*.7+i)).normalize()
      const toEye = camera.position.clone().sub(pos)
      const side = dir.clone().cross(toEye).normalize()
      m.makeBasis(dir.clone().multiplyScalar(30), side.multiplyScalar(7), dir.clone().cross(side))
      m.setPosition(pos)
      scans.setMatrixAt(i, m)
    })
    droneMesh.instanceMatrix.needsUpdate = true
    scans.instanceMatrix.needsUpdate = true

    rainMat.uniforms.eye.value.copy(camera.position)
  })
  const report = {lanes:used.length, candidates:lanes.length, cars:cars.length, dragons, beams:beams.length}
  ctx.neo = report
  return report
}
