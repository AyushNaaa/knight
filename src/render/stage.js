import * as T from 'three'
import { skyGLSL } from './common.js'

// Renderer, HDR scene target, bloom chain and the finishing pass.
// The finish draws the picture as print: depth-traced ink, colour plates that
// slip out of register away from focus, bloom screened into dots, speed
// strokes and the burst / impact accents (after swing's finish.frag, MIT).

const quadVert = /* glsl */`
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`

function fullscreen(material) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
  const mesh = new T.Mesh(g, material)
  mesh.frustumCulled = false
  const scene = new T.Scene()
  scene.add(mesh)
  return { scene, mesh }
}

const downFrag = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 texel;
uniform float threshold;
uniform float prefilter;
varying vec2 vUv;
vec3 tap(vec2 uv){ return texture2D(tSrc,uv).rgb; }
void main(){
  vec2 o=texel;
  vec3 c=tap(vUv)*.5;
  c+=(tap(vUv+vec2(-o.x,-o.y))+tap(vUv+vec2(o.x,-o.y))+tap(vUv+vec2(-o.x,o.y))+tap(vUv+vec2(o.x,o.y)))*.125;
  if(prefilter>.5){
    float l=max(max(c.r,c.g),c.b);
    float k=max(0.,l-threshold);
    k=k*k/(k+.6);
    c*=k/max(l,1e-4);
    c=min(c,vec3(40.));
  }
  gl_FragColor=vec4(c,1.);
}`

const upFrag = /* glsl */`
uniform sampler2D tSrc;
uniform sampler2D tBase;
uniform vec2 texel;
uniform float spread;
varying vec2 vUv;
void main(){
  vec2 o=texel*spread;
  vec3 c=texture2D(tSrc,vUv+vec2(-o.x,0.)).rgb+texture2D(tSrc,vUv+vec2(o.x,0.)).rgb+
    texture2D(tSrc,vUv+vec2(0.,-o.y)).rgb+texture2D(tSrc,vUv+vec2(0.,o.y)).rgb;
  c=c*.25;
  gl_FragColor=vec4(texture2D(tBase,vUv).rgb+c*.6,1.);
}`

const finishFrag = /* glsl */`
precision highp float;
${skyGLSL}
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform vec2 resolution;
uniform float near,far;
uniform float focus;
uniform float speed;
uniform float bloomStrength;
uniform float inkStrength;
uniform vec4 burst;   // xy screen, z age 0..1, w strength
uniform vec4 dash;    // speed lines toward xy
uniform vec4 impact;  // landing wedges at xy
uniform vec4 boost;   // xy screen, z age, w strength
uniform float hurt;
uniform float paused;
varying vec2 vUv;

float depthAt(vec2 uv){
  float d=texture2D(tDepth,uv).r;
  return near*far/(far-d*(far-near));
}
float gray(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 aces(vec3 x){
  const float a=2.51,b=.03,c=2.43,d=.59,e=.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.,1.);
}

