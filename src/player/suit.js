import * as T from 'three'
import {shadowCode} from '../render/shadows.js'

// The hero's suit: near-black with a violet sheen, a crisp key band and
// painted rims, magenta on the lit side and cyan on the other, as in the
// neon concept paintings. The chest emblem and the eye lenses are drawn from
// bind-space position, so their edges stay sharp at any mesh density.
// Parts come from the sculpt: see scripts/hero.py.
export const SUIT=0, MASK=1, GLOVE=2, BOOT=3, BELT=4, SOLE=5, FIN=6, EAR=7

export function suit(uniforms) {
  const defines = {}
  if(uniforms.lightCount) defines.CITY_LIGHTS=1
  if(uniforms.solar_low?.value) defines.SINGLE_SAMPLE=1
  return new T.ShaderMaterial({
    name:'Suit', uniforms, defines,
    vertexShader:vertex,
    fragmentShader:fragment.replace('/* key shadow */',uniforms.solar_active ? shadowCode :
      'float sunlit(vec3 p,vec3 n,out float sky) {sky=1.;return 1.;}')
  })
}

export function silhouette(uniforms) {
  return new T.ShaderMaterial({
    name:'Suit silhouette', uniforms, colorWrite:false,
    vertexShader:vertex, fragmentShader:'void main(){ gl_FragColor=vec4(1.); }'
  })
}

const common = /* glsl */`
uniform float time, paint, lit, night, jet, cloak;
uniform vec3 sun, flow;
varying vec3 rest, toEye, surface;
varying float part;
const int SUIT=0, MASK=1, GLOVE=2, BOOT=3, BELT=4, SOLE=5, FIN=6, EAR=7;
`

const vertex = common + /* glsl */`
attribute float _part;
#include <skinning_pars_vertex>
void main(){
  rest=position;
  part=_part;
  vec3 objectNormal=normal;
  vec3 transformed=position;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  surface=mat3(modelMatrix)*objectNormal;
  vec4 p=modelMatrix*vec4(transformed,1.);
  toEye=cameraPosition-p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}
`

