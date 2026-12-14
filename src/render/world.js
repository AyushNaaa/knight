import * as T from 'three'
import { skyGLSL, halftoneGLSL } from './common.js'

// The one material the whole city is drawn with. Surfaces are decoded from
// a per-vertex record: kind, seed and two parameters (see world/builder.js).

const vertex = /* glsl */`
attribute vec4 surf;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vSurf;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  vPos=world.xyz;
  vNormal=normalize(mat3(modelMatrix)*normal);
  vUv=uv;
  vColor=color;
  vSurf=surf;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`

const fragment = /* glsl */`
precision highp float;
${skyGLSL}
${halftoneGLSL}
uniform vec3 uKeyDir;
uniform vec3 uPlayer;
uniform float uFogDensity;
uniform float uFogFalloff;
uniform sampler2D uStreetLight;
uniform vec4 uStreetRect;
uniform float uLit;
uniform float uFlash;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vSurf;

float gray(vec3 c){return dot(c,vec3(.299,.587,.114));}

// The lamp in one room: mostly amber, some cool white, a few neon tints.
vec3 roomLamp(float h){
  if(h<.6) return vec3(1.,.6,.3);
  if(h<.8) return vec3(.85,.8,.78);
  if(h<.84) return vec3(.35,.8,1.);
  if(h<.92) return vec3(1.,.25,.12);
  if(h<.94) return vec3(1.,.35,.65);
  return vec3(1.,.75,.48);
}

vec3 streetLight(vec3 p){
  vec2 uv=(p.xz-uStreetRect.xy)/uStreetRect.zw;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return vec3(0.);
  return texture2D(uStreetLight,uv).rgb;
}

// Windows on a facade. Returns emitted light; sets glass to the window mask.
vec3 windows(vec2 uv,float seed,float colW,float floorH,vec3 N,vec3 eye,float dist,bool curtain,out float glass){
  vec2 cell=vec2(colW,floorH);
  bool lobby=uv.y<5.6&&!curtain;
  if(lobby){ cell=vec2(colW*2.,5.6); }
  vec2 g=uv/cell;
  vec2 id=floor(g), f=fract(g);
  vec2 fw=fwidth(g);
  float style=floor(fract(seed*7.13)*4.);
  vec2 lo=vec2(.17,.2), hi=vec2(.83,.86);
  if(curtain){ lo=vec2(.04,.05); hi=vec2(.96,.95); }
  else if(lobby){ lo=vec2(.05,.06); hi=vec2(.95,.72); }
  else if(style<.5){ lo=vec2(.2,.24); hi=vec2(.8,.84); }
  else if(style<1.5){ lo=vec2(-.1,.28); hi=vec2(1.1,.82); }
  else if(style<2.5){ lo=vec2(.32,-.1); hi=vec2(.68,1.1); }
  else { lo=vec2(.08,.12); hi=vec2(.92,.9); }
  vec2 e=max(fw,vec2(.0001))*.75;
  vec2 m=smoothstep(lo-e,lo+e,f)*(1.-smoothstep(hi-e,hi+e,f));
  float win=m.x*m.y;
  // Far away the grid is finer than a pixel: use its average coverage.
  float cover=clamp((hi.x-lo.x),0.,1.)*clamp((hi.y-lo.y),0.,1.);
  float far=smoothstep(.1,.38,max(fw.x,fw.y));
  win=mix(win,cover,far);
  glass=win;
  // Which rooms are lit: building-wide occupancy, whole lit floors, dark floors.
  float occupancy=mix(.03,.26,fract(seed*13.7))*uLit;
  float floorRoll=hash12(vec2(id.y,seed*91.));
  if(floorRoll<.08) occupancy=.8;
  else if(floorRoll>.8) occupancy*=.2;
  float h=hash12(id+seed*173.);
  float lit=step(h,occupancy);
  float tone=hash12(id*1.7+seed*37.);
  vec3 lamp=roomLamp(tone);
  if(lobby){
    // Shops: saturated interiors, one sign colour per frontage.
    lit=step(.2,h);
    float k=fract(tone*3.1);
    lamp=k<.3?vec3(1.,.45,.2):k<.5?vec3(.25,.75,1.):k<.68?vec3(1.,.25,.55):k<.85?vec3(1.,.8,.5):vec3(.5,1.,.6);
    lamp*=1.1;
  }
  // A few screens flicker; most rooms are steady.
  float flick=tone>.93?.75+.25*step(.4,fract(uTime*(1.+tone*4.)+h*9.)):1.;
  // Interior mapping: trace the view ray into a box room behind the pane,
  // so every lit window has a floor, a ceiling, walls and a back wall.
  vec3 T=normalize(cross(vec3(0.,1.,0.),N));
  vec3 v=-eye;
  vec3 vt=vec3(dot(v,T),v.y,-dot(v,N));
  vec3 rp=vec3(f.x*cell.x,f.y*cell.y,0.);
  float depth=mix(4.,9.,hash12(id+5.3));
  vec3 inv=1./max(abs(vt),vec3(1e-4))*sign(vt+1e-7);
  float tx=((vt.x>0.?cell.x:0.)-rp.x)*inv.x;
  float ty=((vt.y>0.?cell.y:0.)-rp.y)*inv.y;
  float tz=(depth-rp.z)*inv.z;
  float tt=min(min(tx,ty),tz);
  vec3 hit=rp+vt*tt;
  float wallShade=tz<min(tx,ty)?1.:(ty<tx?(vt.y>0.?1.35:.35):.6);
  // Furniture and people as dark shapes against the back wall.
  float shape=0.;
  if(tz<min(tx,ty)){
    float k=hash12(id+9.1);
    vec2 bw=hit.xy/cell;
    shape=step(.55,k)*step(abs(bw.x-fract(k*7.)),.12+.1*k)*step(bw.y,.45+.3*fract(k*3.));
  }
  float glowTop=mix(.7,1.3,smoothstep(.1,1.,hit.y/cell.y));
  float blinds=step(.72,hash12(id+3.1))*step(.5,fract(f.y*9.))*.6;
  float strength=mix(.9,2.,hash12(id+7.7))*wallShade*glowTop*(1.-blinds)*(1.-.85*shape)*flick;
  vec3 room=lamp*strength*lit;
  room=mix(room,vec3(1.,.6,.34)*occupancy*1.05,far);
  // Dark panes mirror the red sky, faintly.
  vec3 r=reflect(-eye,N);
  r.y=abs(r.y)*.6+.03;
  float fres=.04+.96*pow(1.-clamp(dot(eye,N),0.,1.),5.);
  vec3 mirror=skyColor(normalize(r))*mix(.018,.32,fres)+vec3(.003,.002,.006);
  // Mullion shadow at the pane edge.
  float frame=smoothstep(0.,.06,min(min(f.x-lo.x,hi.x-f.x),min(f.y-lo.y,hi.y-f.y))*4.);
  vec3 outv=(room*mix(.5,1.,frame)+mirror*(1.-lit*(1.-far)))*win;
  // A lit sign band over each shop.
  if(lobby&&uv.y>4.55&&uv.y<5.35){
    float sid=hash12(vec2(floor(uv.x/(cell.x*3.)),seed*19.));
    vec3 sc=.5+.5*cos(6.2832*(sid+vec3(0.,.33,.67)));
    sc=mix(sc,vec3(1.,.1,.05),step(.55,sid));
    float letters=step(.4,hash12(floor(vec2(uv.x*2.2,uv.y*3.))+sid*7.))*step(.15,fract(uv.y*3.2));
    outv=sc*(.35+1.6*letters)*step(.25,sid)*(1.-far);
    glass=1.;
  }
  return outv;
}

// Billboards and blade signs.
vec3 screenProgram(vec2 uv,float prog,float hue,float seed){
  vec3 a=.5+.5*cos(6.2832*(hue+vec3(0.,.33,.67)));
  a=mix(a,vec3(1.,.12,.06),step(.5,fract(hue*3.7)));
  vec3 b=.5+.5*cos(6.2832*(hue+.45+vec3(0.,.33,.67)));
  float t=uTime;
  vec3 c=vec3(0.);
  if(prog<.5){
    // Scrolling glyph grid.
    vec2 g=uv*vec2(10.,6.)+vec2(0.,t*.8);
    vec2 id=floor(g),f=fract(g);
    float on=step(.45,hash12(id+floor(t*2.)*.1));
    float stroke=step(.2,f.x)*step(f.x,.8)*step(.15,f.y)*step(f.y,.85);
    float pat=step(.5,hash12(floor(f*3.)+id*7.));
    c=a*on*stroke*pat*1.6+a*.08;
  } else if(prog<1.5){
    // A pulsing emblem: rings and a bar.
    vec2 q=uv-.5; q.x*=1.6;
    float r=length(q);
    float ring=smoothstep(.02,0.,abs(r-.28-.03*sin(t*2.)))+smoothstep(.015,0.,abs(r-.18));
    float bar=step(abs(q.y),.035)*step(abs(q.x),.45);
    c=mix(a,b,step(.5,fract(t*.25)))*(ring+bar)*1.8+a*.1;
  } else if(prog<2.5){
    // Scan lines of "text".
    float row=floor(uv.y*8.);
    float len=hash12(vec2(row,floor(t*.5)));
    float text=step(uv.x,len)*step(.3,fract(uv.y*8.))*step(.35,hash12(vec2(floor(uv.x*30.),row)));
    float sweep=smoothstep(.06,0.,abs(fract(t*.3)-uv.y));
    c=a*text*1.5+b*sweep*.9+a*.06;
  } else if(prog<3.5){
    // Vertical blade: stacked glyphs that light in sequence.
    float row=floor(uv.y*6.);
    vec2 f=fract(vec2(uv.x,uv.y*6.));
    float glyph=step(.5,hash12(floor(f*vec2(3.,3.))+row*13.+seed*7.))*step(.12,f.x)*step(f.x,.88)*step(.1,f.y)*step(f.y,.9);
    float seq=step(fract(t*.4+seed),(row+1.)/6.+.2);
    c=a*glyph*seq*2.2+a*.12;
  } else {
    // Chasing border with a solid core.
    vec2 q=abs(uv-.5);
    float border=step(.4,max(q.x,q.y))*step(.5,fract((uv.x+uv.y)*6.-t*2.));
    c=a*(border*2.+.35)+b*step(max(q.x,q.y),.25)*.6;
  }
  // Scanlines and a little interference.
  c*=.82+.18*step(.5,fract(uv.y*90.));
  c*=.9+.1*hash12(vec2(floor(t*24.),floor(uv.y*40.)));
  return c;
}

void main(){
  vec3 p=vPos;
  vec3 N=normalize(vNormal);
  if(!gl_FrontFacing)N=-N;
  vec3 toCam=cameraPosition-p;
  float dist=length(toCam);
  vec3 eye=toCam/max(dist,.001);
  int kind=int(vSurf.x+.5);
  float seed=vSurf.y;
  vec3 base=vColor;
  vec3 col=vec3(0.);
  vec3 emit=vec3(0.);

  // --- lighting terms -----------------------------------------------------
  float ndl=dot(N,uKeyDir);
  // Two hard bands and a halftone in between: drawn, not shaded.
  vec2 page=abs(N.y)>.7?p.xz:(abs(N.x)>abs(N.z)?p.zy:p.xy);
  vec2 ht=halftone(page*1.6,fwidth(page*1.6),dist);
  float band=smoothstep(-.02,.06,ndl);
  float hot=smoothstep(.42,.5,ndl);
  float mid=clamp((ndl+.1)/.6,0.,1.);
  float r=.5*sqrt(mid);
  float dots=1.-smoothstep(r-ht.y,r+ht.y,ht.x);
  // Dots only across the turn from shade into light.
  float turn=smoothstep(-.1,0.,ndl)*(1.-smoothstep(.12,.24,ndl));
  float key=mix(band*.4+hot*.6,dots*.55+hot*.45,turn*step(ht.y,.45)*(1.-smoothstep(150.,400.,dist)));
  vec3 keyColor=vec3(1.,.2,.085)*1.05;
  // Sky fill from above and a cold bounce from below.
  float up=N.y*.5+.5;
  vec3 fill=mix(vec3(.025,.018,.04),vec3(.07,.05,.11),up);
  // The streets light the bottoms of the walls: lamps, signs, shopfronts.
  vec3 street=streetLight(p)*exp(-max(p.y,0.)/(abs(N.y)>.7?3.:9.));
  float rim=pow(1.-clamp(dot(eye,N),0.,1.),5.);
  vec3 rimColor=skyColor(normalize(vec3(-eye.x,.05,-eye.z)))*.08;
  // Contact shading at the base of every wall.
  float ao=mix(.45,1.,smoothstep(0.,7.,p.y));

  vec3 lit=base*(fill+keyColor*key*.62)*ao+base*street*2.2+rimColor*rim*(.3+.7*band);

  if(kind==0||kind==7){
    float glass;
    vec3 w=windows(vUv,seed,max(vSurf.z,.5),max(vSurf.w,.5),N,eye,dist,kind==7,glass);
    if(abs(N.y)>.7){ glass=0.; w=vec3(0.); }
    col=mix(lit,vec3(0.),glass)+w;
    // Spandrels between floors catch a little sheen.
    col+=keyColor*base*hot*.25;
  } else if(kind==1){
    float grit=fbm(p.xz*.35)*.5+.6;
    col=lit*grit;
  } else if(kind==2){
    float flick=vSurf.w>0.?(.7+.3*step(.08,fract(sin(floor(uTime*14.)*91.3+seed*31.)*437.))):1.;
    emit=base*vSurf.z*flick;
  } else if(kind==3){
    col=lit*1.05;
  } else if(kind==4){
    vec3 h=normalize(uKeyDir+eye);
    float spec=smoothstep(.86,.9,dot(N,h));
    col=lit*.9+keyColor*spec*.9+rimColor*rim*.5;
  } else if(kind==5){
    // Wet asphalt with paint.
    vec2 q=vUv;
    vec3 paint=vec3(0.);
    if(vSurf.z>.5){
      float half_=vSurf.w*.5;
      float centre=1.-smoothstep(.05,.08,abs(abs(q.y)-.12));
      float dash=step(.5,fract(q.x/9.));
      float lanes=0.;
      for(float k=1.;k<4.;k++){
        float at=k*3.6;
        if(at<half_-1.5) lanes+=(1.-smoothstep(.06,.1,abs(abs(q.y)-at)))*dash;
      }
      paint=vec3(.9,.55,.1)*centre*.4+vec3(.6,.6,.65)*lanes*.3;
    }
    float puddle=smoothstep(.55,.7,fbm(p.xz*.08));
    vec3 rd=reflect(-eye,N);
    vec3 refl=skyColor(normalize(vec3(rd.x,max(rd.y,.02),rd.z)));
    float fres=.04+.96*pow(1.-clamp(dot(eye,N),0.,1.),5.);
    vec3 sl=streetLight(p);
    col=base*(fill*1.4+sl*2.)+paint*(.25+sl*1.5);
    col+=refl*fres*mix(.1,.5,puddle)+sl*puddle*1.6;
  } else if(kind==6){
    vec2 tile=abs(fract(p.xz/1.5)-.5);
    float seam=smoothstep(.47,.5,max(tile.x,tile.y));
    vec3 sl=streetLight(p);
    col=base*(fill*1.4+sl*2.6)*(1.-.35*seam)+sl*.12;
  } else if(kind==8){
    float blink=vSurf.w>0.?(step(fract(uTime*vSurf.w+seed),.22)*.95+.05):1.;
    emit=base*vSurf.z*blink;
  } else if(kind==9){
    emit=screenProgram(vUv,vSurf.z,vSurf.w,seed)*2.4;
  } else if(kind==10){
    vec3 rd=reflect(-eye,vec3(0.,1.,0.));
    float wave=fbm(vec2(p.x*.02+uTime*.05,p.z*.12));
    rd.xz+=(wave-.5)*.15;
    col=skyColor(normalize(vec3(rd.x,max(rd.y,.01),rd.z)))*.55;
    // Smears of the city's lights on the water.
    float streak=pow(fbm(vec2(p.x*.05,p.z*.004+uTime*.02)),3.)*3.;
    col+=vec3(1.,.35,.15)*streak*smoothstep(3000.,800.,abs(p.z-1500.))*.4;
  }

  // The player's drop shadow, so a landing can be judged.
  if(N.y>.6){
    float below=uPlayer.y-p.y;
    float d=length(p.xz-uPlayer.xz);
    float s=(1.-smoothstep(.4,1.6+below*.03,d))*step(-.3,below)*exp(-max(below,0.)/35.);
    col*=1.-.75*s;
  }

  col+=emit;
  // Height fog: dense and red in the canyons, thinning with altitude.
  vec3 ray=-eye;
  float fy=ray.y;
  float start=cameraPosition.y;
  float fogAmt=uFogDensity*exp(-max(start,0.)*uFogFalloff);
  float integral=abs(fy)>1e-4?fogAmt*(1.-exp(-dist*fy*uFogFalloff))/(fy*uFogFalloff):fogAmt*dist;
  float fog=1.-exp(-max(integral,0.));
  vec3 fogDir=normalize(vec3(ray.x,clamp(ray.y,-.06,.25)*.35,ray.z));
  // Smog darkens the middle distance so towers read as silhouettes against
  // the glow; only the far edge of the city melts into the horizon.
  vec3 smog=vec3(.09,.012,.012)+skyColor(fogDir)*.08;
  vec3 fogColor=mix(smog,skyColor(fogDir)*.36,smoothstep(2200.,6000.,dist));
  fogColor*=mix(.6,1.,smoothstep(-60.,300.,p.y));
  // Emitters punch through the haze a little longer.
  float keep=clamp(gray(emit)*.15,0.,.6);
  col=mix(col,fogColor,fog*(1.-keep));
  // Lightning: a cold flash from above, strongest on tops and high faces.
  if(uFlash>.001){
    float face=clamp(N.y*.7+.3+dot(N,normalize(vec3(-.4,.6,.5)))*.4,0.,1.);
    float toward=smoothstep(-.2,.8,dot(N,normalize(vec3(-.4,.6,.5))));
    col+=vec3(.55,.6,1.)*uFlash*face*toward*(.05+base*2.6)*smoothstep(-40.,200.,p.y)*(1.-fog*.7);
  }
  gl_FragColor=vec4(col,1.);
}
`

