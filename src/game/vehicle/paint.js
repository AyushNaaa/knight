import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'meshoptimizer/decoder'
import {aerial} from '../../render/aerial.js'

const vertexShader = /* glsl */ `
attribute float _part;
varying vec3 P,N,local;
varying float part;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  P=world.xyz;
  local=position;
  N=mat3(modelMatrix)*normal;
  part=_part;
  gl_Position=projectionMatrix*viewMatrix*world;
}`

// A clearcoat layer on the metal, rain-streaked glass and satin carbon.
// Project a moving high-contrast skyline onto the reflected view vector.
// The fine windows and film grain are filtered as the vehicle recedes.
const fragmentShader = /* glsl */ `
uniform vec3 sun;
uniform float night,braking,pulse;
varying vec3 P,N,local;
varying float part;
${aerial}
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.11369,.13787,.09987));
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z);
}
vec3 skyline(vec3 ray){
  float u=atan(ray.x,ray.z)*4.+dot(P.xz,vec2(.029,-.021));
  float h=ray.y*.85+P.y*.002;
  float tower=.12+.56*hash(vec2(floor(u),13.));
  float sky=smoothstep(tower-.018,tower+.022,h);
  float ribbon=1.-smoothstep(.008,.04,abs(fract(u)-.91));
  vec2 pane=vec2(u*6.,h*22.);
  vec2 inset=abs(fract(pane)-.5);
  float window=smoothstep(.3,.93,hash(floor(pane)))*
    (1.-smoothstep(.18,.33,max(inset.x,inset.y)));
  vec3 glass=vec3(.09,.13,.24)+window*vec3(.89,.57,.65)+ribbon*vec3(1.9,.09,.17);
  vec3 cloud=mix(vec3(1.5,.08,.18),vec3(.18,.25,.41),max(ray.y,0.));
  return mix(vec3(.025,.035,.055),mix(glass,cloud,sky),smoothstep(-.24,.08,h));
}
void main(){
  vec3 n=normalize(N),v=normalize(cameraPosition-P);
  float d=length(cameraPosition-P);
  float nv=clamp(dot(n,v),0.,1.);
  float fresnel=pow(1.-nv,4.);
  float exposed=smoothstep(-.86,.94,n.y);
  vec3 r=reflect(-v,n);
  vec3 env=skyline(r);
  int k=int(part+.5);
  vec3 base=vec3(.055,.069,.099);
  float sheen=.185;
  vec3 emit=vec3(0.);
  if(k==1) {
    vec2 uv=vec2(local.z+local.x,local.z-local.x)*148.;
    float twill=sin(uv.x)*sin(uv.y);
    base=vec3(.028,.03,.044)*(.95+.29*twill*(1.-smoothstep(2.,8.,d)));
    sheen=.074;
  }
  if(k==2){base=vec3(.27,.295,.36); sheen=.38;}
  if(k==3){base=vec3(.027,.025,.034); sheen=.036;}
  if(k==4){base=vec3(.012,.027,.061); sheen=.37;
    vec2 streak=local.xz*vec2(202.,74.);
    float drop=step(.886,hash(floor(streak)))*(1.-smoothstep(.06,.23,length(fract(streak)-.5)));
    base+=drop*vec3(.19,.14,.23)*(1.-smoothstep(3.,9.,d));
  }
  if(k==5)emit=vec3(3.56,3.42,3.63);
  if(k==6)emit=vec3(2.6,.033,.086)*(1.+1.21*braking);
  if(k==7){base=vec3(.53,.011,.035); sheen=.146;}
  if(k==8)emit=vec3(1.,.017,.02)*(.23+4.52*braking);
  if(k==9)emit=vec3(2.29,.023,.059)*(.71+.61*pulse);
  if(k==10)emit=vec3(.65,.83,1.56);
  if(k==11){base=vec3(.003,.003,.006); sheen=.009;}
  vec3 key=normalize(vec3(.44,.62,-.61));
  float highlight=pow(max(dot(r,key),0.),51.);
  float line=pow(max(dot(r,normalize(vec3(-.72,.61,.12))),0.),12.);
  vec3 color=base*(vec3(.35,.33,.58)+vec3(.93,.78,.76)*exposed);
  color+=(.48+.52*exposed)*sheen*(env*(.42+fresnel*2.9)
     +highlight*vec3(3.96,3.64,3.87)+line*vec3(3.,.14,.29));
  color+=fresnel*mix(vec3(.075,.116,.163),vec3(.87,.054,.15),smoothstep(-.9,.9,r.x))*
        min(1.,sheen*6.);
  color=air(color,P)+emit*(1.-smoothstep(95.,310.,d));
  gl_FragColor=vec4(color,0.);
}`

