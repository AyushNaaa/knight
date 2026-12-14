import * as T from 'three'
import {shadowCode} from '../render/shadows.js'

// The pilot and all rigid armor share a skin. Material IDs are written by
// scripts/hero.py and scripts/flightkit.py. Use bind space for graphics and
// weave so both stay fixed to the suit during a launch or a bank.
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
const int SUIT=0, MASK=1, GLOVE=2, BOOT=3, BELT=4, SOLE=5, PLATE=6, TITANIUM=7;
const int LENS=8, SIGNAL=9, GASKET=10, LIGHT=11;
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

// The split V runs over the two chest plates. Derivatives keep the thin
// second chevron readable from the opposite side of the street.
// Vanta's emblem: wings swept up to the collarbones, a long tail to the
// stomach. Half outline, mirrored across the sternum.
float seg(vec2 p,vec2 a,vec2 b){
  vec2 pa=p-a, ba=b-a;
  return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));
}
float chevron(vec2 p){
  vec2 v[10];
  v[0]=vec2(0.,1.387); v[1]=vec2(.021,1.409); v[2]=vec2(.027,1.381);
  v[3]=vec2(.152,1.43); v[4]=vec2(.124,1.373); v[5]=vec2(.098,1.39);
  v[6]=vec2(.076,1.335); v[7]=vec2(.054,1.352); v[8]=vec2(.031,1.288);
  v[9]=vec2(0.,1.168);
  p.x=abs(p.x);
  float d=1e3;
  bool inside=false;
  for(int i=0;i<10;i++){
    vec2 a=v[i], b=v[i==9?0:i+1];
    if(i<9) d=min(d,seg(p,a,b));
    if(((a.y>p.y)!=(b.y>p.y)) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  d=inside?-d:d;
  float aa=max(fwidth(d)*.7,.0004);
  return 1.-smoothstep(-aa,aa,d);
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

  bool glossy=kind==PLATE||kind==TITANIUM||kind==LENS;
  vec3 dye=vec3(.016,.014,.024);
  if(kind==GLOVE||kind==BOOT) dye=vec3(.02,.017,.027);
  if(kind==BELT) dye=vec3(.032,.027,.036);
  if(kind==SOLE||kind==GASKET) dye=vec3(.013,.011,.016);
  if(kind==PLATE) dye=vec3(.032,.029,.037);
  if(kind==TITANIUM) dye=vec3(.096,.084,.095);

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
  c+=vec3(.068,.027,.04)*tone*shoulder*.38;

  // Gloss: cut highlights in planes, sharper on the suit than the gloves.
  vec3 H=normalize(sun+V);
  float spec=sat(dot(N,H));
  float shine=glossy ? ss(.965,.982,spec+.02*tooth) : ss(.94,.975,spec+.03*tooth)*.45;
  c+=keyTint*vec3(.62,.57,.59)*shine*hot*.35;
  float sheen=ss(.82,.97,spec)*(glossy?.1:.04);
  c+=vec3(.19,.12,.15)*sheen*hot;

  // Narrow crimson key and a white bounce from the glass below.
  float facing=dot(sun,V);
  float keySide=dot(N,normalize(sun-V*facing+.001));
  float rim=ss(.5,.86,edge+.06*tooth);
  float hotRim=rim*ss(-.1,.35,keySide);
  float coldRim=rim*ss(.25,-.4,keySide)*ss(-.5,.3,N.y+.2);
  vec3 red=vec3(1.,.034,.072);
  c+=red*hotRim*(.44+.36*hot)+vec3(.82,.8,.92)*coldRim*(.12+.13*night);
  c+=vec3(.071,.024,.036)*ss(.3,.8,edge)*sky;
  // At night the red sky and the street glow backlight the silhouette.
  float backlit=ss(.62,.93,edge+.05*tooth)*ss(-.3,.4,N.y+.35);
  c+=mix(red,vec3(1.,.29,.33),sky)*backlit*night*(.35+.3*ss(-.2,.6,-dot(N,V)+N.y));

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

  if(glossy){
    // Broad reflection from cloud cover, a narrow horizon and two long
    // white strips breaking up on the plate bevels as the pilot turns.
    vec3 R=reflect(-V,N);
    float strip=ss(.91,.996,abs(dot(R,normalize(vec3(.72,.29,.63)))));
    float horizon=ss(.18,.012,abs(R.y-.08+.041*sin(R.x*5.)));
    float fresnel=.09+.91*pow(edge,4.);
    vec3 reflected=mix(vec3(.015,.016,.021),vec3(.39,.03,.047),ss(-.24,.91,R.y));
    reflected+=vec3(.93,.84,.78)*(strip*.94+horizon*.24);
    c+=reflected*(fresnel+(kind==TITANIUM?.48:.11));
    if(kind==LENS){
      // White lenses with a faint ruby rim and a hot core.
      float core=ss(.075,.02,abs(rest.x)-.04+.4*abs(rest.y-1.686));
      c=vec3(1.9,1.78,1.8)*(.82+.25*core)+red*.18*(1.-core)+reflected*.15;
    }
  }else{
    float window=1.-smoothstep(.17,.6,max(fwidth(paper.x),fwidth(paper.y))*.09);
    c*=1.+window*.08*sin(warp.x*1.34)*cos(warp.y*1.34);
  }
  if((kind==PLATE||kind==SUIT) && rest.z>.04 && rest.y>1.16 && rest.y<1.44)
    c=mix(c,red*(1.23+.29*sky)+vec3(.31,.19,.17)*shine,chevron(rest.xy));
  if(kind==SIGNAL) c=red*(1.37+.18*sky+.16*shine);
  if(kind==LIGHT) c=red*.59+vec3(2.4,1.2,.75)*jet;
  if(kind==SOLE){
    float vent=ss(.5,.9,sin(rest.z*260.)*.5+.5)*ss(.01,.004,rest.y);
    c+=vec3(1.6,.19,.08)*jet*(.3+.7*vent);
  }

  float grain=1.+.1*tooth;
  c*=mix(1.,grain,paint);
  c=mix(c,c*.2+vec3(.04,.06,.12)*edge,cloak);
  // The opaque figure leaves a coverage mask for the final ink pass.
  gl_FragColor=vec4(max(c,vec3(.004)),0.);
}
`
