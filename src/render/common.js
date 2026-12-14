// GLSL shared by the sky, the world and the post passes.
// The palette of the night: black zenith, crimson haze, a hot red horizon.
export const skyGLSL = /* glsl */`
uniform vec3 uMoonDir;
uniform float uTime;

float hash12(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float hash13(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.zyx+31.32);
  return fract((p.x+p.y)*p.z);
}
float vnoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),u.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),u.x),u.y);
}
float fbm(vec2 p){
  float a=.5,s=0.;
  for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+vec2(17.1,3.7);a*=.5;}
  return s;
}

// Sky radiance along a direction (linear HDR, before grading).
vec3 skyColor(vec3 d){
  float y=d.y;
  float h=max(y,0.);
  vec3 horizon=vec3(1.1,.065,.03);
  vec3 low=vec3(.5,.022,.02);
  vec3 high=vec3(.1,.008,.02);
  vec3 zenith=vec3(.012,.004,.014);
  vec3 c=mix(horizon,low,smoothstep(0.,.09,h));
  c=mix(c,high,smoothstep(.07,.32,h));
  c=mix(c,zenith,smoothstep(.28,.85,h));
  // Hotter towards the moon, cooler and darker away from it.
  vec2 az=normalize(d.xz+1e-5), maz=normalize(uMoonDir.xz);
  float toward=dot(az,maz)*.5+.5;
  c*=mix(.62,1.25,toward*toward);
  // Under the horizon: the glow of the streets through smog.
  c=mix(c,vec3(.2,.03,.02),smoothstep(0.,-.12,y));
  return c;
}
`

// Rotated, distance-adaptive surface halftone (after swing's wash.frag, MIT).
// Returns the distance to the nearest dot and the width of one pixel in dot units.
export const halftoneGLSL = /* glsl */`
vec2 halftone(vec2 q,vec2 w,float dist){
  float octave=log2(max(dist,1.5)*.016);
  float fine=floor(octave),between=octave-fine;
  float cell=exp2(fine),grow=exp2(between);
  vec2 g=mat2(.7071,.7071,-.7071,.7071)*q/cell;
  vec2 id=floor(g+.5);
  vec2 odd=step(.25,fract(id*.5));
  float spot=length(g-id)/(grow*(1.-between*max(odd.x,odd.y))+.0001);
  return vec2(spot,.6*(w.x+w.y)/(cell*grow));
}
`