// A single soft contact patch carries both occlusion and projected pools
// of light on wet asphalt. Its footprint pitches along with the road.
function lights(uniforms) {
  const mesh=new T.Mesh(new T.PlaneGeometry(8,17),new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.CustomBlending,
    blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,
    vertexShader:`varying vec2 p;
      void main(){
        p=vec2(position.x,3.5-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 p;
      uniform float braking,reach;
      void main(){
        float x=abs(p.x),y=p.y;
        float shadow=(1.-smoothstep(.83,1.46,x))*(1.-smoothstep(2.,2.94,abs(y)))*.82;
        float head=(1.-smoothstep(.02,.56+.31*max(0.,y-2.),abs(x-.76)))*
          smoothstep(1.82,2.62,y)*(1.-smoothstep(2.,max(2.1,reach),y));
        float rear=(1.-smoothstep(.09,.66,abs(x-.74)))*
          (1.-smoothstep(.05,2.,abs(y+2.64)));
        float edge=(1.-smoothstep(.04,.57,abs(x-1.)))*(1.-smoothstep(.75,1.3,abs(y)));
        if(head+shadow+rear+edge<.001)discard;
        vec3 glow=vec3(.56,.52,.63)*head+vec3(1.,.023,.064)*(rear*(.25+.44*braking)+edge*.13);
        gl_FragColor=vec4(glow,shadow);
      }`
  }))
  mesh.rotation.x=-Math.PI/2
  mesh.position.set(0,.024,3.5)
  return mesh
}

export function bodywork(ctx,scene) {
  const {sun,night,mist}=ctx.u
  const uniforms={sun,night,mist,braking:{value:0},pulse:{value:0},reach:{value:12}}
  const paint=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms})
  const root=new T.Group(),shell=new T.Group()
  root.name='Sable'
  root.add(shell,lights(uniforms))
  function fit(name) {
    const source=scene.getObjectByName(name)
    // Meshopt's decode transform is stored on the node. Bake it once so
    // all pivots and suspension travel are expressed in metres.
    source.updateWorldMatrix(true,false)
    const geometry=source.geometry
    for(const key of ['position','normal']){
      const a=geometry.attributes[key]
      if(!a.normalized&&a.array instanceof Float32Array)continue
      const data=new Float32Array(3*a.count)
      for(let i=0; i<a.count; i++)for(let j=0; j<3; j++)data[3*i+j]=a.getComponent(i,j)
      geometry.setAttribute(key,new T.BufferAttribute(data,3))
    }
    geometry.applyMatrix4(source.matrixWorld)
    const mesh=new T.Mesh(geometry,paint)
    mesh.name=name
    return mesh
  }
  const hull=fit('Hull'),glass=fit('Canopy'),flap=fit('Brake'),tyre=fit('Tyre')
  const hinge=new T.Group()
  hinge.position.set(0,.812,1.31)
  glass.position.copy(hinge.position).negate()
  hinge.add(glass)
  flap.position.set(0,1.032,-2.03)
  shell.add(hull,hinge,flap)
  const wheels=[tyre,tyre.clone(),tyre.clone(),tyre.clone()]
  root.add(...wheels)
  for(const [i,w] of wheels.entries()){
    const side=i%2===0?1:-1
    w.scale.x=side
    w.position.set(.913*side,.465,i<2?1.57:-1.57)
  }
  root.visible=false
  ctx.scene.add(root)
  return {
    root,
    pose(car){
      const {position,yaw,pitch,roll,brake,opening,speed,steer,spin,travel}=car
      root.position.copy(position)
      root.rotation.set(-pitch,yaw,roll,'YXZ')
      shell.position.y=car.heave
      shell.rotation.set(-car.squat,0,car.lean)
      hinge.rotation.x=opening*.89
      flap.rotation.x=.59*brake*Math.min(1,Math.abs(speed)*.069)
      uniforms.braking.value=brake
      uniforms.pulse.value=opening
      uniforms.reach.value=car.reach
      for(let i=0;i<4;i++){
        const wheel=wheels[i]
        wheel.rotation.set(spin,i<2?steer:0,0,'YXZ')
        wheel.position.y=.465+travel[i]
      }
      root.visible=true
    }
  }
}

export async function loadBodywork(ctx) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf=await loader.loadAsync(new URL('../../../out/car.glb',import.meta.url).href)
  return bodywork(ctx,gltf.scene)
}
