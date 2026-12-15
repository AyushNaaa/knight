import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'meshoptimizer/decoder'
import {aerial} from '../render/aerial.js'
import {roads, islands, bounds} from './atlas.js'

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
// white strip lights, crimson edges and the city haze.
vec3 metal(vec3 base,vec3 N,vec3 V,vec3 p){
  float sky=N.y*.5+.5;
  vec3 c=base*(vec3(.16,.05,.1)+vec3(.35,.06,.12)*sky);
  float key=max(dot(N,sun),0.);
  c+=base*vec3(.9,.5,.55)*smoothstep(.0,.25,key)*.55;
  vec3 H=normalize(sun+V);
  c+=vec3(1.,.55,.65)*smoothstep(.9,.97,dot(N,H))*.35;
  float rim=pow(1.-max(dot(N,V),0.),3.);
  vec3 R=reflect(-V,N);
  float strip=smoothstep(.958,.999,abs(dot(R,normalize(vec3(.56,.23,.7)))));
  c+=vec3(.8,.69,.75)*(strip*.32+rim*.093);
  c+=mix(vec3(.37,.33,.4),vec3(1.,.043,.074),sky)*rim*.42;
  return c;
}
`

const carVertex = /* glsl */`
attribute float _part;
uniform float time;
varying float part;
varying vec3 vN, vP, tint;
void main(){
  part=_part;
  tint=vec3(1.);
  #ifdef USE_INSTANCING_COLOR
  tint=instanceColor;
  #endif
  mat4 m=modelMatrix*instanceMatrix;
  vec3 p=position,n=normal;
  #ifdef ROTORS
  if(_part>5.5){
    float a=.78539816+(_part-6.)*1.57079633;
    vec2 hub=vec2(sin(a),cos(a))*.58;
    float spin=time*21.*sign(hub.x*hub.y);
    mat2 rot=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
    p.xz=hub+rot*(p.xz-hub);
    n.xz=rot*n.xz;
  }
  #endif
  vN=normalize(mat3(m)*n);
  vec4 w=m*vec4(p,1.);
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
  else if(k==2){
    #ifdef ROTORS
    c=mix(vec3(2.9,.024,.07),vec3(3.2,3.,3.4),step(.69,fract(time*2.+tint.g*3.)));
    #else
    c=vec3(3.2,3.,3.4);
    #endif
  } else if(k==3) c=vec3(3.8,.047,.068);
  else if(k==4) c=vec3(1.23,.009,.024);
  else c=metal(k==5?vec3(.34,.32,.34):vec3(.1,.081,.102),N,V,vP);
  float glow=k>=2&&k<=4?1.:0.;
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
  // Keep all joints on the same centerline. The shoulders carry a slower
  // heave than the trailing plates and the pinions lag the downstroke.
  float s=_spine, w=abs(_wing);
  float delay=(phase*1.1-s*8.);
  float wave=sin(delay)*s*s*3.9;
  float heave=sin(phase*.87-s*5.5)*(.44+s)*1.21;
  if(w>0. && p.y>-.78 && p.z<11.3 && p.z>-12.){
    float side=sign(_wing);
    float beat=sin(flap-w*.73)*.55+.14+sin(flap*2.-w*.63)*.072;
    float a=side*beat*smoothstep(0.,.14,w);
    float c=cos(a), sn=sin(a);
    mat2 rotate=mat2(c,sn,-sn,c);
    vec2 pivot=vec2(side*2.15,1.05);
    p.xy=pivot+rotate*(p.xy-pivot);
    n.xy=rotate*n.xy;
    p.z-=w*w*(1.1-.9*cos(flap));
  }
  p.x+=wave;
  p.y+=heave;
  // Rotate curved neck and tail normals with the local tangent.
  float slope=(2.*s*sin(delay)-8.*s*s*cos(delay))*(-3.9/48.5);
  n.z-=n.x*slope;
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
  else if(k==2) {
    float pulse=.5+.5*cos(spine*30.-time*3.7);
    c=vec3(3.1,.024,.047)*(.8+.46*pulse)+vec3(.92,.7,.61)*step(spine,.106);
  } else if(k==3){
    // Bind-space veins stay registered to the moving sail.
    float rib=abs(sin(wing*26.+spine*9.));
    float webbing=1.-smoothstep(.042,.14,rib);
    float through=pow(1.-abs(dot(N,V)),2.);
    float wave=.5+.5*sin(time*2.-abs(wing)*5.4);
    c=vec3(.135,.008,.014)+vec3(.69,.018,.064)*through;
    c+=vec3(.891,.024,.033)*(.22*wave+.53*webbing);
  } else if(k==5) c=metal(vec3(.4,.34,.36),N,V,vP);
  else c=metal(vec3(.15,.12,.14),N,V,vP);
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
float stroke(vec2 p,vec2 a,vec2 b){
  vec2 r=b-a;
  float d=length(p-a-r*clamp(dot(r,p-a)/dot(r,r),0.,1.));
  float width=max(.014,fwidth(d));
  return 1.-smoothstep(.08-width,.08+width,d);
}
float signboard(vec2 p){
  // KNIGHT in local coordinates, mirrored onto the opposite hull.
  float glyph=floor(p.x+.5);
  vec2 q=vec2(p.x-glyph,p.y);
  vec2 tl=vec2(-.31,.53), tr=vec2(.31,.53), bl=vec2(-.31,-.53), br=vec2(.31,-.53);
  vec2 top=vec2(0.,.53),bottom=vec2(0.,-.53),left=vec2(-.31,0.),right=vec2(.31,0.);
  if(glyph==0.)return max(stroke(q,bl,tl),max(stroke(q,left,tr),stroke(q,left,br)));
  if(glyph==1.)return max(max(stroke(q,bl,tl),stroke(q,tl,br)),stroke(q,br,tr));
  if(glyph==2.)return max(stroke(q,top,bottom),max(stroke(q,tl,tr),stroke(q,bl,br)));
  if(glyph==3.)return max(max(stroke(q,tr,tl),stroke(q,tl,bl)),
    max(stroke(q,bl,br),max(stroke(q,br,right),stroke(q,right,vec2(.03,0.)))));
  if(glyph==4.)return max(max(stroke(q,bl,tl),stroke(q,br,tr)),stroke(q,left,right));
  if(glyph==5.)return max(stroke(q,tl,tr),stroke(q,top,bottom));
  return 0.;
}
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  int k=int(part+.5);
  vec3 c;
  if(k==2){
    vec2 p=vec2((1.5-vL.z)*sign(vL.x),vL.y-.3);
    float lettering=signboard(p*vec2(.4,.367)+vec2(2.5,0.));
    float edge=max(abs(p.x)/8.36,abs(p.y)/3.05);
    float border=smoothstep(.93,.96,edge)*(1.-smoothstep(.982,1.,edge));
    float track=fract(p.x*.221+time*.35+channel);
    float scan=smoothstep(.76,.96,track)*step(2.212,abs(p.y));
    vec3 ink=vec3(1.8,.026,.046);
    vec3 white=vec3(1.61,1.39,1.27);
    vec3 face=mix(ink,white,step(.5,channel));
    c=vec3(.079,.003,.007)+face*lettering+mix(white,ink,step(.5,channel))*(border*.61+scan);
    c*=.94+.06*sin(11.*time+p.y*31.);
  } else if(k==3) c=vec3(3.8,.027,.041)*(.6+.4*step(.5,fract(time*.8)));
  else if(k==1) c=metal(vec3(.04,.04,.05),N,V,vP);
  else if(k==4) c=metal(vec3(.34,.28,.29),N,V,vP);
  else if(k==5) c=vec3(1.61,1.37,1.24);
  else c=metal(vec3(.16,.11,.13),N,V,vP);
  vec3 fogged=mix(c,air(c,vP),.55);
  gl_FragColor=vec4(k==2||k==3||k==5?max(fogged,c*.71):fogged,1.);
}`

const shaftVertex = /* glsl */`
attribute float tone;
varying vec2 vUv;
varying float warm, near;
void main(){
  vUv=uv;
  warm=tone;
  // A true cylindrical billboard: each point of the beam turns its width
  // toward the eye, so no part of a long shaft is ever seen edge-on.
  vec3 base=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
  vec3 axis=mat3(modelMatrix)*instanceMatrix[0].xyz;
  float width=length(instanceMatrix[1].xyz);
  vec3 P=base+axis*position.x;
  vec3 V=cameraPosition-P;
  vec3 side=cross(normalize(axis),V);
  float s=length(side);
  side/=max(s,1e-4);
  float facing=s/max(length(V),1e-4);
  float span=width*mix(.03,1.,uv.x);
  vec3 w=P+side*position.y*span;
  // Fade wherever the beam is only a few pixels across (about 720 lines tall).
  float pixels=span/max(length(V),1.)*projectionMatrix[1][1]*360.;
  near=(1.-smoothstep(380.,720.,length(V)))*smoothstep(.1,.32,facing)*smoothstep(5.,16.,pixels);
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`

const shaftFragment = /* glsl */`
varying vec2 vUv;
varying float warm, near;
void main(){
  float across=1.-abs(vUv.y-.5)*2.;
  float a=across*across*pow(1.-vUv.x,1.5)*.11*near;
  if(a<.0015) discard;
  vec3 c=warm>.5?vec3(1.,.78,.84):vec3(1.,.096,.14);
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
  gl_FragColor=vec4(mix(vec3(.5,.5,.6),vec3(.72,.2,.27),night)*fade*.13,fade*.1);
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

  // Follow the same street plan as the player map. Two-way lanes are
  // separated by seven metres, with crossing directions at different
  // heights. Scan each lane once at startup, then discard short runs.
  const lanes=islands.map(()=>[])
  for(const road of roads){
    const {x1,z1,x2,z2}=road
    const axis=x1===x2?'z':'x'
    if(axis==='x'&&z1!==z2)continue
    const c=axis==='x'?z1:x1
    const first=axis==='x'?x1:z1, last=axis==='x'?x2:z2
    const length=last-first
    if(length<300)continue
    const district=z2<= -662 ? 1 : x1>1016 ? 2 : 0
    const y=54+Math.floor(rand()*5)*41+(axis==='x'?17:0)
    let start=first
    for(let along=first;along<last;along+=92){
      const end=Math.min(last,along+92)
      const open=axis==='x'?clear(along,y,c,end,y,c,5.3):clear(c,y,along,c,y,end,5.3)
      if(open&&end<last)continue
      const stop=open?end:along
      if(stop-start>=300)lanes[district].push({axis,c,y,start,end:stop,order:rand()})
      start=end
    }
  }
  const used=lanes.flatMap((pool,i)=>pool.sort((a,b)=>a.order-b.order).slice(0,[25,12,17][i]))
  const cars=[]
  const paints=[0xce192b,0x18191f,0x3a333a,0x780d18,0x211619,0xd4d0d6,0x781226,0x2e232b]
  for(const lane of used){
    const count=Math.min(4,Math.max(1,Math.round((lane.end-lane.start)/590)))
    for(const dir of [-1,1]){
      // Shared speed and spacing within a lane prevent overtaking.
      const start=rand(),speed=24+rand()*22
      for(let i=0;i<count;i++)cars.push({lane,dir,offset:(start+i/count)%1,speed,
        side:dir*3.5,bob:rand()*6.28,color:new T.Color(paints[Math.floor(rand()*paints.length)])})
    }
  }
  const carMat=new T.ShaderMaterial({name:'Aerocar',uniforms:shared,vertexShader:carVertex,fragmentShader:carFragment})
  function fleet(geometry,material,count,name){
    const mesh=new T.InstancedMesh(geometry,material,Math.max(count,1))
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0,new T.Color(1,1,1))
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.name=name
    mesh.count=0
    scene.add(mesh)
    return mesh
  }
  const commuters=[fleet(props.Aerocar,carMat,cars.length,'Sky lanes'),
    fleet(props.AerocarLow,carMat,cars.length,'Sky lanes distant')]
  const streakGeo = new T.PlaneGeometry(1, 1)
  streakGeo.translate(-.5, 0, 0)
  const streaks = new T.InstancedMesh(streakGeo, beam(new T.ShaderMaterial({name:'Light trails', side:T.DoubleSide,
    vertexShader:streakVertex, fragmentShader:streakFragment})), Math.max(cars.length*2,2))
  const hues = new Float32Array(Math.max(2,cars.length*2)*4)
  for (let i=0; i<cars.length*2; i++) hues[i*4+2] = i%2 ? 1 : 0
  streakGeo.setAttribute('lane', new T.InstancedBufferAttribute(hues, 4))
  streaks.frustumCulled = false
  streaks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(streaks)

  // ---- Mech dragons on wide loops above the skyline.
  const loop=(cx,cz,rx,rz,base,margin)=>{
    const heights=[]
    const samples=64
    const stride=Math.max(rx,rz)*Math.PI/samples
    for(let i=0;i<samples;i++){
      const t=i/samples*Math.PI*2
      // Cover each sample interval as well as the full wing and tail.
      heights.push(Math.max(base,roof(cx+Math.cos(t)*rx,cz+Math.sin(t)*rz,margin+stride)+12))
    }
    // Distribute climbs across the route. A single crown must never cause
    // a vertical jump immediately before or after a fly-by.
    const maxChange=Math.min(rx,rz)*Math.PI*.6/samples
    for(const dir of [1,-1]){
      let last=0
      for(let k=0;k<samples*2;k++){
        const i=(samples*2+dir*k)%samples
        last=heights[i]=Math.max(heights[i],last-maxChange)
      }
    }
    return {cx,cz,rx,rz,heights}
  }
  const heightOn=(path,t)=>{
    const n=path.heights.length, f=((t/(Math.PI*2))%1+1)%1*n
    const i=Math.floor(f), w=f-i
    const a=path.heights[i%n], b=path.heights[(i+1)%n]
    return a+(b-a)*w
  }
  const [mx,mz]=islands[0].label,[vx,vz]=islands[1].label,[kx,kz]=islands[2].label
  const dragons=[
    {path:loop(mx,294,420,387,343,67),speed:.013,phase:4.76,scale:2.55},
    {path:loop(mx-137,mz+215,511,327,269,48),speed:-.016,phase:2.4,scale:1.82},
    {path:loop(vx,vz,658,261,318,54),speed:-.012,phase:1.12,scale:2.1},
    {path:loop(kx,kz,461,521,331,64),speed:.014,phase:3.52,scale:2.46}
  ].map(d => {
    const material = new T.ShaderMaterial({name:'Mech dragon', uniforms:{...shared, flap:{value:0}, phase:{value:0}},
      vertexShader:dragonVertex, fragmentShader:dragonFragment})
    const mesh = new T.Mesh(props.Dragon, material)
    // The deformed wings stay inside the model's conservative sphere.
    props.Dragon.boundingSphere ??= new T.Sphere(new T.Vector3(),34)
    props.DragonLow.boundingSphere ??= new T.Sphere(new T.Vector3(),34)
    mesh.scale.setScalar(d.scale)
    mesh.name = 'Mech dragon'
    scene.add(mesh)
    return {...d, mesh, material}
  })

  // ---- Airships with advertising screens.
  const ships = [
    {path:loop(mx+260,-60,260,200,215,25),speed:.007,phase:1},
    {path:loop(mx-460,mz,300,220,240,25),speed:-.006,phase:3},
    {path:loop(mx+480,mz+186,220,260,200,25),speed:.008,phase:5},
    {path:loop(vx+290,vz+24,451,199,175,25),speed:-.005,phase:4},
    {path:loop(kx,kz,246,377,207,25),speed:.006,phase:2}
  ].map((s, i) => {
    const material = new T.ShaderMaterial({name:'Airship', uniforms:{...shared, channel:{value:i%2}},
      vertexShader:shipVertex, fragmentShader:shipFragment})
    const mesh = new T.Mesh(props.Airship, material)
    mesh.name = 'Airship'
    scene.add(mesh)
    return {...s, mesh}
  })

  // ---- Searchlights sweeping from the tallest roofs: soft shafts that
  // turn about their own axis to face the camera, so no rim is ever drawn.
  const shaftGeo = new T.PlaneGeometry(1, 1)
  shaftGeo.translate(.5, 0, 0)
  // Plain additive light: the renderer's shaft blending marks alpha, and
  // its ray pass then rules dashed lines along long thin beams.
  const shaftMat = glow(new T.ShaderMaterial({name:'Searchlight', side:T.DoubleSide,
    vertexShader:shaftVertex, fragmentShader:shaftFragment}))
  const origins = []
  for (let tries=0; tries<740 && origins.length<14; tries++) {
    const x=bounds.west+rand()*(bounds.east-bounds.west), z=bounds.north+rand()*(bounds.south-bounds.north)
    const h = roof(x, z, .5)
    if (h < 95 || origins.some(o => Math.hypot(o.x-x, o.z-z) < 220)) continue
    origins.push({x, z, y:h+1, phase:rand()*6.3, rate:.05+rand()*.06, tilt:.3+rand()*.3, warm:rand()<.6})
  }
  const shafts = new T.InstancedMesh(shaftGeo, shaftMat, Math.max(1, origins.length))
  shafts.count = origins.length
  const shaftTone = new Float32Array(Math.max(8, origins.length))
  origins.forEach((o, i) => shaftTone[i] = o.warm ? 1 : 0)
  shaftGeo.setAttribute('tone', new T.InstancedBufferAttribute(shaftTone, 1))
  shafts.frustumCulled = false
  shafts.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(shafts)
  const beams = origins

  // ---- Police drones patrolling near the player, each with a scan beam.
  const droneMat=new T.ShaderMaterial({name:'Drone',uniforms:shared,defines:{ROTORS:1},
    vertexShader:carVertex,fragmentShader:carFragment})
  const drones=Array.from({length:8},(_,i)=>({p:new T.Vector3(),target:new T.Vector3(),
    wait:0,yaw:0,ready:false,color:new T.Color(.27,.08+i*.023,.16)}))
  const patrols=[fleet(props.Drone,droneMat,drones.length,'Patrol'),
    fleet(props.DroneLow,droneMat,drones.length,'Patrol distant')]
  const scans = new T.InstancedMesh(shaftGeo, glow(new T.ShaderMaterial({name:'Scan beam', side:T.DoubleSide,
    vertexShader:shaftVertex, fragmentShader:shaftFragment.replace('*.11;', '*.2;')})), drones.length)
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
  // Reuse all billboard and instance scratch vectors. Keep the packed
  // instance arrays contiguous so both LODs can share one material.
  const xAxis=new T.Vector3(), yAxis=new T.Vector3(), zAxis=new T.Vector3(), tail=new T.Vector3()
  const groups=[...commuters,...patrols]
  function instance(mesh,tint){
    mesh.setMatrixAt(mesh.count,m)
    mesh.setColorAt(mesh.count++,tint)
  }
  function billboard(point,direction,eye,length,width){
    xAxis.copy(direction)
    yAxis.subVectors(eye,point).cross(xAxis).normalize()
    zAxis.crossVectors(xAxis,yAxis)
    m.makeBasis(xAxis.multiplyScalar(length),yAxis.multiplyScalar(width),zAxis)
    m.setPosition(point)
  }

  ctx.tick((t, dt, camera, player) => {
    // Cars along their lanes, fading in and out at the ends of each run.
    for(const mesh of groups)mesh.count=0
    streaks.count=0
    cars.forEach(car=>{
      const {lane} = car
      const length = lane.end-lane.start
      const run = ((car.offset*length + car.dir*car.speed*t) % length + length) % length
      const along = lane.start + run
      const edge = Math.min(run, length-run)
      const grow = Math.min(1, edge/25)
      const bob = Math.sin(t*1.3+car.bob)*.35
      if (lane.axis === 'x') pos.set(along, lane.y+bob, lane.c+car.side)
      else pos.set(lane.c+car.side, lane.y+bob, along)
      const distance=pos.distanceToSquared(camera.position)
      if(distance>1200**2||!ctx.inView(pos,22))return
      const yaw = lane.axis === 'x' ? (car.dir > 0 ? Math.PI/2 : -Math.PI/2) : (car.dir > 0 ? 0 : Math.PI)
      e.set(0, yaw, Math.sin(t*.7+car.bob)*.04, 'YXZ')
      q.setFromEuler(e)
      s.setScalar(grow)
      m.compose(pos, q, s)
      instance(commuters[distance<125**2?0:1],car.color)
      if(distance>340**2)return
      // Two trails: red behind, white ahead dimmer.
      dir.set(lane.axis === 'x' ? car.dir : 0, 0, lane.axis === 'z' ? car.dir : 0)
      for (let j=0; j<2; j++) {
        const back = j === 1
        const length = back ? 16+car.speed*.35 : 6
        tail.copy(pos).addScaledVector(dir,back?-2.38:2.38)
        tail.y+=back?.489:.52
        billboard(tail,dir,camera.position,(back?1:-1)*length*grow,1.1*grow)
        streaks.setMatrixAt(streaks.count++,m)
      }
    })
    streaks.instanceMatrix.needsUpdate = true

    for (const d of dragons) {
      const angle = d.phase + d.speed*t*6.283
      const {cx, cz, rx, rz} = d.path
      pos.set(cx+Math.cos(angle)*rx, heightOn(d.path, angle)+Math.sin(t*.4+d.phase)*14, cz+Math.sin(angle)*rz)
      const ahead = d.speed > 0 ? 1 : -1
      dir.set(-Math.sin(angle)*rx*ahead, 0, Math.cos(angle)*rz*ahead).normalize()
      d.mesh.position.copy(pos)
      const distance=pos.distanceToSquared(camera.position)
      d.mesh.visible=distance<2100**2
      d.mesh.geometry=distance<690**2?props.Dragon:props.DragonLow
      const climb=heightOn(d.path,angle+ahead*.058)-heightOn(d.path,angle-ahead*.058)
      const pitch=-Math.atan2(climb,.116*Math.hypot(rx*Math.sin(angle),rz*Math.cos(angle)))
      d.mesh.rotation.set(pitch+.043*Math.cos(t*.64+d.phase),Math.atan2(dir.x,dir.z),-ahead*.18,'YXZ')
      d.material.uniforms.flap.value = t*1.45+d.phase
      d.material.uniforms.phase.value = t*1.2+d.phase
    }

    for (const sh of ships) {
      const angle = sh.phase + sh.speed*t*6.283
      const {cx, cz, rx, rz} = sh.path
      sh.mesh.position.set(cx+Math.cos(angle)*rx, heightOn(sh.path, angle), cz+Math.sin(angle)*rz)
      const distance=sh.mesh.position.distanceToSquared(camera.position)
      sh.mesh.visible=distance<1680**2
      sh.mesh.geometry=distance<420**2?props.Airship:props.AirshipLow
      const ahead = sh.speed > 0 ? 1 : -1
      sh.mesh.rotation.set(0, Math.atan2(-Math.sin(angle)*rx*ahead, Math.cos(angle)*rz*ahead), 0)
    }

    origins.forEach((o, i) => {
      const yaw = o.phase + t*o.rate*6.283
      const lean = o.tilt + .18*Math.sin(t*.21+o.phase)
      dir.set(Math.sin(yaw)*Math.sin(lean), Math.cos(lean), Math.cos(yaw)*Math.sin(lean))
      pos.set(o.x, o.y, o.z)
      billboard(pos,dir,camera.position,520,46)
      shafts.setMatrixAt(i, m)
    })
    shafts.instanceMatrix.needsUpdate = true

    // Drones pick a new hover spot near the player when they arrive or are
    // blocked, and only along paths that clear every shape.
    scans.count=0
    drones.forEach((d,i)=>{
      d.wait-=dt
      const far=!d.ready||d.p.distanceToSquared(player)>190**2
      if(d.wait<=0||(d.ready&&far)){
        if(far)d.ready=false
        for(let k=0;k<6;k++){
          const r=25+rand()*70,angle=rand()*6.283
          const x=player.x+Math.cos(angle)*r,z=player.z+Math.sin(angle)*r
          const y=Math.max(player.y,0)+8+rand()*24
          if(far){
            // Start above a real roof. Never teleport into a tower when the
            // pilot jumps districts or descends below the roof line.
            const height=Math.max(roof(x,z,2.8)+5,y)
            if(height-player.y>123)continue
            d.target.set(x,height,z)
            d.p.copy(d.target).addScaledVector(up,11)
            d.ready=true
            break
          }
          a.set(x,y,z)
          if(motor.cast(d.p,a,1.85,false)>=d.p.distanceTo(a)-.05){
            d.target.copy(a)
            break
          }
        }
        d.wait=d.ready ? 2.5+rand()*4 : .25
      }
      if(!d.ready||d.p.distanceToSquared(player)>190**2)return
      dir.subVectors(d.target,d.p)
      const gap=dir.length()
      if(gap>.01)d.p.addScaledVector(dir,Math.min(1,dt*.8))
      if(gap>.5)d.yaw=Math.atan2(dir.x,dir.z)
      e.set(Math.min(.35,gap*.01),d.yaw,Math.sin(t*2+i)*.05,'YXZ')
      q.setFromEuler(e)
      pos.copy(d.p).addScaledVector(up,Math.sin(t*1.7+i)*.3)
      m.compose(pos,q,s.setScalar(1.6))
      instance(patrols[pos.distanceToSquared(camera.position)<74**2?0:1],d.color)
      // Sweep down from the lens. Terminate at the first solid surface.
      tail.set(0,-.23,.57).applyQuaternion(q).add(pos)
      dir.set(.35*Math.sin(t*.9+i),-1,.35*Math.cos(t*.7+i)).normalize()
      const length=motor.cast(tail,b.copy(tail).addScaledVector(dir,30),.1,false)
      billboard(tail,dir,camera.position,length,length*.22)
      scans.setMatrixAt(scans.count++,m)
    })
    for(const mesh of groups){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor.needsUpdate=true
    }
    scans.instanceMatrix.needsUpdate = true

    // The far curtain of rain follows the weather setting.
    rain.visible = (u.rain?.value ?? 1) > .5
    rainMat.uniforms.eye.value.copy(camera.position)
  })
  const report = {lanes:used.length, candidates:lanes.reduce((n,pool)=>n+pool.length,0), cars:cars.length, dragons, ships, beams:beams.length}
  ctx.neo = report
  return report
}
