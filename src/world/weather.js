import {
  DataTexture, FloatType, RedFormat, Vector2, InstancedBufferGeometry, InstancedBufferAttribute,
  Float32BufferAttribute, Mesh, ShaderMaterial, CustomBlending, AddEquation, SrcAlphaFactor, OneFactor, ZeroFactor
} from 'three'

const key='vanta-rain'
const size=64, sea=-22.2

// The preference should also work in a frame that cannot use localStorage.
export function rainSetting(uniform,storage=()=>localStorage){
  let active=true
  try { active=storage().getItem(key)!=='off' } catch {}
  uniform.value=+active
  return {
    get enabled(){return active},
    toggle(){
      active=!active
      uniform.value=+active
      try { storage().setItem(key,active?'on':'off') } catch {}
    }
  }
}

// A rolling square of one-metre rain catchments, aligned to the world grid.
// Even from a moving car this only changes after several metres of travel.
// Fill from the collision grid, including bridge grades and elevated tracks.
export function catchments(){
  const heights=new Float32Array(size*size)
  const map=new DataTexture(heights,size,size,RedFormat,FloatType)
  map.userData.dynamic=true
  const origin=new Vector2(Infinity,Infinity)
  const nearby=[]
  function update(geo,eye){
    const x=Math.floor(eye.x/6)*6-size/2+3,z=Math.floor(eye.z/6)*6-size/2+3
    if(origin.x===x&&origin.y===z)return
    origin.set(x,z)
    heights.fill(sea)
    for(const s of geo.query(x,z,x+size,z+size,nearby,sea)){
      if(s.dynamic||s.w<.6||s.d<.6||s.tag==='trim'||(!s.camera&&!s.player))continue
      const x0=Math.max(0,Math.ceil(s.minX-x-.5)),x1=Math.min(size-1,Math.floor(s.maxX-x-.5))
      const z0=Math.max(0,Math.ceil(s.minZ-z-.5)),z1=Math.min(size-1,Math.floor(s.maxZ-z-.5))
      for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
        const index=j*size+i
        if(s.maxY<=heights[index])continue
        const dx=x+i+.5-s.x,dz=z+j+.5-s.z
        if(s.r?dx*dx+dz*dz>s.r*s.r:
          Math.abs(dx*s.cos-dz*s.sin)>s.w*.5||Math.abs(dx*s.sin+dz*s.cos)>s.d*.5)continue
        heights[index]=Math.max(heights[index],geo.top(s,x+i+.5,z+j+.5))
      }
    }
    map.needsUpdate=true
  }
  return {origin,map,update}
}

// The vertex shader and both receiving surfaces compute the same instant
// and position of impact. The next drop in the cell falls on another point.
const strike=/* glsl */`
  vec3 seed=fract(vec3(cell.xyx)*vec3(.1031,.103,.0973));
  seed+=dot(seed,seed.yzx+33.33);
  vec3 pulse=fract((seed.xxy+seed.yzz)*seed.zyx);
  float clock=time*(1.07+.29*pulse.z)+pulse.x;
  float age=fract(clock);
  vec2 impact=cell+.24+.52*fract(pulse.yz+floor(clock)*vec2(.61803,.38197));
`

// Fade the wave as it approaches a pixel. The two crests have opposite
// slopes, so each bends the reflection in a different direction.
export const rainRings=/* glsl */`
  vec2 tilt=vec2(0.);
  float crest=0.;
  if(rain>.001 && distance(cameraPosition,site)<23.){
    vec2 cell=floor(site.xz);
    float roof=textureLod(rainHeights,(cell+.5-rainOrigin)/${size}.,0.).r;
    if(site.y+.16>=roof){
      ${strike}
      vec2 delta=site.xz-impact;
      float radius=length(delta);
      float front=radius-.51*age;
      float wake=1.-smoothstep(.05,.42,age);
      float strength=rain*wake*(1.-smoothstep(10.,23.,distance(cameraPosition,site)));
      float outer=1.-smoothstep(.004,.026,abs(front));
      float inner=1.-smoothstep(.003,.021,abs(front+.038));
      crest=(outer+.41*inner)*strength;
      tilt=delta/max(.016,radius)*(outer-inner)*strength;
    }
  }
`

