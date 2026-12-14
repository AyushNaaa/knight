import {fauna} from './fauna.js'
import * as T from 'three'
import {aerial} from '../render/aerial.js'

// Nature taking the city back: gardens and trees on flat roofs, vines down
// the walls, waterfalls pouring off tall towers into the streets, and bats
// wheeling around the highest crowns. Spots are found by probing the city's
// collision shapes, so everything sits on a real roof or edge.

const foliageVertex = /* glsl */`
uniform float time;
attribute float _part;
varying float part;
varying vec3 vN, vP;
varying float tone;
void main(){
  part=_part;
  mat4 m=modelMatrix*instanceMatrix;
  vec3 p=position;
  // Leaves move in the wind, more toward the top.
  float sway=sin(time*1.7+m[3].x*.3+m[3].z*.2+p.y)*.06*p.y*(_part<.5?1.:.2);
  p.x+=sway; p.z+=sway*.6;
  vN=normalize(mat3(m)*normal);
  vec4 w=m*vec4(p,1.);
  vP=w.xyz;
  tone=fract(m[3].x*.137+m[3].z*.071);
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const foliageFragment = /* glsl */`
uniform float time, night;
uniform vec3 sun;
${aerial}
varying float part;
varying vec3 vN, vP;
varying float tone;
float hash3(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
float vnoise(vec3 p){
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  float a=mix(hash3(i),hash3(i+vec3(1.,0.,0.)),f.x);
  float b=mix(hash3(i+vec3(0.,1.,0.)),hash3(i+vec3(1.,1.,0.)),f.x);
  float c=mix(hash3(i+vec3(0.,0.,1.)),hash3(i+vec3(1.,0.,1.)),f.x);
  float d=mix(hash3(i+vec3(0.,1.,1.)),hash3(i+vec3(1.,1.,1.)),f.x);
  return mix(mix(a,b,f.y),mix(c,d,f.y),f.z);
}
float clumps(vec3 p){
  return 1.-abs(vnoise(p)*2.-1.)*.7-vnoise(p*2.3)*.3;
}
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  // Three kinds: deep green, magenta blossom, and a bioluminescent strain.
  vec3 leaf=tone<.55?mix(vec3(.05,.2,.1),vec3(.09,.26,.12),tone*1.8):
    tone<.8?vec3(.32,.05,.16):vec3(.03,.2,.24);
  vec3 base=part<.5?leaf:vec3(.06,.035,.03);
  // Leaf clumps break the round canopy into tufts.
  float cl=clumps(vP*1.6);
  float tuft=smoothstep(.15,.75,cl);
  vec3 n=normalize(N+(vec3(hash3(floor(vP*1.6)),hash3(floor(vP*1.6)+3.),hash3(floor(vP*1.6)+5.))-.5)*.9*(part<.5?1.:0.));
  float key=dot(n,sun);
  float band=smoothstep(-.05,.12,key);
  float sky=n.y*.5+.5;
  vec3 c=base*(.45+.45*sky)*(1.-.45*tuft*(part<.5?1.:0.));
  c+=base*vec3(1.1,.85,.8)*band*.9;
  float rim=pow(1.-max(dot(N,V),0.),2.5);
  c+=mix(vec3(.1,.6,.55),vec3(1.,.25,.45),sky)*rim*.3;
  if(part<.5){
    float glow=tone>.8?1.:tone>.55?.35:.0;
    float mote=step(.93,hash3(floor(vP*4.)))*(.5+.5*sin(time*2.5+hash3(floor(vP*4.))*20.));
    c+=mix(vec3(.3,1.6,1.4),vec3(1.6,.35,.8),step(.55,tone)*step(tone,.8))*mote*(.25+glow);
    c+=vec3(.05,.35,.4)*glow*(1.-tuft)*.4;
  }
  gl_FragColor=vec4(air(c,vP),1.);
}`

const cardVertex = /* glsl */`
uniform float time;
attribute vec3 cen;
attribute vec3 face;
varying vec2 vUv;
varying vec3 vN, vP;
varying float tone;
void main(){
  vUv=uv;
  mat4 m=modelMatrix*instanceMatrix;
  vec3 p=position;
  float sway=sin(time*1.6+m[3].x*.31+m[3].z*.17+p.y*1.3)*.08*p.y;
  p.x+=sway; p.z+=sway*.7;
  // Light the cluster as one soft volume: normals from its centre.
  vN=normalize(mat3(m)*normalize(mix(face,position-cen,.8)));
  vec4 w=m*vec4(p,1.);
  vP=w.xyz;
  tone=fract(m[3].x*.137+m[3].z*.071);
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const cardFragment = /* glsl */`
uniform float time, night;
uniform vec3 sun;
${aerial}
varying vec2 vUv;
varying vec3 vN, vP;
varying float tone;
float leafAt(vec2 p, float a){
  vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  return length(q*vec2(1.,2.6))-(.2-.18*abs(q.x)*0.);
}
void main(){
  // Six pointed leaves fanned around the middle of each card.
  vec2 p=vUv-.5;
  float d=1.;
  for(int i=0;i<6;i++){
    float a=float(i)*1.047+tone*3.;
    vec2 o=vec2(cos(a),sin(a))*.2;
    d=min(d,leafAt(p-o,a));
  }
  if(d>0.) discard;
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  if(dot(N,V)<0.) N=-N;
  vec3 leaf=tone<.55?mix(vec3(.05,.19,.09),vec3(.1,.27,.12),tone*1.8):
    tone<.8?vec3(.34,.05,.17):vec3(.03,.21,.25);
  float key=dot(N,sun);
  float band=smoothstep(-.05,.15,key);
  float sky=N.y*.5+.5;
  vec3 c=leaf*(.35+.5*sky)+leaf*vec3(1.1,.85,.8)*band*.85;
  c*=.75+.25*smoothstep(-.2,0.,d+.05);
  float rim=pow(1.-max(dot(N,V),0.),2.);
  c+=mix(vec3(.1,.55,.5),vec3(1.,.25,.45),sky)*rim*.25;
  float glow=tone>.8?1.:tone>.55?.4:0.;
  float mote=step(.9,fract(sin(dot(floor(vP*3.),vec3(12.9,78.2,37.7)))*43758.5))*(.5+.5*sin(time*2.5+vP.x*3.));
  c+=mix(vec3(.3,1.5,1.3),vec3(1.5,.35,.8),step(.55,tone)*step(tone,.8))*mote*glow*.6;
  gl_FragColor=vec4(air(c,vP),1.);
}`

// A cluster of crossed leaf cards around a centre: reads as a soft, leafy
// volume from every side, for a few hundred triangles.
function cluster(cards, center, radius, size, rand) {
  const positions = [], uvs = [], cens = [], faces = [], index = []
  const q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), n = new T.Vector3()
  for (const [cx, cy, cz, r, count] of cards) {
    for (let k=0; k<count; k++) {
      const u = rand()*2-1, t = rand()*6.283, rr = Math.cbrt(rand())*r
      const s = Math.sqrt(1-u*u)
      const at = [cx+s*Math.cos(t)*rr, cy+u*rr*.8, cz+s*Math.sin(t)*rr]
      q.setFromEuler(e.set(rand()*6.283, rand()*6.283, rand()*6.283))
      n.set(0, 0, 1).applyQuaternion(q)
      const base = positions.length/3
      for (const [x, y] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) {
        v.set(x*size, y*size, 0).applyQuaternion(q)
        positions.push(at[0]+v.x, at[1]+v.y, at[2]+v.z)
        uvs.push(x+.5, y+.5)
        cens.push(cx, cy, cz)
        faces.push(n.x, n.y, n.z)
      }
      index.push(base, base+1, base+2, base, base+2, base+3)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setAttribute('cen', new T.Float32BufferAttribute(cens, 3))
  g.setAttribute('face', new T.Float32BufferAttribute(faces, 3))
  g.setIndex(index)
  return g
}

const vineVertex = /* glsl */`
uniform float time;
attribute vec4 hang;   // x,z offset of the root along the wall normal, y length, w phase
varying vec2 vUv;
varying vec3 vP;
void main(){
  vUv=uv;
  mat4 m=modelMatrix*instanceMatrix;
  vec3 p=position;
  float drop=1.-uv.y;
  p.x+=sin(time*1.3+hang.w+drop*4.)*.25*drop*drop;
  vec4 w=m*vec4(p,1.);
  vP=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const vineFragment = /* glsl */`
uniform float night;
uniform vec3 sun;
${aerial}
varying vec2 vUv;
varying vec3 vP;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
void main(){
  // A strand with leaves: thick near the root, ragged toward the tip.
  vec2 cell=floor(vUv*vec2(5.,40.));
  float leaf=step(.35+.5*(1.-vUv.y),h(cell));
  float stem=1.-smoothstep(.04,.09,abs(vUv.x-.5));
  if(max(leaf,stem)<.5) discard;
  vec3 c=mix(vec3(.03,.1,.06),vec3(.06,.16,.08),h(cell+3.))*(.8+.4*vUv.y);
  c+=vec3(.5,.1,.2)*.06;
  gl_FragColor=vec4(air(c,vP),1.);
}`

const fallVertex = /* glsl */`
attribute vec3 flow;
uniform float time;
varying vec3 stream;
void main(){
  stream=flow;
  vec3 w=position;
  float age=flow.y*flow.z-time;
  w.xz+=flow.y*(.09+.35*flow.y)*vec2(sin(4.*age+flow.x*26.),cos(7.*age+flow.x*32.));
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`

const fallFragment = /* glsl */`
uniform float time;
varying vec3 stream;
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float n(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main(){
  float t=stream.y*stream.z-time;
  float u=stream.x;
  float v=stream.y;
  float turbulence=n(vec2(12.*u,t*4.));
  float x=u+.075*(turbulence-.5)*v;
  float edge=smoothstep(0.,.11,min(x,1.-x));
  float strand=n(vec2(63.*x,t*3.));
  float spray=n(vec2(x*119.,t*16.));
  float air=.42*strand+.38*turbulence+.2*spray;
  float foam=smoothstep(.46,.76,air)+.39*smoothstep(.85,1.,v);
  float crest=(1.-smoothstep(0.,.16,v))*(.46+.48*strand);
  vec3 base=mix(vec3(.13,.18,.24),vec3(.55,.42,.53),strand);
  vec3 c=mix(base,vec3(.92,.86,.89),min(1.,foam+crest));
  float a=edge*mix(.84,.21+.64*spray,v)*smoothstep(.04,.17+.24*v,air);
  gl_FragColor=vec4(c,a);
}`

const mistVertex = /* glsl */`
uniform float time;
attribute vec4 puff;     // xyz centre, w seed
varying vec2 vUv;
varying float seed;
void main(){
  vUv=uv;
  seed=puff.w;
  vec3 center=puff.xyz+vec3(sin(time*.3+seed*6.)*3.,mod(time*1.5+seed*20.,18.),cos(time*.25+seed*4.)*3.);
  float size=10.+8.*fract(seed*7.3);
  vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec3 p=center+(right*position.x+up*position.y)*size;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`

const mistFragment = /* glsl */`
varying vec2 vUv;
varying float seed;
void main(){
  float r=length(vUv-.5)*2.;
  float a=(1.-smoothstep(.2,1.,r))*.1;
  gl_FragColor=vec4(vec3(.8,.6,.8)*a,a);
}`

export function wilds(ctx, game, props) {
  const {scene, u} = ctx
  const {motor} = game
  const shared = {time:u.time, night:u.night, sun:u.sun, mist:u.mist}
  const beam = m => ctx.beam ? ctx.beam(m) : m
  const mark = m => ctx.mark ? ctx.mark(m) : m
  let seed = 4242
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)/4294967296
  const a = new T.Vector3(), b = new T.Vector3()
  const roof = (x, z) => 900 - motor.cast(a.set(x, 900, z), b.set(x, -30, z), .3, false)
  const flat = (x, z, h, r=3) => [[r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => Math.abs(roof(x+dx, z+dz)-h) < .35)

  // Alternate between districts so the outer shore and new basin get equal coverage.
  function district(i){
    const [x,z,w,d]=[[-880,-120,1780,1350],[-875,-1250,1800,550],[1130,35,1050,1220]][i%3]
    return [x+w*rand(),z+d*rand()]
  }
  // ---- Sky gardens.
  const spots = []
  for (let tries=0; tries<3200 && spots.length<174; tries++) {
    const [x,z] = district(tries)
    const h = roof(x, z)
    if (h < 28 || h > 300 || !flat(x, z, h, 4)) continue
    if (spots.some(s => Math.hypot(s.x-x, s.z-z) < 45)) continue
    spots.push({x, z, h})
  }
  const plants = {Bush:[], Tree:[]}
  for (const s of spots) {
    const n = 4+Math.floor(rand()*6)
    for (let i=0; i<n; i++) {
      const r = rand()*7, angle = rand()*6.283
      const x = s.x+Math.cos(angle)*r, z = s.z+Math.sin(angle)*r
      const h = roof(x, z)
      if (Math.abs(h-s.h) > .3) continue
      const kind = rand() < .35 ? 'Tree' : 'Bush'
      plants[kind].push({x, y:h, z, scale:(kind === 'Tree' ? .9 : .8)+rand()*.7, yaw:rand()*6.283})
    }
  }
  const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0)
  const leaves = new T.ShaderMaterial({name:'Leaves', side:T.DoubleSide, uniforms:shared,
    vertexShader:cardVertex, fragmentShader:cardFragment})
  const bark = new T.ShaderMaterial({name:'Bark and canopy', uniforms:shared, vertexShader:foliageVertex,
    fragmentShader:foliageFragment})
  const shapes = {
    Bush:cluster([[0, .55, 0, .55, 22], [.35, .45, .2, .35, 8], [-.3, .5, -.2, .35, 8]], null, 0, .85, rand),
    Tree:cluster([[0, 3.9, 0, 1.3, 34], [.9, 3.5, .4, .8, 12], [-.8, 3.4, -.4, .8, 12], [.1, 4.7, -.2, .8, 12]], null, 0, 1.3, rand)
  }
  // Keep each species in three instanced batches and change only instance
  // counts and transforms when the viewer crosses a twelve-metre cell.
  for (const kind in plants) {
    const list = plants[kind]
    const batch = (geometry,material,detail) => {
      const mesh = new T.InstancedMesh(geometry,material,list.length)
      mesh.name = 'Sky garden / '+kind+' / '+detail
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.frustumCulled=false
      scene.add(mesh)
      return mesh
    }
    const near=batch(props[kind],bark,'canopy')
    const far=batch(props[kind+'Low'],bark,'distant')
    const accent=batch(shapes[kind],leaves,'leaves')
    const origin=new T.Vector3(Infinity,0,0)
    ctx.tick((t,dt,camera)=>{
      origin.copy(camera.position)
      near.count=far.count=accent.count=0
      for(const it of list){
        p.set(it.x,it.y,it.z)
        const d=p.distanceToSquared(origin)
        if(d>640**2||!ctx.inView(p,18))continue
        m.compose(p,q.setFromAxisAngle(up,it.yaw),s.setScalar(it.scale))
        const mesh=d<100**2?near:far
        mesh.setMatrixAt(mesh.count++,m)
        if(d<67**2)accent.setMatrixAt(accent.count++,m)
      }
      for(const mesh of [near,far,accent]){
        mesh.visible=mesh.count>0
        if(mesh.visible)mesh.instanceMatrix.needsUpdate=true
      }
    })
  }

  // ---- Vines over the edges near the gardens.
  const vines = []
  for (const sp of spots) {
    for (let k=0; k<4; k++) {
      const angle = k*Math.PI/2+rand()*.5
      const dx = Math.cos(angle), dz = Math.sin(angle)
      // Walk out to the edge of the roof.
      let d = 2
      while (d < 40 && Math.abs(roof(sp.x+dx*d, sp.z+dz*d)-sp.h) < 1) d += 1.5
      if (d >= 40) continue
      const below = roof(sp.x+dx*(d+2), sp.z+dz*(d+2))
      const drop = sp.h-below
      if (drop < 6) continue
      const count = 3+Math.floor(rand()*5)
      for (let i=0; i<count; i++) {
        const side = (rand()-.5)*10
        vines.push({x:sp.x+dx*(d-.4)-dz*side, y:sp.h+.2, z:sp.z+dz*(d-.4)+dx*side,
          yaw:Math.atan2(dx, dz), length:Math.min(drop-1, 5+rand()*20), phase:rand()*6.283})
      }
    }
  }
  if (vines.length) {
    const geometry = new T.PlaneGeometry(1, 1, 1, 8)
    geometry.translate(0, -.5, 0)
    const hang = new Float32Array(vines.length*4)
    const phase=new T.InstancedBufferAttribute(hang,4)
    geometry.setAttribute('hang',phase)
    const mesh = new T.InstancedMesh(geometry, new T.ShaderMaterial({name:'Vines', side:T.DoubleSide, uniforms:shared,
      vertexShader:vineVertex, fragmentShader:vineFragment}), vines.length)
    // Culling one strand at a time would test the same roof up to 28 times.
    const clusters=new Map()
    for(const v of vines){
      const key=Math.floor(v.x/32)+128*Math.floor(v.z/32)
      if(!clusters.has(key))clusters.set(key,{box:new T.Box3(),strands:[]})
      const group=clusters.get(key)
      group.box.expandByPoint(p.set(v.x,v.y-v.length,v.z))
      group.box.expandByPoint(p.set(v.x,v.y,v.z))
      v.matrix=new T.Matrix4().compose(p,q.setFromAxisAngle(up,v.yaw),s.set(.7+rand()*.5,v.length,1))
      group.strands.push(v)
    }
    for(const group of clusters.values())group.sphere=group.box.getBoundingSphere(new T.Sphere())
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    phase.setUsage(T.DynamicDrawUsage)
    ctx.tick((t,dt,camera)=>{
      let changed=false
      for(const group of clusters.values()){
        const {center,radius}=group.sphere
        const visible=center.distanceToSquared(camera.position)<(520+radius)**2&&ctx.inView(center,radius+2)
        if(visible!==group.visible)changed=true
        group.visible=visible
      }
      if(!changed)return
      mesh.count=0
      for(const group of clusters.values()){
        if(!group.visible)continue
        for(const v of group.strands){
          phase.setW(mesh.count,v.phase)
          mesh.setMatrixAt(mesh.count++,v.matrix)
        }
      }
      mesh.visible=mesh.count>0
      mesh.instanceMatrix.needsUpdate=phase.needsUpdate=true
    })
    mesh.name = 'Vines'
    scene.add(mesh)
  }

  // ---- Waterfalls off tall towers.
  const falls = []
  // Find a straight parapet, then test both edges of the falling sheet.
  // Resolve the landing against the surface on its actual ballistic path.
  for (let tries=0; tries<5400 && falls.length<9; tries++) {
    const [x,z] = district(tries)
    const h = roof(x, z)
    if (h<90 || falls.some(f=>Math.hypot(f.x-x,f.z-z)<300)) continue
    const side=Math.floor(rand()*4), dx=[1,0,-1,0][side], dz=[0,1,0,-1][side]
    let d=1
    while(d<50 && Math.abs(roof(x+dx*d,z+dz*d)-h)<1.5)d++
    if(d>=50)continue
    const ex=x+dx*d,ez=z+dz*d
    const width=9+rand()*9
    const bank=(r,out)=>roof(ex+dx*out-dz*r,ez+dz*out+dx*r)
    if(![-.5,0,.5].every(k=>Math.abs(bank(k*width,-1.5)-h)<1.5&&bank(k*width,3)<h-7))continue
    let base=bank(0,12)
    for(let step=0;step<3 && h-base>=60;step++)base=bank(0,2.2*Math.sqrt(2*(h-base)/9.8))
    if(h-base<60 || base< -24)continue
    const reach=2.2*Math.sqrt(2*(h-base)/9.8)
    if(![-.5,0,.5].every(k=>{
      const r=k*width
      const at=(point,u)=>point.set(ex+dx*reach*u-dz*r*(1+.26*u),h-(h-base)*u*u,ez+dz*reach*u+dx*r*(1+.26*u))
      for(let j=1;j<6;j++){
        at(a,j/6)
        at(b,(j+1)/6)
        if(motor.cast(a,b,.45,false)<a.distanceTo(b)-1)return false
      }
      return true
    }))continue
    falls.push({x:ex,z:ez,top:h,base,dx,dz,width})
  }
  const fallMat = mark(new T.ShaderMaterial({name:'Waterfall', side:T.DoubleSide, uniforms:shared,
    vertexShader:fallVertex, fragmentShader:fallFragment}))
  const puffs = []
  for (const f of falls) {
    const rows = 48, cols = 20, width = f.width
    const positions = [], uvs = [], index = []
    const height = f.top-f.base
    for (let j=0; j<=rows; j++) {
      const v = (j/rows)**2
      const out = 2.2*Math.sqrt(2*height*v/9.8)
      const spread = width*(1+.26*Math.sqrt(v))
      for (let i=0; i<=cols; i++) {
        const u2 = i/cols-.5
        positions.push(f.x+f.dx*(out+.3)-f.dz*u2*spread, f.top-.2-height*v, f.z+f.dz*(out+.3)+f.dx*u2*spread)
        uvs.push(i/cols, Math.sqrt(v), Math.sqrt(2*height/9.8))
        if (i && j) {
          const c = j*(cols+1)+i
          index.push(c-cols-2, c-cols-1, c-1, c-cols-1, c, c-1)
        }
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('flow', new T.Float32BufferAttribute(uvs, 3))
    geometry.setIndex(index)
    const mesh = new T.Mesh(geometry, fallMat)
    mesh.name = 'Waterfall'
    scene.add(mesh)
    const footX = f.x+f.dx*(2.2*Math.sqrt(2*height/9.8)), footZ = f.z+f.dz*(2.2*Math.sqrt(2*height/9.8))
    for (let k=0; k<24; k++) puffs.push(footX+(rand()-.5)*26, f.base+1, footZ+(rand()-.5)*26, rand())
  }
  if (puffs.length) {
    const geometry = new T.InstancedBufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    geometry.setAttribute('puff', new T.InstancedBufferAttribute(new Float32Array(puffs), 4))
    geometry.instanceCount = puffs.length/4
    const mist = new T.Mesh(geometry, beam(new T.ShaderMaterial({name:'Spray', uniforms:shared,
      vertexShader:mistVertex, fragmentShader:mistFragment})))
    mist.frustumCulled = false
    scene.add(mist)
  }

  // ---- Bats around the highest crowns, starting with the summit.
  const roosts = [{x:94, y:478, z:294}]
  for (let tries=0; tries<600 && roosts.length<10; tries++) {
    const [x,z] = district(tries)
    const h = roof(x, z, .5)
    if (h > 170 && roosts.every(r => Math.hypot(r.x-x, r.z-z) > 300)) roosts.push({x, y:h+12, z})
  }
  const life=fauna(ctx,game,roosts)
  ctx.wilds = {gardens:spots.length, trees:plants.Tree.length, bushes:plants.Bush.length,
    vines:vines.length, falls, bats:life.bats, robots:life.robots, ready:life.ready, spots, roosts}
  return ctx.wilds
}
