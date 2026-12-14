import * as T from 'three'

// One continuous pleated cape stored in the shoulder fairings. On deployment
// the spars telescope outward, then lock into a swept glider. The shoulders
// set the wing frame. Roll, brakes and airspeed flex the outer panels.
const COLS = 48, ROWS = 14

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
  float u=abs(vUv.x*2.-1.), w=vUv.y;
  float ribDist=abs(fract(u*4.+.5)-.5);
  float rib=1.-smoothstep(.026,.062,ribDist);
  float seam=1.-smoothstep(.004,.012,abs(ribDist-.075));
  float spar=1.-smoothstep(.065,.105,w);
  float hem=smoothstep(.944,.98,w);
  float key=clamp(dot(N,sun)*.5+.5,0.,1.);
  float through=pow(1.-ndv,2.)*.44+.33*clamp(-dot(V,sun),0.,1.);
  float band=smoothstep(.053,.062,u)*smoothstep(.04,.13,w);
  float fold=.73+.27*cos(u*25.13274);
  float weave=sin(241.*u)*sin(112.*w)*(1.-smoothstep(.003,.009,fwidth(u)));
  vec3 red=vec3(.59,.013,.026)*(.49+.68*key+through)*fold;
  red+=vec3(.35,.007,.019)*(1.-w)*(.41+.59*night);
  vec3 carbon=vec3(.021,.016,.022)+vec3(.16,.075,.083)*through;
  vec3 c=mix(carbon,red,band*(.91+.065*weave));
  // Carbon ribs, bright thread and a paired chevron in the central panels.
  c=mix(c,carbon,max(rib,spar));
  float angle=w+u*1.72;
  float v=(1.-smoothstep(.026,.04,abs(angle-.51)))*(1.-smoothstep(.17,.19,u));
  float stitch=(1.-smoothstep(.008,.018,abs(w-.128)))*smoothstep(.25,.78,u);
  c+=vec3(1.,.04,.051)*(hem*.83+stitch+.38*v+.16*seam*open);
  c+=vec3(.42,.38,.4)*pow(max(0.,dot(N,normalize(sun+V))),41.)*(.55+.45*rib);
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
  const origin=at('spine_03',0,1.446,-.132)
  const across=at('spine_03',1,1.446,-.132)
  const back=at('spine_03',0,.446,-.132)
  const above=at('spine_03',0,1.446,-1.132)
  const O=new T.Vector3(), X=new T.Vector3(), A=new T.Vector3(), N=new T.Vector3()
  const geometry=new T.PlaneGeometry(1,1,COLS,ROWS)
  const {position}=geometry.attributes
  position.setUsage(T.DynamicDrawUsage)
  const cloth=new T.Mesh(geometry,new T.ShaderMaterial({
    name:'Membrane', side:T.DoubleSide,
    uniforms:{time:uniforms.time,night:uniforms.night,sun:uniforms.sun,open:{value:0}},
    vertexShader:shared,fragmentShader:membrane
  }))
  cloth.frustumCulled=false
  cloth.visible=false
  cloth.name='Flight cape'
  root.add(cloth)
  let span=0, sweep=0
  const pleats=Array.from({length:COLS+1},(_,i)=>{
    const x=i*2/COLS-1, u=Math.abs(x), fold=Math.sin(u*Math.PI*4)**2
    return {x,u,fold, arc:Math.sin(u*Math.PI), brake:Math.max(0,1-3*Math.abs(u-.64))}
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
  const up = new T.Vector3(0, 1, 0), drift = new T.Vector3()
  const place = (s, out) => out.copy(s.local).applyMatrix4(s.bone.matrixWorld).applyMatrix4(inverse)

  function unfurl(t, dt, speed, open) {
    place(origin,O)
    place(across,X).sub(O)
    place(back,A).sub(O)
    place(above,N).sub(O)
    const air=T.MathUtils.smoothstep(speed,24,88)
    const bank=uniforms.flow.value.dot(X)
    const trim=T.MathUtils.clamp((uniforms.flow.value.dot(N)+3)/18,-1,1)
    // Smooth the loaded spars separately from the thin, faster-moving hem.
    const demand=open*(1.94-.21*air)
    span=dt ? T.MathUtils.damp(span,demand,21,dt) : demand
    sweep=dt ? T.MathUtils.damp(sweep,air,8,dt) : air
    cloth.material.uniforms.open.value=open
    for(let i=0;i<=COLS;i++){
      const {x,u,fold,arc,brake}=pleats[i]
      const across=x*(.145+span)
      const lead=(.29*u+.96*u*u+.19*sweep*u*(1-u))*open
      // The central relief leaves the calves and both exhausts unobstructed.
      const slot=T.MathUtils.smoothstep(u,.05,.24)
      const trailing=(.46+slot*(1.19-.18*arc-.24*u-.15*fold-.12*u*u*u))*open
      const chord=Math.max(.035*open,trailing-lead)
      const loaded=brake*(trim*.096+Math.sign(x)*T.MathUtils.clamp(bank*.015,-.094,.094))
      const pressure=.056*fold+.08*arc
      for(let j=0;j<=ROWS;j++){
        const w=j/ROWS
        const flutter=Math.sin(19*t+x*7-6*w)*(.012+.009*air)*w*w
        const loft=(pressure*Math.sin(w*Math.PI)+loaded*w*w+.12*u*u+flutter)*open
        const y=.022+loft+.032*fold*(1-open)
        world.copy(O).addScaledVector(X,across).addScaledVector(A,lead+w*chord).addScaledVector(N,y)
        position.setXYZ((ROWS-j)*(COLS+1)+i,world.x,world.y,world.z)
      }
    }
    position.needsUpdate=true
    geometry.computeVertexNormals()
  }

  let jet=0
  function update(t,dt,action,velocity) {
    root.updateMatrixWorld(true)
    inverse.copy(root.matrixWorld).invert()
    const aloft=action && (action.mode==='air'||action.mode==='jump') && !action.anchor
    if(!aloft) root.userData.soaring=0
    const open=aloft ? T.MathUtils.smoothstep(root.userData.soaring??0,.03,.98) : 0
    const speed=velocity ? velocity.length() : 0
    cloth.visible=open>.002
    if(cloth.visible) unfurl(t,dt,speed,open)
    else span=sweep=0
    if(dt===0) jet=0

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
      f.cross.quaternion.setFromUnitVectors(up, down.negate())
      const length = .35+.9*Math.min(1.2, jet)
      f.cross.scale.set(1+.4*jet, length, 1+.4*jet)
      f.material.uniforms.power.value = Math.min(1.4, jet)
    }
  }
  return {update}
}
