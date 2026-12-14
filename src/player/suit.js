import * as T from 'three'

// The suit, lenses and fins share a skin. Material IDs are written by
// scripts/hero.py and scripts/flightkit.py. Use bind space for graphics and
// weave so both stay fixed to the suit during a launch or a bank.
export function suit(uniforms) {
  const defines = {}
  if(uniforms.lightCount) defines.CITY_LIGHTS=1
  if(uniforms.solar_low?.value) defines.SINGLE_SAMPLE=1
  return new T.ShaderMaterial({
    name:'Suit', uniforms, defines,
    vertexShader:vertex,
    // The city is always at night, where the suit takes no sun shadow:
    // skip the shadow samplers and their lookups entirely.
    fragmentShader:fragment.replace('/* key shadow */',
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
const int SUIT=0, MASK=1, GLOVE=2, BOOT=3, SOLE=5, FIN=6, LENS=8;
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

// One lacquered emblem across the knit. The two halves meet at the
// sternum, conforming to every bend of the spine in the vertex stage.
float seg(vec2 p,vec2 a,vec2 b){
  vec2 pa=p-a, ba=b-a;
  return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));
}
float emblem(vec2 p,float aa){
  vec2 v[12];
  v[0]=vec2(0.,1.397); v[1]=vec2(.006,1.397); v[2]=vec2(.012,1.408);
  v[3]=vec2(.018,1.387); v[4]=vec2(.041,1.401); v[5]=vec2(.057,1.43);
  v[6]=vec2(.166,1.445); v[7]=vec2(.086,1.394); v[8]=vec2(.062,1.348);
  v[9]=vec2(.032,1.339); v[10]=vec2(.012,1.32); v[11]=vec2(0.,1.252);
  p.x=abs(p.x);
  float d=1e3;
  bool inside=false;
  for(int i=0;i<12;i++){
    vec2 a=v[i], b=v[i==11?0:i+1];
    if(i<11) d=min(d,seg(p,a,b));
    if(((a.y>p.y)!=(b.y>p.y)) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  d=inside?-d:d;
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

  // A black knit with broad ink-blue reflections. Reserve hard edges for
  // the cowl and the two swept fins. The warm bounce follows city lights.
  vec3 dye=vec3(.013,.012,.023);
  vec3 red=vec3(1.,.013,.048);
  float key=diffuse+.028*tooth;
  float band=ss(-.14,.25,key)*hot;
  vec3 c=dye*(.5+.31*sky+.63*band);
  vec3 H=normalize(sun+V);
  float spec=sat(dot(N,H));
  float shine=ss(.88,.991,spec+.016*tooth);
  vec3 indigo=vec3(.33,.32,.77);
  float facing=dot(sun,V);
  float keySide=dot(N,normalize(sun-V*facing+.001));
  float rim=ss(.46,.91,edge+.015*tooth);
  float top=ss(-.45,.49,N.y);
  float strip=ss(.78,.97,edge)*top;
  c+=indigo*(.13*shine*hot+.063*top+.037*band);
  c+=mix(indigo,vec3(.62,.16,.32),ss(.3,.88,keySide))*(rim*(.26+.23*top)+.27*strip);
  c+=vec3(.76,.82,1.)*strip*.31;
  c+=red*rim*ss(-.16,-.63,N.y)*.18;
  if(kind==FIN)c+=indigo*.18*ss(.93,.99,spec);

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

  float window=1.-smoothstep(.17,.6,max(fwidth(paper.x),fwidth(paper.y))*.09);
  c*=1.+window*.08*sin(warp.x*1.34)*cos(warp.y*1.34);
  // Evaluate derivatives outside the bounded branch. Unrelated fragments
  // crossing the chest's bounds must never widen the red coverage.
  vec2 footprint=fwidth(rest.xy);
  float aa=clamp(.55*max(footprint.x,footprint.y),.00035,.005);
  if(kind==SUIT && rest.z>.008 && rest.y>1.24 && rest.y<1.45 && abs(rest.x)<.17)
    c=mix(c,red*(1.5+.26*sky)+vec3(.32,.11,.13)*shine,emblem(rest.xy,aa));
  if(kind==LENS)c=vec3(2.65,2.63,2.7)*(1.-edge*.16);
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
