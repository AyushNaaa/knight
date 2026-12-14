import * as T from 'three'
import { aerial } from '../render/aerial.js'
import { roads, waterAt } from './atlas.js'
import { walkY } from './street/map.js'
import { loadProps } from './neo.js'

const tau=2*Math.PI
const {abs, cos, sin, min, max, exp, atan2}=Math
const {clamp, smoothstep}=T.MathUtils

// _joint binds each rigid sweeper assembly. The bat shares the same vertex
// layout, but its wing joints bend continuously from shoulder to fingertips.
const vertex=/* glsl */`
attribute float _part, _joint;
attribute vec4 motion;
uniform float time;
varying vec3 surface, world;
varying float part, variant, alert;
mat2 turn(float a) {
  float c=cos(a),s=sin(a);
  return mat2(c,s,-s,c);
}
void main(){
  part=_part;
  alert=motion.z;
  variant=motion.w;
  vec3 p=position,n=normal;
  #ifdef BAT
  if(_joint>.5){
    // Hold a shallow glide between bursts. Fingers lag the downstroke
    // and close towards the wrist as the elbow rises.
    float hand=smoothstep(.26,.64,abs(p.x));
    float burst=mix(.16,1.,smoothstep(-.93,-.38,sin(time*2.5+motion.x)));
    float cycle=time*(21.+motion.y*6.)+motion.x;
    float beat=sin(cycle-.72*hand)*max(burst,alert);
    float grip=smoothstep(-.15,.94,cos(cycle))*hand*burst;
    float side=sign(p.x);
    float angle=(beat*.94+.13-hand*.18)*side;
    mat2 lift=turn(angle);
    p.x*=1.-grip*.18;
    p.z-=.14*grip;
    p.xy=vec2(.027*side,0.)+lift*(p.xy-vec2(.027*side,0.));
    n.xy=lift*n.xy;
  }
  #else
  if(_joint>2.5){
    mat2 yaw=turn(-motion.y);
    p.xz=yaw*p.xz;
    n.xz=yaw*n.xz;
  }else if(_joint>1.5){
    vec2 pivot=vec2(sign(p.x)*.339,.517);
    mat2 spin=turn(time*14.*sign(p.x));
    p.xz=pivot+spin*(p.xz-pivot);
    n.xz=spin*n.xz;
  }else if(_joint>.5){
    vec2 pivot=vec2(.223,-.071);
    mat2 roll=turn(motion.x);
    p.yz=pivot+roll*(p.yz-pivot);
    n.yz=roll*n.yz;
  }
  #endif
  mat4 m=modelMatrix*instanceMatrix;
  surface=normalize(mat3(m)*n);
  vec4 w=m*vec4(p,1.);
  world=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const fragment=/* glsl */`