vec3 flourishes(vec3 col,vec2 p,float open){
  float aspect=resolution.x/resolution.y;
  if(burst.w>.001){
    // A catch: a jagged star thrown out from the anchor, hollow and thinning.
    vec2 d=(p-burst.xy)*vec2(aspect,1.);
    float r=length(d),a=atan(d.y,d.x)*(13./6.2832);
    float frame=floor(burst.z*4.);
    float ray=floor(a+frame*.37),tip=abs(fract(a+frame*.37)-.5)*2.;
    float jag=hash12(vec2(ray,frame+3.));
    float reach=(.035+.085*sqrt(burst.z))*(.6+.55*burst.w);
    float star=reach*(.42+tip*(.5+.9*jag));
    float fade=(1.-burst.z)*(1.-burst.z)*min(1.,burst.w);
    float pen=.0026+.004*(1.-burst.z);
    float line=1.-smoothstep(pen,pen*1.8,abs(r-star));
    float red=1.-smoothstep(pen,pen*1.8,abs(r-star-.0052));
    float cyan=1.-smoothstep(pen,pen*1.8,abs(r-star+.0052));
    col=mix(col,vec3(1.6,.1,.06),.85*red*fade*open);
    col=mix(col,vec3(.1,.8,1.3),.6*cyan*fade*open);
    col=mix(col,vec3(1.8,1.6,1.5),line*fade*open);
  }
  if(dash.w>.001){
    // Speed: short strokes thrown out in bunches from where we are heading.
    vec2 d=(p-dash.xy)*vec2(aspect,1.);
    float r=length(d),a=atan(d.y,d.x)*(72./6.2832);
    float frame=floor(uTime*12.);
    float ray=floor(a),across=abs(fract(a)-.5);
    float bunch=floor(ray*.25);
    float h=hash12(vec2(ray,frame)),g=hash12(vec2(ray+31.,frame));
    float c=hash12(vec2(bunch+19.,frame));
    float from=.4+.34*hash12(vec2(bunch+7.,frame))+.05*g;
    float along=(r-from)/(.06+.17*h);
    float body=smoothstep(0.,.3,along)*(1.-smoothstep(.5,1.,along));
    float width=(.0012+.0032*g)*body;
    float line=step(.55,hash12(vec2(bunch,frame)))*step(.2,h)*step(0.,along)*step(along,1.)*
      (1.-smoothstep(width,width+.0014,across*r*(6.2832/72.)));
    vec3 tint=c<.45?vec3(1.5,1.4,1.3):c<.75?vec3(1.6,.12,.06):vec3(.02,.01,.03);
    float clear=smoothstep(.2,.38,length((p-.5)*vec2(aspect,1.)));
    col=mix(col,tint,.85*line*min(1.,dash.w)*open*clear);
  }
  if(impact.w>.001){
    // A hard landing: wedges of light from the feet, a ring along the ground.
    vec2 d=(p-impact.xy)*vec2(aspect,1.);
    float r=length(d),a=atan(d.y,d.x)*(30./6.2832);
    float frame=floor(impact.z*3.);
    float ray=floor(a+frame*.41),across=abs(fract(a+frame*.41)-.5);
    float h=hash12(vec2(ray,frame+11.));
    float fade=(1.-impact.z)*(1.-impact.z)*min(1.,impact.w);
    float inner=.06+.2*impact.z+.07*h;
    float body=smoothstep(inner,inner+.1,r)*(1.-smoothstep(inner+.1,inner+.2+.2*h,r));
    float wedge=step(.55,h)*smoothstep(0.,.08,body)*(1.-smoothstep(.0,.0045*body+.0005,across*r*(6.2832/30.)))*
      step(inner,r)*step(-.02,d.y+.3*abs(d.x));
    float ring=length(d*vec2(1.,2.9));
    float wave=.07+.45*impact.z;
    float shock=(1.-smoothstep(.004,.011,abs(ring-wave)))*step(.35,hash12(vec2(floor(a*.5),frame)));
    float plain=step(impact.z,.3)*min(1.,impact.w);
    col=mix(col,mix(vec3(.08,.0,.02),vec3(1.5,.2,.1),smoothstep(.2,.5,gray(col))),.3*plain*open);
    col=mix(col,vec3(1.7,1.5,1.4),max(wedge*.9,shock)*fade*open);
  }
  if(boost.w>.001){
    // Jet burst: a ring punched out from the boots.
    vec2 d=(p-boost.xy)*vec2(aspect,1.);
    float r=length(d);
    float wave=.04+.5*boost.z;
    float ringv=(1.-smoothstep(.003,.012,abs(r-wave)))*(1.-boost.z);
    float a=atan(d.y,d.x)*(24./6.2832);
    float broken=step(.3,hash12(vec2(floor(a),floor(boost.z*5.))));
    col=mix(col,vec3(.3,.9,1.6),ringv*broken*boost.w*open);
  }
  return col;
}