const vertexShader=/* glsl */`
uniform float time, rain;
uniform sampler2D rainHeights;
uniform vec2 rainOrigin;
attribute vec2 offset;
varying vec2 brush;
varying float strength;
void main(){
  vec2 cell=floor(cameraPosition.xz)+offset;
  ${strike}
  float roof=textureLod(rainHeights,(cell+.5-rainOrigin)/${size}.,0.).r;
  // Fall at roughly terminal velocity for a large drop. Above tall towers
  // wrap the top of the column with the eye, without attaching it to the lens.
  float height=(1.-age)*7.8;
  float cycle=max(0.,floor((cameraPosition.y-roof-height+3.9)/7.8));
  // Adjacent columns of falling drops occupy the same world grid.
  // Follow the next cycle's impact point as the upper drop descends.
  float layer=step(.5,-position.z);
  height+=7.8*(cycle+layer);
  vec2 wind=vec2(.139,.052)+.036*sin(vec2(.43,.19)*time+cell*.13);
  vec2 next=cell+.24+.52*fract(pulse.yz+(floor(clock)+1.+cycle+layer)*vec2(.61803,.38197));
  vec2 at=next-wind*height;
  float y=roof+height;
  float size=.006+.004*pulse.z;
  vec3 line=vec3(-wind.x,1.,-wind.y)*(.14+.13*pulse.x);
  float gain=.18-.04*layer;
  if(position.z>0.){
    // A short recoil arcs out from the exact strike point.
    float t=min(1.,age*5.6);
    vec2 kick=(pulse.xy-.5)*.27;
    at=impact+kick*t;
    y=roof+.009+.19*t*(1.-t);
    gain=.42*(1.-t);
    size=.012;
    line=vec3(kick.x,.19-.38*t,kick.y)*.1;
  }
  vec3 center=vec3(at.x,y,at.y);
  float d=distance(center,cameraPosition);
  strength=gain*rain*smoothstep(2.4,6.,d)*(1.-smoothstep(12.,25.,d));
  if(strength<.001){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  vec3 side=cross(line,cameraPosition-center);
  side*=inversesqrt(max(dot(side,side),.000001));
  vec3 p=center+line*position.y+side*position.x*size;
  brush=position.xy;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`

const fragmentShader=/* glsl */`
varying vec2 brush;
varying float strength;
void main(){
  float a=strength*(1.-abs(brush.x))*(1.-brush.y*.86);
  gl_FragColor=vec4(vec3(.92,.66,.81)*a,a);
}`

export function weather(ctx){
  const {u}=ctx
  const field=catchments()
  const setting=rainSetting(u.rain)
  // Fill the shared uniforms in place: the city's materials already hold them.
  u.rainOrigin.value=field.origin
  u.rainHeights.value=field.map
  // Attach after the motor has built its spatial index. This is independent
  // of the optional model pack and runs even if it cannot be downloaded.
  function attach(geo){
    const geometry=new InstancedBufferGeometry()
    const positions=[],index=[],offsets=[]
    for(const kind of (ctx.low?[0,1]:[0,1,-1])){
      const base=positions.length/3
      positions.push(-1,0,kind, 1,0,kind, 1,1,kind, -1,1,kind)
      index.push(base,base+1,base+2,base,base+2,base+3)
    }
    const radius=ctx.low?17:25
    for(let x=-radius;x<=radius;x++)for(let z=-radius;z<=radius;z++){
      if(x*x+z*z<=(radius+1)**2)offsets.push(x,z)
    }
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
    geometry.setAttribute('offset',new InstancedBufferAttribute(new Float32Array(offsets),2))
    geometry.setIndex(index)
    geometry.instanceCount=offsets.length/2
    const {time,rain,rainOrigin,rainHeights}=u
    // Plain additive light that keeps the figure mask in alpha. The shaft
    // blend would have the ray pass rule each streak as a dashed line.
    const material=new ShaderMaterial({name:'Rain',
      uniforms:{time,rain,rainOrigin,rainHeights},vertexShader,fragmentShader,
      transparent:true,depthWrite:false,blending:CustomBlending,blendEquation:AddEquation,
      blendSrc:SrcAlphaFactor,blendDst:OneFactor,blendSrcAlpha:ZeroFactor,blendDstAlpha:OneFactor})
    const mesh=new Mesh(geometry,material)
    mesh.frustumCulled=false
    mesh.name='Rain'
    ctx.scene.add(mesh)
    ctx.tick((t,dt,camera)=>{
      mesh.visible=setting.enabled
      if(mesh.visible)field.update(geo,camera.position)
    })
  }
  return {setting,attach}
}

