import * as T from 'three'

// A noctule banking over the harbour. Draw half the sail and mirror the
// ribs so its crimson light survives mip filtering through the cloud bank.
function beacon(){
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=512
  const c=canvas.getContext('2d')
  c.translate(512,256)
  c.fillStyle='#fff'
  c.shadowColor='#fff'
  c.shadowBlur=19
  const sail=new Path2D('M-2 156 L35 91 Q70 42 130 100 Q146 28 235 53 Q258 -14 343 7 L468 -162 L278 -119 L167 -65 L76 12 L43 4 L28 -75 L9 -35 L-2 -38Z')
  for(const sign of [1,-1]){
    c.setTransform(sign,0,0,1,512,256)
    c.fill(sail)
  }
  return new T.CanvasTexture(canvas)
}

export function firmament(ctx,sky){
  const mat=new T.ShaderMaterial({
    name:'Hour of the swifts',
    uniforms:{...ctx.u,night:ctx.u.dusk,dye:{value:sky},leeward:{value:ctx.art.east??sky},beacon:{value:beacon()}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
        #ifdef USE_REVERSED_DEPTH_BUFFER
        gl_Position.z=0.;
        #endif
      }`,
    fragmentShader:`
      uniform float time,night,paint;
      uniform sampler2D dye,leeward,beacon;
      uniform vec3 sun;
      varying vec3 direction;
      float skySeed(vec3 p) {
        p=fract(p*vec3(.1142,.1031,.1227));
        p+=dot(p,p.yzx+29.17);
        return fract((p.x+p.y)*p.z);
      }
      float skyNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        float a=skySeed(vec3(i,1.)),b=skySeed(vec3(i+vec2(1.,0.),1.));
        float c=skySeed(vec3(i+vec2(0.,1.),1.)),d=skySeed(vec3(i+1.,1.));
        return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
      }
      float smog(vec2 p){
        float v=0.,a=.55;
        for(int i=0;i<5;i++){v+=a*skyNoise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}
        return v;
      }
      vec3 twilight(vec3 d,float h) {
        if(h<.074)return vec3(0.);
        vec3 field=d*148.;
        vec3 cell=floor(field);
        float spark=skySeed(cell);
        vec3 b=fract(field)-.5;
        float pin=1.-smoothstep(.032,.122,length(b));
        float light=pin*smoothstep(.9,.996,spark)*smoothstep(.076,.345,h);
        vec3 lunar=normalize(vec3(.692,.246,.761));
        vec3 dl=d-lunar;
        float dist=length(dl);
        float glow=.2*exp(-dist*7.)+.3*exp(-dist*30.);
        vec3 sphere=dl/.035;
        sphere-=lunar*sqrt(max(0.,1.-dot(sphere,sphere)));
        float lit=smoothstep(-.09,.12,dot(sphere,sun));
        float bands=sin(1620.*dl.x+3070.*dl.y)*.023+cos(892.*dl.z-1051.*dl.y)*.037;
        float face=(1.-smoothstep(.034,.036,dist))*(.25+(.8+bands)*lit);
        return vec3(.9,.35,.45)*(glow*1.6+light*.5)+vec3(1.3,1.12,1.1)*face;
      }
      void main(){
        vec3 ray=normalize(direction);
        vec2 east=ray.xz/max(length(ray.xz),.001);
        float arc=atan(east.x,-east.y);
        float height=asin(clamp(ray.y,-1.,1.));
        float glowDir=dot(east,normalize(sun.xz));
        float west=smoothstep(-.29,.66,glowDir);
        float starward=dot(ray,normalize(vec3(sun.x,.156,sun.z)));
        float h=smoothstep(-.12,.94,height);
        // The two paintings meet along a soft crescent that follows the sun.
        // Let the highest cirrus slide just a little faster than the cloud bank.
        float u0=.414+arc*.229+.016*sin(.025*time)*(1.+h);
        float v0=.136+.90*(1.-exp(-3.76*max(-.08,height)))+.017*sin(4.*arc+.022*time);
        vec2 unroll=vec2(u0,clamp(v0,.015,.996));
        float skyway=atan(-east.x,east.y);
        vec2 u2=vec2(.445+.224*skyway+.027*sin(.018*time),clamp(.014+1.32*height,.015,.997));
        vec3 back=texture2D(leeward,u2).rgb;
        float cloud=dot(back,vec3(.31,.56,.13));
        vec3 direct=texture2D(dye,unroll).rgb;
        vec3 celadon=mix(vec3(.96,.674,.68),vec3(.239,.292,.585),smoothstep(-.02,.83,height));
        vec3 cool=mix(celadon,back*vec3(.92,.934,1.03)+vec3(.07,-.021,.028),.78);
        vec3 zenith=vec3(.117,.167,.406);
        direct=mix(direct,zenith,smoothstep(.382,.88,height));
        vec3 air=mix(cool,direct,west);
        air=mix(air,zenith,smoothstep(.817,1.445,height));
        float clouds=(mix(cloud,dot(direct,vec3(.31,.56,.13)),west)-.45)*(1.-smoothstep(.54,1.05,height));
        float nightPhase=max(0.,glowDir);
        // The city lights a low red ceiling: hot magenta at the horizon,
        // crimson overhead, the cloud bank lit from below.
        float lift=smoothstep(-.06,.5,height);
        vec3 evening=mix(vec3(.95,.12,.26),vec3(.42,.025,.07),smoothstep(-.02,.16,height));
        evening=mix(evening,vec3(.12,.008,.03),smoothstep(.16,.75,height));
        evening+=vec3(.35,.05,.09)*pow(nightPhase,3.)*(1.-lift);
        // Banks of smog, procedural so they wrap the whole dome: dark tops,
        // undersides lit pink by the streets.
        vec2 dome=ray.xz/(max(ray.y,0.)+.16)*vec2(.55,1.6)+vec2(.006*time,0.);
        float puff=smog(dome*1.15);
        float under=smog(dome*1.15+vec2(.0,.09));
        float bank=smoothstep(.42,.78,puff)*smoothstep(-.02,.06,height)*(1.-smoothstep(.55,.95,height));
        float glowUnder=clamp((puff-under)*3.5+.35,0.,1.);
        evening=mix(evening,mix(vec3(.13,.01,.035),vec3(.85,.16,.3),glowUnder*(1.-lift*.6)),bank*.85);
        evening+=vec3(.22,.02,.07)*smoothstep(.3,.9,smog(dome*3.1))*(1.-h)*(1.-bank);
        if(night>.001)evening+=twilight(ray,height);
        vec2 signalUV=vec2(arc-.274,height-.096);
        float scatter=exp(-54.*dot(signalUV,signalUV));
        float mask=texture2D(beacon,signalUV/vec2(.32,.16)+.5).a;
        float cone=1.-smoothstep(.004,.012+.071*smoothstep(-.02,.13,height),
          abs(signalUV.x+.40*signalUV.y));
        float shaft=cone*smoothstep(-.01,.04,height)*(1.-smoothstep(.09,.13,height));
        evening*=1.-.7*scatter;
        evening+=vec3(1.,.009,.035)*(.13*scatter+(.43*shaft+2.2*mask)*(.65+.63*under-.37*bank));

        // A narrow peach wash still catches the underside of the cloud bank.
        float horizonLight=smoothstep(-.08,.038,height)*(1.-smoothstep(.066,.558,height));
        float key=smoothstep(.06,.24,height);
        float rose=(1.-.83*west)*horizonLight;
        float warmth=clamp(.51+2.1*(back.r-back.b),.0,1.);
        vec3 blush=(mix(vec3(.135,-.068,-.067),vec3(.183,-.115,-.126),warmth)*rose+
          (.35+.45*west)*vec3(.089,-.043,-.054)*horizonLight);
        air+=.83*blush*(.94-.34*key);
        air=mix(air,evening,night);
        float disc=1.-smoothstep(.000115,.000148,1.-starward);
        vec3 sunset=exp((starward-1.)*19.)*vec3(.223,.117,.068)
          +exp((starward-1.)*85.)*vec3(.406,.195,.055)
          +exp((starward-1.)*570.)*vec3(.531,.34,.116);
        air+=(sunset+disc*vec3(1.88,1.70,1.27))*(1.-night);
        vec3 real=mix(vec3(.982,.716,.572),vec3(.29,.47,.73),smoothstep(-.04,.65,height));
        real+=vec3(.9,.65,.37)*(pow(max(0.,starward),70.)+disc);
        air=mix(real*(1.-.66*night),air,paint);
        air=mix(air,mix(vec3(.26,.227,.446),vec3(.3,.03,.08),night)*(1.-.4*night),1.-smoothstep(-.16,.012,height));
        gl_FragColor=vec4(air,1.);
      }`,
    side:T.BackSide,depthWrite:false
  })
  const shell=new T.Mesh(new T.SphereGeometry(10,40,22),mat)
  shell.name='Evening sky'
  shell.frustumCulled=false
  shell.renderOrder=1000
  ctx.scene.add(shell)
}