uniform float time, night;
uniform vec3 sun;
${aerial}
varying vec3 surface, world;
varying float part, variant, alert;
void main(){
  int k=int(part+.5);
  vec3 N=normalize(surface),V=normalize(cameraPosition-world);
  float edge=1.-clamp(dot(N,V),0.,1.);
  float key=smoothstep(.05,.44,dot(N,sun));
  float sky=.5+.5*N.y;
  float sheen=pow(max(0.,dot(normalize(sun+V),N)),21.);
  #ifdef BAT
    vec3 coat=mix(vec3(.022,.012,.017),vec3(.087,.033,.026),variant);
    if(k==1)coat=vec3(.291,.092,.046);
    if(k==2)coat=vec3(.049,.013,.021)+abs(dot(N,sun))*vec3(.087,.014,.012);
    vec3 c=coat*(sky*.45+.58*key+.31)+vec3(.36,.125,.062)*pow(edge,3.)*.61;
    if(k==3)c=vec3(.96,.51,.219)+sheen;
    gl_FragColor=vec4(mix(c,air(c,world),.61),1.);
  #else
    vec3 paint=mix(vec3(.62,.54,.49),vec3(.31,.271,.289),step(.54,variant));
    vec3 base=k==0?paint:k==1?vec3(.055,.046,.057):k==2?vec3(.28,.24,.23):
              k==3?vec3(.57,.026,.037):k==5?vec3(.016,.008,.018):vec3(.021,.018,.023);
    vec3 strip=reflect(-V,N);
    float band=smoothstep(.943,.988,abs(dot(strip,normalize(vec3(.64,.41,.82)))));
    vec3 c=base*(vec3(.36,.26,.31)+vec3(.38,.27,.31)*sky+vec3(.73,.43,.48)*key);
    c+=vec3(.99,.73,.68)*(band*.42+sheen*.54)*(k==7?.08:k==2||k==5?1.:.31);
    c+=mix(vec3(.42,.073,.036),vec3(.48,.41,.43),sky)*pow(edge,3.)*.6;
    float pulse=.67+.33*sin(time*8.+variant*31.);
    if(k==4)c=vec3(2.2,.02,.047)*pulse;
    if(k==6)c=mix(vec3(2.2,1.51,.59),vec3(3.1,.046,.021)*pulse,alert);
    vec3 fogged=air(c,world);
    gl_FragColor=vec4(k==4||k==6?max(fogged,c*.57):fogged,1.);
  #endif
}`

// Keep one batch per model and detail level. Compact only nearby instances
// into each buffer and update just the live portion.
function school(ctx,props,key,count) {
  const {time,night,mist,sun}=ctx.u
  const material=new T.ShaderMaterial({name:key,defines:key==='Bat'?{BAT:1}:{},
    uniforms:{time,night,mist,sun},vertexShader:vertex,fragmentShader:fragment})
  const capacity=max(1,count)
  const batches=[key,key+'Low'].map(name=>{
    const geo=props[name]
    const motion=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
    geo.setAttribute('motion',motion.setUsage(T.DynamicDrawUsage))
    const mesh=new T.InstancedMesh(geo,material,capacity)
    mesh.name=name
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count=0
    mesh.frustumCulled=false
    ctx.scene.add(mesh)
    return mesh
  })
  return {
    begin(){for(const mesh of batches)mesh.count=0},
    put(low,m,x,y,z,w){
      const mesh=batches[low?1:0]
      mesh.setMatrixAt(mesh.count,m)
      mesh.geometry.attributes.motion.setXYZW(mesh.count++,x,y,z,w)
    },
    flush(){
      for(const mesh of batches){
        mesh.visible=mesh.count>0
        if(!mesh.visible)continue
        for(const attrib of [mesh.instanceMatrix,mesh.geometry.attributes.motion]){
          attrib.clearUpdateRanges()
          attrib.addUpdateRange(0,mesh.count*attrib.itemSize)
          attrib.needsUpdate=true
        }
      }
    }
  }
}

// Split each road at actual intersections, rejecting bridges and rivers.
// Fifteen metres at each end leaves room for kerb returns and crossings.
// A sweeper only claims a pavement after a full clearance and ground test.
function routes(motor,rand){
  const robots=[]
  const a=new T.Vector3(),b=new T.Vector3()
  function pavement(x,z){
    a.set(x,walkY+.31,z)
    b.set(x,walkY-.29,z)
    return abs(motor.cast(a,b,.04,false)-.27)<.026
  }
  const streets=roads.filter(r=>!r.bridge)
  for(const road of streets){
    const {x1,z1,x2,z2,width}=road
    const horizontal=z1===z2
    const dx=horizontal?1:0,dz=1-dx
    const first=horizontal?x1:z1,last=horizontal?x2:z2
    const cuts=[first,last]
    for(const cross of streets){
      if(horizontal===(cross.z1===cross.z2))continue
      const at=horizontal?cross.x1:cross.z1
      if(at<=first||at>=last)continue
      if(horizontal?z1>=cross.z1&&z1<=cross.z2:x1>=cross.x1&&x1<=cross.x2)cuts.push(at)
    }
    cuts.sort((a,b)=>a-b)
    for(let i=1;i<cuts.length;i++){
      const length=cuts[i]-cuts[i-1]-32
      if(length<16||rand()>.23)continue
      const offset=cuts[i-1]+16-first
      const side=(rand()<.5?1:-1)*(width*.5+1.77)
      for(const sign of [1,-1]){
        const x=x1+dx*offset-dz*side*sign,z=z1+dz*offset+dx*side*sign
        if(waterAt(x,z))continue
        a.set(x,walkY+.74,z)
        b.set(x+dx*length,a.y,z+dz*length)
        const end=min(length,motor.cast(a,b,.689,false)-.35)
        if(end<13)continue
        if(!pavement(x,z)||!pavement(x+dx*end,z+dz*end)||!pavement(x+dx*end*.5,z+dz*end*.5))continue
        robots.push({x,z,dx,dz,end,along:end*rand(),heading:atan2(dx,dz),turn:0,dir:1,
          spin:0,variant:rand(),speed:0,rate:1.15+rand()*.85,look:0,alert:0,wait:0})
        break
      }
    }
  }
  return robots
}

function rookeries(motor,roosts,rand){
  const a=new T.Vector3(),b=new T.Vector3()
  return roosts.map(({x,y,z})=>{
    // The ring is 24 ± 5 m. Each swept probe covers the entire formation
    // and the space between two samples, including a folded wing at either edge.
    const ceiling=[]
    for(let i=0;i<24;i++){
      const angle=tau*i/24
      a.set(x+24*cos(angle),900,z+24*sin(angle))
      b.set(a.x,-20,a.z)
      ceiling.push(max(y,900-motor.cast(a,b,8.7,false)+3))
    }
    // Bound the steepness of the climb over a neighbouring roof.
    for(const dir of [-1,1]){
      let floor=0
      for(let j=0;j<48;j++){
        const k=(48+j*dir)%24
        ceiling[k]=floor=max(ceiling[k],floor-2.35)
      }
    }
    const bats=Array.from({length:36},()=>({
      angle:rand()*tau,speed:(rand()<.28?-1:1)*(.33+rand()*.32),
      radius:20+rand()*8,lift:rand()*10,phase:rand()*tau,variant:rand(),alert:0
    }))
    return {x,z,ceiling,bats}
  })
}

function service(ctx,props,robots){
  const machines=school(ctx,props,'Sweeper',robots.length)
  const footprint=new T.PlaneGeometry(1.74,1.96).rotateX(-Math.PI/2).translate(0,.012,.07)
  const shadows=new T.InstancedMesh(footprint,new T.ShaderMaterial({
    name:'Brush contact',transparent:true,depthWrite:false,blending:T.CustomBlending,
    blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,
    vertexShader:/* glsl */`
      varying vec2 at;
      void main(){
        at=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:/* glsl */`
      varying vec2 at;
      void main(){ gl_FragColor=vec4(.01,.003,.009,.66*(1.-smoothstep(.16,1.,dot(at,at)))); }`
  }),max(1,robots.length))
  shadows.name='Sweeper contact'
  shadows.frustumCulled=false
  shadows.count=0
  shadows.instanceMatrix.setUsage(T.DynamicDrawUsage)
  ctx.scene.add(shadows)
  const p=new T.Vector3(),m=new T.Matrix4()
  ctx.tick((t,dt,camera,player)=>{
    machines.begin()
    shadows.count=0
    for(const r of robots){
      p.set(r.x+r.dx*r.along,walkY,r.z+r.dz*r.along)
      const distance=p.distanceToSquared(camera.position)
      if(distance>158**2)continue
      const dx=player.x-p.x,dz=player.z-p.z
      const gap=p.distanceTo(player)
      const ahead=r.dir*(dx*r.dx+dz*r.dz)
      const blocked=gap<4.7&&ahead>.04
      r.alert+=((1-smoothstep(gap,3.,10.))-r.alert)*(1-exp(-dt*5))
      // Slow down to give the pilot room and turn away if the way stays
      // blocked. The head tracks independently while the chassis turns.
      const remaining=r.dir>0?r.end-r.along:r.along
      if(r.turn>0){
        r.turn=max(0,r.turn-dt)
        if(!r.turn){
          r.heading=(r.heading+Math.PI)%tau
          r.dir*=-1
        }
      }else{
        r.wait=blocked?r.wait+dt:0
        const target=blocked?0:min(r.rate,remaining*3.5)
        r.speed+=(target-r.speed)*(1-exp(-dt*(blocked?11:5)))
        const travel=min(r.speed*dt,remaining)
        r.along+=r.dir*travel
        r.spin=(r.spin+travel/.223)%tau
        if(remaining<.025||r.wait>.84){
          r.turn=1
          r.wait=r.speed=0
        }
      }
      const yaw=r.heading+(r.turn?Math.PI*smoothstep(1-r.turn,0,1):0)
      const angle=atan2(dx,dz)-yaw
      const pan=clamp(atan2(sin(angle),cos(angle)),-1.32,1.32)
      const seek=.43*sin(1.21*t+r.variant*17.)
      r.look+=(seek+(pan-seek)*r.alert-r.look)*(1-exp(-dt*6))
      p.set(r.x+r.dx*r.along,walkY,r.z+r.dz*r.along)
      m.makeRotationY(yaw).setPosition(p)
      machines.put(distance>43**2,m,r.spin,r.look,r.alert,r.variant)
      if(distance<60**2)shadows.setMatrixAt(shadows.count++,m)
    }
    shadows.visible=shadows.count>0
    if(shadows.visible)shadows.instanceMatrix.needsUpdate=true
    machines.flush()
  })
}