export function worldMaterial(shared) {
  return new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    vertexColors: true,
    uniforms: shared
  })
}

// A top-down map of street light: lamps, signs and shopfronts, painted once
// with additive radial gradients and sampled by every low surface.
export function streetLightMap(city, size = 2048) {
  const { x0, x1, z0, z1 } = city.bounds
  const pad = 40
  const rect = [x0 - pad, z0 - pad, (x1 - x0) + pad * 2, (z1 - z0) + pad * 2]
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  g.fillStyle = '#000'
  g.fillRect(0, 0, size, size)
  g.globalCompositeOperation = 'lighter'
  const sx = size / rect[2], sz = size / rect[3]
  const at = (x, z) => [(x - rect[0]) * sx, (z - rect[1]) * sz]
  const glow = (x, z, radius, c, a) => {
    const [px, pz] = at(x, z)
    const r = radius * sx
    const grad = g.createRadialGradient(px, pz, 0, px, pz, r)
    const rgb = c.map(v => Math.round(Math.min(1, v) * 255)).join(',')
    grad.addColorStop(0, `rgba(${rgb},${a})`)
    grad.addColorStop(.35, `rgba(${rgb},${a * .45})`)
    grad.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = grad
    g.fillRect(px - r, pz - r, r * 2, r * 2)
  }
  // Shopfront spill along every block edge.
  const { xs, zs } = city.streets
  g.lineWidth = 5 * sx
  for (const [bx0, bx1] of xs) for (const [bz0, bz1] of zs) {
    const [ax, az] = at(bx0, bz0), [bx, bz] = at(bx1, bz1)
    g.strokeStyle = 'rgba(150,70,40,.22)'
    g.strokeRect(ax, az, bx - ax, bz - az)
  }
  for (const l of city.lamps) glow(l.x, l.z, 13, l.c, .5)
  for (const s of city.signs) if (s.y < 40) glow(s.x, s.z, 11, s.color, .55)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.NoColorSpace
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  return { texture: tex, rect: new T.Vector4(...rect) }
}
