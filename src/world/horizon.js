import {InstancedMesh,Matrix4,ShaderMaterial,Vector3} from 'three'
import {aerial} from '../render/aerial.js'
import {rng} from './batch.js'

// The glowing cupolas stand on broad, exposed roofs. Reject a site when
// vents, another floor or an aerial obstruct the lantern's footprint.
function rooftops(ctx){
  const options=new Map()
  for(const s of ctx.shapes){
    const h=s.y+s.h/2
    if(!s.grip||!s.roof||s.slope||s.w<20||s.d<20||h<48||h>320)continue
    const id=Math.floor(s.x/128)+Math.floor(s.z/128)*100
    if(!options.has(id)||options.get(id).y<h)options.set(id,new Vector3(s.x,h,s.z))
  }
  const sites=[...options.values()]
  for(const s of ctx.shapes){
    if(s.y+s.h/2<48)continue
    const r=s.r||.5*Math.hypot(s.w,s.d)
    for(let i=sites.length-1;i>=0;i--){
      const p=sites[i]
      if(s.y+s.h/2<=p.y+.2||s.y-s.h/2>p.y+49||Math.abs(p.x-s.x)>r+7.5||Math.abs(p.z-s.z)>r+7.5)continue
      const c=Math.cos(s.yaw||0),q=Math.sin(s.yaw||0),x=p.x-s.x,z=p.z-s.z
      const u=Math.max(0,Math.abs(x*c-z*q)-s.w/2),v=Math.max(0,Math.abs(x*q+z*c)-s.d/2)
      if(u*u+v*v<7.5**2)sites.splice(i,1)
    }
  }
  return sites
}

export function horizon(ctx,props){
  const {sun,night,mist}=ctx.u
  const material=new ShaderMaterial({name:'Observatory lanterns',uniforms:{sun,night,mist},
    vertexShader:`
      attribute float _part;
      varying float part;
      varying vec3 world,n;
      void main(){
        mat4 m=modelMatrix*instanceMatrix;
        world=(m*vec4(position,1.)).xyz;
        mat3 basis=mat3(m);
        vec3 scale2=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
        n=normalize(basis*(normal/scale2));
        part=_part;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform vec3 sun;
      uniform float night;
      varying float part;
      varying vec3 world,n;
      ${aerial}
      void main(){
        vec3 N=normalize(n),V=normalize(cameraPosition-world);
        float edge=pow(1.-clamp(dot(V,N),0.,1.),3.);
        float spec=pow(max(dot(reflect(-V,N),sun),0.),22.);
        vec3 color=part<.5?vec3(.035,.023,.04):part<1.5?vec3(.38,.14,.084):
          part<2.5?vec3(.12,.027,.09):vec3(.025,.091,.115);
        color=color*(.44+.44*dot(N,sun))+vec3(1.,.21,.26)*(edge*.37+spec);
        if(part>3.5)color=part<4.5?vec3(2.32,.022,.063):vec3(1.76,1.31,1.23);
        gl_FragColor=vec4(air(color,world),1.);
      }`})
  const rand=rng(25317)
  const lanterns=rooftops(ctx)
  for(const p of lanterns){
    for(const [a,b,r] of [[0,13,6.6],[13,19,5.8],[19,24,4.2],[24,31,3],[31,47,.81]])
      ctx.solid(p.x,p.y+(a+b)/2,p.z,2*r,b-a,2*r,{r,tag:'spire'})
  }
  function instances(name,sites,distance){
    const meshes=['','Low'].map(suffix=>{
      const mesh=new InstancedMesh(props[name+suffix],material,sites.length)
      mesh.name=name+suffix
      mesh.frustumCulled=false
      ctx.scene.add(mesh)
      return mesh
    })
    const matrices=sites.map(p=>new Matrix4().makeRotationY(rand()*Math.PI*2).setPosition(p))
    const origin=new Vector3(Infinity,0,0)
    ctx.tick((t,dt,camera)=>{
      origin.copy(camera.position)
      for(const mesh of meshes)mesh.count=0
      sites.forEach((p,i)=>{
        const d=p.distanceToSquared(origin)
        if(d>distance*distance||!ctx.inView(p,50))return
        const mesh=meshes[d<500**2?0:1]
        mesh.setMatrixAt(mesh.count++,matrices[i])
      })
      for(const mesh of meshes){
        mesh.visible=mesh.count>0
        if(mesh.visible)mesh.instanceMatrix.needsUpdate=true
      }
    })
  }
  instances('Observatory',lanterns,4000)
  // The outer city stands where the basalt headlands used to.
  ctx.horizon={lanterns,headlands:0}
}