void main(){
  vec2 p=vUv;
  vec2 px=1./resolution;
  float z=depthAt(p);
  vec4 center=texture2D(tColor,p);
  float figure=clamp(1.-center.a,0.,1.);
  float open=1.-figure;

  // Speed: a radial smear toward the middle, stronger at the edges.
  vec3 c=center.rgb;
  if(speed>.02){
    vec2 dir=(p-.5);
    float edge=smoothstep(.15,.7,length(dir*vec2(resolution.x/resolution.y,1.)));
    vec3 acc=c;
    for(int i=1;i<6;i++){
      acc+=texture2D(tColor,p-dir*float(i)*.012*speed*edge).rgb;
    }
    c=mix(c,acc/6.,open*edge);
  }

  // Plates out of register away from the focal plane and toward the edges.
  float wide=length(p-.5)*1.3;
  float outOf=smoothstep(max(9.,focus*2.3),min(320.,max(90.,focus*30.)),z);
  float tooNear=1.-smoothstep(focus*.14,focus*.62,z);
  float slip=(.1+1.1*min(1.,outOf+tooNear)+wide*wide*.5+speed*.8);
  vec2 off=vec2(slip*1.15,.2*slip)*px;
  vec4 l=texture2D(tColor,p-off), r=texture2D(tColor,p+off);
  float keep=step(.5,center.a);
  l.rgb=mix(l.rgb,c,keep*(1.-step(.5,l.a)));
  r.rgb=mix(r.rgb,c,keep*(1.-step(.5,r.a)));
  vec3 col=mix(c,vec3(l.r,c.g,r.b),.8);

  // Ink: a line on the near side of every depth step, creases where faces meet.
  float nib=clamp(resolution.y/900.,1.,2.2);
  vec2 ix=px*nib;
  vec4 Z=vec4(depthAt(p-vec2(ix.x,0.)),depthAt(p+vec2(ix.x,0.)),depthAt(p-vec2(0.,ix.y)),depthAt(p+vec2(0.,ix.y)));
  float edges=max(max(Z.x,Z.y),max(Z.z,Z.w))/max(.05,z)-1.;
  vec4 R=1./max(Z,vec4(.05));
  float fold=(R.x+R.y+R.z+R.w-4./max(.05,z))*z/(px.y*1.1*nib);
  float behind=step(min(min(Z.x,Z.y),min(Z.z,Z.w)),z*.985);
  float reach=1.-smoothstep(40.,160.,z);
  float silhouette=smoothstep(.05,.22,edges)*(1.-smoothstep(900.,2600.,z)*.75);
  float crease=smoothstep(.34,.8,fold)*(1.-behind)*reach*step(edges,.07);
  float arris=smoothstep(.3,.75,-fold)*(1.-behind)*reach*step(edges,.07);
  float y=gray(col);
  float pen=mix(1.,.45,smoothstep(.35,.9,y));
  float ink=inkStrength*clamp(silhouette+.7*crease,0.,1.)*pen;
  if(figure>.01){
    // The figure gets a finer, firmer rule.
    vec4 gap=smoothstep(vec4(.03),vec4(.08),Z-z);
    ink=max(ink,min(1.,dot(gap,vec4(.5)))*figure*inkStrength);
  }
  vec3 inkColor=vec3(.012,.004,.014);
  col=mix(col,inkColor,clamp(ink,0.,1.)*.88);
  // Edges turned toward the red light catch a thin highlight.
  col+=arris*vec3(.5,.06,.03)*.4*smoothstep(.1,.5,y)*open;

  // Bloom, printed through a screen where it thins out.
  // Glare stays off the figure: it is drawn in ink, not lit by the street.
  vec3 glow=texture2D(tBloom,p).rgb*(1.-.85*figure);
  float halo=gray(glow);
  vec2 g=mat2(.7071,.7071,-.7071,.7071)*gl_FragCoord.xy*clamp(900.*px.y,.7,1.4)*.21;
  float screen=length(fract(g)-.5);
  float dots=(1.-smoothstep(.19,.34,screen))-.2;
  float raster=mix(1.,.4+1.4*smoothstep(-.12,.2,dots+.5*halo),smoothstep(.02,.12,halo)*(1.-smoothstep(.25,.7,halo)));
  col+=glow*bloomStrength*raster;

  col=flourishes(col,p,open);

  // Grade in linear light: a touch more saturation, filmic shoulder.
  float lum=gray(col);
  col=mix(vec3(lum),col,1.1);
  // ACES drifts saturated reds toward orange; lean the mids back to crimson.
  col*=vec3(1.,.86,.95);
  col=aces(col*1.12);
  // To display, then print effects that belong to the page.
  col=pow(max(col,0.),vec3(1./2.2));
  // Blacks sink to a violet ink rather than grey.
  float dl=gray(col);
  col=mix(vec3(.018,.006,.026),col,smoothstep(-.02,.12,dl)*.85+.15);
  vec2 v=p*(1.-p)*4.;
  float corner=1.-pow(max(0.,v.x*v.y),.3);
  col*=1.-.42*corner;
  float grain=hash12(gl_FragCoord.xy+fract(uTime)*311.);
  col+=(grain-.5)*.045*(.4+.6*smoothstep(0.,.4,dl));
  col=mix(col,vec3(gray(col))*vec3(.62,.5,.6),paused*.7);
  col=mix(col,vec3(.9,.08,.04),hurt*.3*corner);
  gl_FragColor=vec4(col,1.);
}`

export function createStage(canvas, shared) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
  renderer.autoClear = false
  renderer.outputColorSpace = T.LinearSRGBColorSpace
  const caps = renderer.capabilities
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(55, 1, .15, 7000)
  camera.rotation.order = 'YXZ'

  let width = 1, height = 1, scale = 1, msaa = 4
  let main = null
  const bloomTargets = []
  const LEVELS = 6

  const down = new T.ShaderMaterial({ vertexShader: quadVert, fragmentShader: downFrag, depthTest: false, depthWrite: false,
    uniforms: { tSrc: { value: null }, texel: { value: new T.Vector2() }, threshold: { value: 1.7 }, prefilter: { value: 0 } } })
  const up = new T.ShaderMaterial({ vertexShader: quadVert, fragmentShader: upFrag, depthTest: false, depthWrite: false,
    uniforms: { tSrc: { value: null }, tBase: { value: null }, texel: { value: new T.Vector2() }, spread: { value: 1 } } })
  const finish = new T.ShaderMaterial({
    vertexShader: quadVert, fragmentShader: finishFrag, depthTest: false, depthWrite: false,
    uniforms: Object.assign({
      tColor: { value: null }, tDepth: { value: null }, tBloom: { value: null },
      resolution: { value: new T.Vector2() }, near: { value: camera.near }, far: { value: camera.far },
      focus: { value: 5 }, speed: { value: 0 }, bloomStrength: { value: .38 }, inkStrength: { value: 1 },
      burst: { value: new T.Vector4() }, dash: { value: new T.Vector4() }, impact: { value: new T.Vector4() },
      boost: { value: new T.Vector4() }, hurt: { value: 0 }, paused: { value: 0 }
    }, shared)
  })
  const downPass = fullscreen(down), upPass = fullscreen(up), finishPass = fullscreen(finish)
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  function makeTarget(w, h, depth = false, samples = 0) {
    const t = new T.WebGLRenderTarget(w, h, {
      type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter,
      depthBuffer: depth, samples
    })
    if (depth) {
      t.depthTexture = new T.DepthTexture(w, h)
      t.depthTexture.type = T.UnsignedIntType
      t.depthTexture.minFilter = t.depthTexture.magFilter = T.NearestFilter
    }
    return t
  }

  function resize(w, h, s = scale, samples = msaa) {
    width = w; height = h; scale = s; msaa = samples
    renderer.setPixelRatio(1)
    renderer.setSize(w, h, false)
    const rw = Math.max(2, Math.round(w * s)), rh = Math.max(2, Math.round(h * s))
    main?.dispose()
    main = makeTarget(rw, rh, true, samples)
    for (const t of bloomTargets) { t.down.dispose(); t.up.dispose() }
    bloomTargets.length = 0
    let bw = rw, bh = rh
    for (let i = 0; i < LEVELS; i++) {
      bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1)
      bloomTargets.push({ down: makeTarget(bw, bh), up: makeTarget(bw, bh), w: bw, h: bh })
    }
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    finish.uniforms.resolution.value.set(rw, rh)
  }

  function bloom() {
    let src = main.texture
    for (let i = 0; i < LEVELS; i++) {
      const t = bloomTargets[i]
      down.uniforms.tSrc.value = src
      const sw = i === 0 ? main.width : bloomTargets[i - 1].w, sh = i === 0 ? main.height : bloomTargets[i - 1].h
      down.uniforms.texel.value.set(1 / sw, 1 / sh)
      down.uniforms.prefilter.value = i === 0 ? 1 : 0
      renderer.setRenderTarget(t.down)
      renderer.render(downPass.scene, ortho)
      src = t.down.texture
    }
    // Upsample: each level adds the one below it.
    let acc = bloomTargets[LEVELS - 1].down.texture
    for (let i = LEVELS - 2; i >= 0; i--) {
      const t = bloomTargets[i]
      up.uniforms.tSrc.value = acc
      up.uniforms.tBase.value = t.down.texture
      up.uniforms.texel.value.set(1 / bloomTargets[i + 1].w, 1 / bloomTargets[i + 1].h)
      renderer.setRenderTarget(t.up)
      renderer.render(upPass.scene, ortho)
      acc = t.up.texture
    }
    return acc
  }

  function render() {
    renderer.setRenderTarget(main)
    renderer.setClearColor(0x000000, 1)
    renderer.clear(true, true, false)
    renderer.render(scene, camera)
    const glow = bloom()
    finish.uniforms.tColor.value = main.texture
    finish.uniforms.tDepth.value = main.depthTexture
    finish.uniforms.tBloom.value = glow
    finish.uniforms.near.value = camera.near
    finish.uniforms.far.value = camera.far
    renderer.setRenderTarget(null)
    renderer.render(finishPass.scene, ortho)
  }

  return {
    renderer, scene, camera, finish: finish.uniforms, resize, render,
    get scale() { return scale }, get msaa() { return msaa },
    maxSamples: caps.maxSamples || 0
  }
}