function colonies(ctx,props,roosts,count){
  const flock=school(ctx,props,'Bat',count)
  const pos=new T.Vector3(),size=new T.Vector3()
  const m=new T.Matrix4(),rotation=new T.Euler(0,0,0,'YXZ'),q=new T.Quaternion()
  ctx.tick((t,dt,camera,player)=>{
    flock.begin()
    for(const {x,z,ceiling,bats} of roosts){
      if((x-camera.position.x)**2+(z-camera.position.z)**2>400**2)continue
      for(const b of bats){
        b.angle=(b.angle+dt*b.speed*(1+1.29*b.alert)+tau)%tau
        const f=b.angle*24/tau,i=Math.floor(f)
        const floor=ceiling[i],rise=ceiling[(i+1)%24]-floor
        const wave=1.77*t+b.phase
        const radius=b.radius+sin(.9*t+b.phase)
        const y=floor+rise*(f-i)+b.lift+sin(wave)*1.4
        const c=cos(b.angle),s=sin(b.angle)
        pos.set(x+radius*c,y,z+radius*s)
        const distance=pos.distanceToSquared(camera.position)
        if(distance>355**2)continue
        // A close fly-through breaks the formation into faster, climbing
        // arcs. They settle gradually back into the surveyed ring.
        const alarm=1-smoothstep(pos.distanceTo(player),4,14)
        const climb=(alarm-b.alert)*(1-exp(-dt*(alarm>b.alert?6.:1.5)))
        b.alert+=climb
        pos.y+=b.alert*4.3
        const rate=b.speed*(1+1.29*b.alert)
        const dr=.9*cos(.9*t+b.phase)
        const pitch=atan2(2.48*cos(wave)+rise*rate*24/tau+(dt>0?4.3*climb/dt:0),radius*abs(rate))
        const yaw=atan2(dr*c-radius*rate*s,dr*s+radius*rate*c)
        rotation.set(-pitch,yaw,Math.sign(rate)*(.39+.29*b.alert)+.097*sin(wave))
        m.compose(pos,q.setFromEuler(rotation),size.setScalar(.76+.53*b.variant))
        flock.put(distance>56**2,m,b.phase,b.variant,b.alert,b.variant)
      }
    }
    flock.flush()
  })
}

export function fauna(ctx,game,roosts){
  let state=48671
  const rand=()=>(state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296
  // Street patrols are independent of the number of roosts found above them.
  const robots=routes(game.motor,rand)
  const perches=rookeries(game.motor,roosts,rand)
  const report={bats:perches.reduce((sum,r)=>sum+r.bats.length,0),robots:robots.length,loaded:false}
  report.ready=loadProps(new URL('../../art/fauna.glb',import.meta.url).href).then(props=>{
    service(ctx,props,robots)
    colonies(ctx,props,perches,report.bats)
    report.loaded=true
  }).catch(error=>console.error('Street sweepers and wildlife could not load',error))
  ctx.fauna=report
  return report
}