// Wet ground: flat surfaces darken and take a sheen of the red sky; within
// reach of the eye, rings open where each drop strikes. Needs site, n, eye,
// dist and lit in scope.
export const wetGround=/* glsl */`
  if(rain>.001){
    float level=smoothstep(.8,.96,n.y);
    float soak=rain*level*(1.-smoothstep(260.,900.,dist));
    if(soak>.001){
      vec3 R=reflect(-eye,n);
      float fres=.05+.95*pow(1.-clamp(dot(eye,n),0.,1.),5.);
      vec3 skyR=mix(vec3(.05,.008,.02),vec3(.55,.05,.13),clamp(R.y*1.6,0.,1.));
      lit=mix(lit,lit*.6,soak);
      lit+=skyR*fres*soak*.85;
      // Lamps and neon smear into long vertical streaks on the wet ground.
      if(dist<80.){
        vec3 Rg=reflect(-eye,vec3(0.,1.,0.));
        vec2 hR=normalize(Rg.xz+1e-5);
        for(int i=0;i<6;i++){
          if(i>=lightCount)break;
          vec3 L=lantern[i].xyz-site;
          float d2=dot(L,L);
          vec3 dl=L*inversesqrt(d2+.001);
          float side=1.-dot(hR,normalize(dl.xz+1e-5));
          float rise=Rg.y-dl.y;
          float streak=exp(-side*side*6.e6)*exp(-rise*rise*14.);
          vec3 lamp=min(flare[i].rgb*flare[i].w,vec3(2.));
          lit+=lamp*streak*soak*(.04+.2*fres)*(1.-smoothstep(40.,80.,dist));
        }
      }
      if(dist<23.){
        ${rainRings}
        lit+=vec3(.75,.42,.55)*crest*.2*level;
        lit*=1.+.25*(tilt.x+tilt.y)*level;
      }
    }
  }
`

// Rain on open water: rings near the eye, a stipple of dimples further out.
export const wetWater=/* glsl */`
  if(rain>.001){
    float n2=length(cameraPosition-site);
    ${rainRings}
    c+=vec3(.95,.62,.78)*crest*.55;
    c*=1.+.35*(tilt.x+tilt.y);
    vec2 cellF=floor(site.xz*1.7);
    float hF=fract(sin(dot(cellF,vec2(12.9898,78.233)))*43758.5453);
    float tF=fract(time*1.3+hF*7.);
    float rF=length(fract(site.xz*1.7)-.5-(vec2(hF,fract(hF*13.7))-.5)*.4);
    float w=max(.05,fwidth(rF)*1.5);
    float ringF=(1.-smoothstep(0.,w,abs(rF-tF*.45)))*(1.-tF)*(.06/w);
    float farFade=smoothstep(6.,20.,n2)*(1.-smoothstep(80.,240.,n2));
    c+=vec3(.55,.32,.45)*ringF*farFade*rain*.45;
    c*=1.-.08*rain;
  }
`
