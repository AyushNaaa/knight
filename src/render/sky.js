import * as T from 'three'
import { skyGLSL } from './common.js'

// The dome: crimson smog, torn black cloud, a pale moon printed in dots.
export function createSky(shared) {
  const material = new T.ShaderMaterial({
    uniforms: shared,
    depthWrite: false,
    depthTest: false,
    side: T.BackSide,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){
        vDir=normalize(position);
        // Rotation only: the dome never moves relative to the eye.
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader: /* glsl */`
      precision highp float;
      ${skyGLSL}
      uniform float uFlash;
      varying vec3 vDir;
      void main(){
        vec3 d=normalize(vDir);
        vec3 c=skyColor(d);
        // Torn cloud decks: flattened fbm on a plane above the city.
        float y=max(d.y,0.);
        vec2 uv=d.xz/(y+.09);
        vec2 drift=vec2(uTime*.004,uTime*.0015);
        float n=fbm(uv*.55+drift);
        float n2=fbm(uv*1.7-drift*2.+n*.6);
        float cloud=smoothstep(.48,.78,n*.7+n2*.45)*smoothstep(0.,.08,y)*(1.-smoothstep(.55,.95,y));
        // The moon.
        float md=dot(d,uMoonDir);
        float ang=acos(clamp(md,-1.,1.));
        float R=.07;
        vec3 moonCol=vec3(0.);
        if(ang<R*1.02){
          vec3 t1=normalize(cross(uMoonDir,vec3(0.,1.,0.)));
          vec3 t2=cross(t1,uMoonDir);
          vec2 q=vec2(dot(d,t1),dot(d,t2))/R;
          float rr=length(q);
          float disc=1.-smoothstep(.97,1.,rr);
          float z=sqrt(max(0.,1.-rr*rr));
          vec3 nrm=vec3(q,z);
          // Lit from the lower right, like a stage light.
          float shade=clamp(dot(nrm,normalize(vec3(.55,-.25,.8))),0.,1.);
          float craters=fbm(q*3.3+3.)*.6+fbm(q*9.)*.3;
          // Halftone the terminator.
          vec2 g=mat2(.7071,.7071,-.7071,.7071)*gl_FragCoord.xy/4.;
          float dotv=length(fract(g)-.5);
          float tone=shade*(.75+.35*craters);
          float printed=step(dotv,.55*sqrt(tone))*.85+tone*.15;
          moonCol=vec3(1.,.84,.78)*(.18+1.35*printed)*disc;
          c=mix(c,moonCol,disc);
        }
        // Halo around the moon.
        c+=vec3(1.,.35,.2)*pow(max(md,0.),900.)*1.4+vec3(1.,.2,.1)*pow(max(md,0.),40.)*.25;
        // Clouds: black bodies with red-hot rims toward the moon.
        float rimLight=pow(max(md,0.),6.)*1.4+.25;
        vec3 body=vec3(.05,.006,.01)+c*.18;
        float edge=smoothstep(.0,.25,cloud)*(1.-smoothstep(.25,.75,cloud));
        c=mix(c,body,cloud*.92);
        c+=vec3(1.,.18,.06)*edge*rimLight*.55;
        // Lightning inside the cloud deck.
        if(uFlash>.001){
          float bolt=smoothstep(.2,.8,cloud+.3*fbm(uv*3.+uTime))*uFlash;
          c+=vec3(.8,.75,1.2)*bolt*2.2+vec3(.35,.3,.6)*uFlash*smoothstep(.0,.5,y)*.6;
        }
        // Faint stars high up, mostly drowned by the city.
        vec2 sg=d.xz/(d.y+.4)*220.;
        float star=step(.9975,hash12(floor(sg)))*smoothstep(.45,.9,y)*(1.-cloud);
        c+=vec3(.9,.8,1.)*star*.6;
        gl_FragColor=vec4(c,1.);
      }`
  })
  const mesh = new T.Mesh(new T.SphereGeometry(100, 48, 24), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -100
  return mesh
}
