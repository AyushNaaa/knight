import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'

// One Blender mesh shared by the two independent wrists. Its contact face
// is the local origin, with the swivel 25.6 cm back along the cable.
const axis=new T.Vector3(0,1,0)
const vertexShader=/* glsl */`
attribute float _part;
uniform float deploy;
varying vec3 surface, eye;
varying float part;
void main(){
  vec3 p=position,n=normal;
  part=_part;
  if(part>=12.){
    float angle=(part-12.)*2.0943951;
    vec3 radial=vec3(cos(angle),0.,sin(angle));
    vec3 up=vec3(0.,1.,0.);
    vec3 pivot=.04*radial-.044*up;
    // Pivot the three jaws, including their bevel normals, around the hubs.
    float a=1.04*(deploy-1.);
    float c=cos(a)-1.,s=sin(a);
    vec3 r=radial*c+up*s, h=up*c-radial*s;
    p+=dot(p-pivot,radial)*r+dot(p-pivot,up)*h;
    n+=dot(n,radial)*r+dot(n,up)*h;
  }
  vec4 world=modelMatrix*vec4(p,1.);
  surface=mat3(modelMatrix)*n;
  eye=cameraPosition-world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`
const fragmentShader=/* glsl */`
uniform float deploy;
varying vec3 surface, eye;
varying float part;
void main(){
  vec3 n=normalize(surface);
  vec3 glow=vec3(1.,.035,.05);
  float edge=pow(1.-abs(clamp(dot(n,normalize(eye)),-1.,1.)),2.);
  float strip=pow(abs(dot(n,normalize(vec3(.38,.75,.55)))),6.);
  vec3 steel=vec3(.094,.087,.09)*(.95+.6*n.y)+vec3(.94,.89,.86)*strip;
  int kind=int(part+.5);
  vec3 c=steel*(kind==6||kind==10?.27:1.)+glow*edge*.86;
  if(kind==9||kind==11) c=glow*(1.7+1.1*deploy);
  gl_FragColor=vec4(c,0.);
}`

export function clutches(ctx) {
  const heads=[1,-1].map(side=>{
    const deploy={value:0}
    const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{deploy}})
    const mount=new T.Group()
    mount.name=side>0?'Clutch.L':'Clutch.R'
    mount.visible=false
    ctx.scene.add(mount)
    return {
      install(geometry){ mount.add(new T.Mesh(geometry,material)) },
      hide(){ mount.visible=false },
      point(position,direction,span,open){
        mount.visible=span>.022
        mount.position.copy(position)
        mount.quaternion.setFromUnitVectors(axis,direction)
        mount.scale.setScalar(Math.min(1,span/.26))
        deploy.value=open
      }
    }
  })
  new GLTFLoader().load(new URL('../../../art/grapple.glb',import.meta.url).href,asset=>{
    const {geometry}=asset.scene.getObjectByName('Clutch')
    for(const head of heads) head.install(geometry)
  })
  return heads
}