const fragment = common + /* glsl */`
uniform vec2 damp;
#ifdef CITY_LIGHTS
uniform int lightCount;
uniform vec4 lantern[6], flare[6];
#endif
/* key shadow */
float sat(float a){return clamp(a,0.,1.);}
float ss(float a,float b,float v){
  float w=sat((v-a)/(b-a));
  return w*w*(3.-2.*w);
}
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 q){
  vec2 i=floor(q), f=fract(q); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}

// The emblem: a bat in flight, wings swept up to the collarbones and a long
// tapering tail to the stomach. Half outline, mirrored across the sternum.
const int EMBLEM=11;
float segment(vec2 p,vec2 a,vec2 b){
  vec2 pa=p-a, ba=b-a;
  return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));
}
float emblem(vec2 p){
  vec2 v[EMBLEM];
  v[0]=vec2(0.,1.387); v[1]=vec2(.021,1.409); v[2]=vec2(.027,1.381);
  v[3]=vec2(.152,1.43); v[4]=vec2(.124,1.373); v[5]=vec2(.098,1.39);
  v[6]=vec2(.076,1.335); v[7]=vec2(.054,1.352); v[8]=vec2(.031,1.288);
  v[9]=vec2(.0,1.168); v[10]=vec2(0.,1.168);
  p.x=abs(p.x);
  float d=1e3;
  bool inside=false;
  for(int i=0;i<EMBLEM-1;i++){
    vec2 a=v[i], b=v[i+1];
    if(i<EMBLEM-2) d=min(d,segment(p,a,b));
    if(((a.y>p.y)!=(b.y>p.y)) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  // The closing edge runs down the centre line.
  vec2 a=v[EMBLEM-2], b=v[0];
  if(((a.y>p.y)!=(b.y>p.y)) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  return inside ? -d : d;
}

// Angular lenses that slant up and out, cut flat along a scowling brow.
float lens(vec2 p){
  p.x=abs(p.x)-.032;
  p.y-=1.686;
  float c=cos(.28), s=sin(.28);
  vec2 q=vec2(c*p.x+s*p.y,-s*p.x+c*p.y);
  float body=length(q/vec2(.0235,.0085))-1.;
  float brow=(p.y-.0035+.2*p.x)/.0085;
  return max(body,brow);
}

void main(){
  int kind=int(part+.5);
  vec3 N=normalize(surface);
  vec3 V=normalize(toEye);
  if(dot(V,N)<0.) N=-N;
  vec3 worldPoint=cameraPosition-toEye;
  if(damp.y>0. && worldPoint.y-damp.x<-.0015) discard;

  float ndv=sat(dot(N,V));
  float edge=1.-ndv;
  float diffuse=dot(sun,N);
  float sky=ss(-.6,.9,N.y);
  float visibility=1.;
  float shadow=night<.999?sunlit(worldPoint,N,visibility):1.;
  float hot=lit*mix(shadow,1.,.35*night);

  // Brush tooth in bind space keeps the paint still on the moving suit.
  vec2 paper=vec2(rest.x+.59*rest.z,rest.y-.43*rest.z)*1000.;
  vec2 warp=vec2(paper.x+.27*paper.y,paper.y-.42*paper.x);
  float tooth=.69*(noise(warp*vec2(.034,.12))-.5)+.31*(noise(warp*vec2(.084,.36))-.5);

  bool glossy=kind==SUIT||kind==MASK||kind==EAR||kind==FIN;
  vec3 dye=vec3(.016,.014,.024);
  if(kind==GLOVE||kind==BOOT) dye=vec3(.02,.017,.027);
  if(kind==BELT) dye=vec3(.032,.027,.036);
  if(kind==SOLE) dye=vec3(.05,.04,.045);

  // Key: a hard cel band with a halftone shoulder, warm rose by night.
  float key=diffuse+.06*tooth;
  float band=ss(-.03,.09,key)*hot;
  vec3 keyTint=mix(vec3(1.,.66,.52),vec3(.95,.42,.62),night);
  vec2 press=warp*.06;
  float dots=length(fract(press)-.5);
  float tone=ss(.33,.18,dots);
  float shoulder=ss(-.22,-.02,key)*(1.-band)*hot;
  vec3 c=dye*(.55+.5*sky);
  c+=dye*keyTint*band*1.6;
  c+=vec3(.07,.025,.11)*tone*shoulder*.45;

  // Gloss: cut highlights in planes, sharper on the suit than the gloves.
  vec3 H=normalize(sun+V);
  float spec=sat(dot(N,H));
  float shine=glossy ? ss(.965,.982,spec+.02*tooth) : ss(.94,.975,spec+.03*tooth)*.45;
  c+=keyTint*vec3(.62,.5,.85)*shine*hot*.5;
  float sheen=ss(.82,.97,spec)*(glossy?.1:.04);
  c+=vec3(.16,.08,.3)*sheen*hot;

  // Painted rims: magenta toward the key, cyan from the city behind.
  float facing=dot(sun,V);
  float keySide=dot(N,normalize(sun-V*facing+.001));
  float rim=ss(.5,.86,edge+.06*tooth);
  float hotRim=rim*ss(-.1,.35,keySide);
  float coldRim=rim*ss(.25,-.4,keySide)*ss(-.5,.3,N.y+.2);
  vec3 pink=mix(vec3(1.,.28,.42),vec3(1.,.1,.42),night);
  vec3 cyan=mix(vec3(.25,.55,1.),vec3(.1,.55,1.15),night);
  c+=pink*hotRim*(.32+.4*hot)+cyan*coldRim*(.22+.3*night);
  c+=vec3(.05,.02,.12)*ss(.3,.8,edge)*sky;
  // At night the red sky and the street glow backlight the silhouette.
  float backlit=ss(.62,.93,edge+.05*tooth)*ss(-.3,.4,N.y+.35);
  c+=mix(vec3(1.,.22,.4),vec3(1.,.42,.55),sky)*backlit*night*(.35+.3*ss(-.2,.6,-dot(N,V)+N.y));

  #ifdef CITY_LIGHTS
  if(lightCount>0){
    for(int i=0;i<6;i++){
      if(i>=lightCount) break;
      vec3 delta=lantern[i].xyz-worldPoint;
      float d2=dot(delta,delta);
      float range=1.-d2*lantern[i].w;
      if(range<=0.) continue;
      vec3 L=delta*inversesqrt(d2+.001);
      vec3 glow=flare[i].rgb*flare[i].w*range*range;
      float wrap=sat(dot(N,L)*.7+.3);
      float gloss=ss(.955,.985,sat(dot(N,normalize(V+L+.001))));
      c+=glow*(dye*wrap*2.+gloss*.1+rim*wrap*.22);
    }
  }
  #endif

  // The chest emblem and the lenses.
  if(kind==SUIT && rest.z>.03){
    float d=emblem(rest.xy);
    float aa=max(fwidth(d),1e-5)*.8;
    float inside=ss(aa,-aa,d);
    if(inside>0.){
      float lift=.62+.38*band+.25*sky;
      vec3 red=vec3(.82,.035,.045)*lift+vec3(.9,.25,.2)*shine*hot+pink*hotRim*.3;
      red+=vec3(.5,.02,.05)*ss(-.002,-.012,d)*(.2+.2*night);
      c=mix(c,red,inside);
    }
  }
  if(kind==MASK && rest.z>.05){
    float d=lens(rest.xy);
    float aa=max(fwidth(d),1e-4)*.8;
    float inside=ss(aa,-aa,d);
    vec3 white=vec3(1.25,1.2,1.3)+vec3(.4,.35,.6)*night;
    c=mix(c,white,inside);
  }
  if(kind==SOLE){
    float vent=ss(.5,.9,sin(rest.z*260.)*.5+.5)*ss(.01,.004,rest.y);
    c+=vec3(1.6,.35,.12)*jet*(.3+.7*vent);
  }

  float grain=1.+.1*tooth;
  c*=mix(1.,grain,paint);
  c=mix(c,c*.2+vec3(.04,.06,.12)*edge,cloak);
  // The opaque figure leaves a coverage mask for the final ink pass.
  gl_FragColor=vec4(max(c,vec3(.004)),0.);
}
`
