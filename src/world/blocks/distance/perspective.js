// By the last reaches, individual reflections on buildings are mostly
// lost. The daylit planes still take on the colour of the sky behind them.
export const perspective=/* glsl */`
  vec3 afterglow(vec2 dir,float haze){
    float warm=pow(clamp(dot(dir,normalize(sun.xz))*.5+.5,0.,1.),3.);
    float evening=smoothstep(-.82,.88,dir.x);
    vec3 blue=mix(vec3(.409,.538,.747),vec3(.555,.419,.672),evening);
    blue=mix(blue,vec3(.781,.581,.724),haze);
    vec3 peach=mix(vec3(.917,.518,.489),vec3(1.067,.786,.583),haze);
    vec3 violet=mix(vec3(.117,.133,.298),vec3(.248,.232,.421),haze);
    violet+=vec3(.161,.069,.032)*warm;
    return mix(mix(blue,peach,warm),violet,night);
  }
  vec3 dissolve(vec3 color,vec3 p){
    vec2 ray=p.xz-cameraPosition.xz;
    float d=max(1.,length(ray));
    // Fade the final 1.6 km before clipping. Keep luminous windows
    // brighter than the horizon even at grazing angles.
    float haze=smoothstep(6200.,7800.,d);
    vec3 distant=afterglow(ray/d,haze);
    float lit=smoothstep(.34,1.,max(color.r,max(color.g,color.b)));
    return mix(color,distant,haze*(1.-.7*lit));
  }
`
