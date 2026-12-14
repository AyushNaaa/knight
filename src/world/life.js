import * as T from 'three'
import { K } from './builder.js'

// Things that move: hover traffic in lanes over the streets, searchlights
// sweeping the smog, airships with screens, and a fine red drizzle.

// Additive light that leaves the figure mask (alpha) untouched.
export function glowBlend(material) {
  return Object.assign(material, {
    transparent: true, depthWrite: false, blending: T.CustomBlending,
    blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor
  })
}

function carGeometry() {
  // A wedge-nosed hover car, 5 m long, built from a few boxes.
  const parts = []
  const body = new T.BoxGeometry(2.2, .9, 5)
  const p = body.attributes.position
  for (let i = 0; i < p.count; i++) {
    // Taper the nose and pull the roof in.
    if (p.getZ(i) > 0) p.setX(i, p.getX(i) * .8)
    if (p.getY(i) > 0) { p.setX(i, p.getX(i) * .75); if (p.getZ(i) > 0) p.setY(i, p.getY(i) - .35) }
  }
  body.computeVertexNormals()
  parts.push(body)
  const cabin = new T.BoxGeometry(1.4, .55, 2.2); cabin.translate(0, .65, -.4); parts.push(cabin)
  const fin = new T.BoxGeometry(.15, .5, 1.2); fin.translate(0, .55, -2); parts.push(fin)
  // Light bars: front (white) and rear (red), marked by vertex colour later.
  const head = new T.BoxGeometry(1.6, .14, .1); head.translate(0, 0, 2.52); parts.push(head)
  const tail = new T.BoxGeometry(2.0, .16, .1); tail.translate(0, .05, -2.52); parts.push(tail)
  const under = new T.BoxGeometry(1.6, .06, 3.6); under.translate(0, -.47, 0); parts.push(under)
  const kinds = [0, 0, 0, 1, 2, 3]
  let total = 0
  for (const g of parts) total += g.attributes.position.count
  const merged = new T.BufferGeometry()
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), kind = new Float32Array(total)
  const idx = []
  let off = 0
  parts.forEach((g, k) => {
    const gi = g.index ? g.index.array : null
    pos.set(g.attributes.position.array, off * 3)
    nor.set(g.attributes.normal.array, off * 3)
    kind.fill(kinds[k], off, off + g.attributes.position.count)
    if (gi) for (const i of gi) idx.push(i + off)
    off += g.attributes.position.count
  })
  merged.setAttribute('position', new T.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new T.BufferAttribute(nor, 3))
  merged.setAttribute('part', new T.BufferAttribute(kind, 1))
  merged.setIndex(idx)
  return merged
}

export function createLife(scene, city, shared) {
  const rnd = (() => { let s = 99; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
  const R = (a, b) => a + (b - a) * rnd()

  // --- traffic -----------------------------------------------------------------
  const lanes = []
  const heights = [4.5, 7, 24, 38, 55, 80, 120, 170]
  const { streetsX, streetsZ } = city.streets
  for (const [x0, x1] of streetsX) {
    const cx = (x0 + x1) / 2
    for (const h of heights) if (rnd() < .55) lanes.push({ axis: 'z', at: cx, y: h + R(-3, 3), width: x1 - x0 })
  }
  for (const [z0, z1] of streetsZ) {
    const cz = (z0 + z1) / 2
    for (const h of heights) if (rnd() < .55) lanes.push({ axis: 'x', at: cz, y: h + R(-3, 3), width: z1 - z0 })
  }
  const SPAN = city.bounds.x1 + 300
  const cars = []
  for (const lane of lanes) {
    const n = Math.floor(R(3, 9))
    for (let i = 0; i < n; i++) {
      const dir = rnd() < .5 ? 1 : -1
      cars.push({
        lane, dir, s: R(-SPAN, SPAN), speed: R(22, 48) * (lane.y > 100 ? 1.4 : 1),
        side: dir * (lane.width * .18 + R(-.5, .5)), bob: R(0, 6.28),
        police: rnd() < .06, tint: rnd()
      })
    }
  }
  const carMat = new T.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uKeyDir: shared.uKeyDir },
    vertexShader: /* glsl */`
      attribute float part;
      attribute vec3 instanceTint;
      varying float vPart; varying vec3 vN; varying vec3 vTint; varying vec3 vP; varying vec3 vLocal;
      void main(){
        vPart=part; vTint=instanceTint; vLocal=position;
        mat4 m=modelMatrix*instanceMatrix;
        vec4 w=m*vec4(position,1.);
        vP=w.xyz; vN=normalize(mat3(m)*normal);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uKeyDir;
      varying float vPart; varying vec3 vN; varying vec3 vTint; varying vec3 vP; varying vec3 vLocal;
      void main(){
        vec3 eye=normalize(cameraPosition-vP);
        float rim=pow(1.-abs(dot(eye,vN)),3.);
        float key=smoothstep(0.,.08,dot(vN,uKeyDir));
        vec3 col=vec3(.03,.03,.04)*(.5+key)+vec3(1.,.15,.07)*rim*.25;
        // tint.x: police flag; tint.y: hue of the underglow.
        if(vPart>.5&&vPart<1.5) col=vec3(2.4,2.2,2.);
        else if(vPart>1.5&&vPart<2.5){
          col=vec3(3.,.12,.06);
          if(vTint.x>.5) col=mix(vec3(3.,.1,.08),vec3(.2,.5,3.5),step(.5,fract(uTime*3.+step(0.,vLocal.x)*.5)));
        } else if(vPart>2.5){
          col=mix(vec3(1.,.15,.05),vec3(.1,.7,1.),step(.6,vTint.y))*1.6;
        }
        float d=length(cameraPosition-vP);
        float fog=1.-exp(-d/1400.);
        col=mix(col,vec3(.09,.012,.012),fog*(vPart>.5?.35:1.));
        gl_FragColor=vec4(col,1.);
      }`
  })
  const traffic = new T.InstancedMesh(carGeometry(), carMat, cars.length)
  const tints = new Float32Array(cars.length * 3)
  cars.forEach((c, i) => tints.set([c.police ? 1 : 0, c.tint, 0], i * 3))
  traffic.geometry.setAttribute('instanceTint', new T.InstancedBufferAttribute(tints, 3))
  traffic.frustumCulled = false
  traffic.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(traffic)
  const m4 = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), one = new T.Vector3(1, 1, 1), e = new T.Euler()

  // --- searchlights ---------------------------------------------------------------
  const beamGeo = new T.CylinderGeometry(9, .6, 900, 24, 1, true)
  beamGeo.translate(0, 450, 0)
  const beamMat = glowBlend(new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { uTime: shared.uTime },
    vertexShader: `varying float vH; varying vec3 vN; varying vec3 vP; void main(){ vH=position.y/900.; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; varying float vH; varying vec3 vN; varying vec3 vP;
      void main(){ vec3 eye=normalize(cameraPosition-vP); float edge=pow(abs(dot(eye,normalize(vN))),1.6);
        float fall=pow(1.-vH,2.2);
        float dust=.75+.25*sin(vH*60.-uTime*2.);
        gl_FragColor=vec4(vec3(1.,.55,.4)*edge*fall*dust*.16,0.); }`
  }))
  const lights = []
  const tall = [...city.towers].filter(t => t.h > 120).sort(() => rnd() - .5).slice(0, 9)
  for (const t of tall) {
    const m = new T.Mesh(beamGeo, beamMat)
    m.position.set(t.x, t.h + 2, t.z)
    m.frustumCulled = false
    scene.add(m)
    lights.push({ mesh: m, phase: R(0, 6.28), speed: R(.12, .3) * (rnd() < .5 ? -1 : 1), tilt: R(.35, .7) })
  }

  // --- airships -----------------------------------------------------------------
  const ships = []
  const hull = new T.SphereGeometry(1, 32, 16)
  hull.scale(14, 13, 60)
  const shipMat = new T.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uKeyDir: shared.uKeyDir },
    vertexShader: `varying vec3 vN; varying vec3 vP; varying vec3 vL; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uKeyDir; varying vec3 vN; varying vec3 vP; varying vec3 vL;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec3 eye=normalize(cameraPosition-vP);
        float rim=pow(1.-abs(dot(eye,vN)),2.5);
        float key=smoothstep(0.,.1,dot(vN,uKeyDir));
        vec3 col=vec3(.03,.025,.035)*(.6+key)+vec3(1.,.12,.05)*rim*.5;
        // A long screen down each flank.
        float side=abs(vL.x);
        if(side>8.&&abs(vL.y)<6.&&abs(vL.z)<38.){
          vec2 uv=vec2(vL.z/76.+.5,vL.y/12.+.5);
          float row=floor(uv.y*5.);
          float scroll=fract(uv.x*3.-uTime*.15+row*.13);
          float glyph=step(.45,h(vec2(floor(scroll*24.),row+floor(uTime*.5))))*step(.15,fract(uv.y*5.));
          vec3 c=mix(vec3(1.,.1,.05),vec3(.2,.8,1.),step(.5,fract(uTime*.05)));
          col=c*(glyph*2.2+.15);
        }
        // Running lights.
        col+=vec3(3.,.1,.05)*step(.92,fract(vL.z*.05))*step(abs(vL.y+12.),1.2)*step(.5,fract(uTime*.7));
        float d=length(cameraPosition-vP);
        col=mix(col,vec3(.09,.012,.012),(1.-exp(-d/1800.))*.8);
        gl_FragColor=vec4(col,1.);
      }`
  })
  for (let i = 0; i < 3; i++) {
    const m = new T.Mesh(hull, shipMat)
    scene.add(m)
    ships.push({ mesh: m, r: R(350, 650), y: R(330, 470), speed: R(.012, .02) * (i % 2 ? 1 : -1), phase: i * 2.1 })
  }

  // --- drizzle around the camera ---------------------------------------------------
  const DROPS = 2400
  const rain = new T.BufferGeometry()
  const rp = new Float32Array(DROPS * 2 * 3), seeds = new Float32Array(DROPS * 2)
  for (let i = 0; i < DROPS; i++) {
    const x = R(-40, 40), y = R(-30, 30), z = R(-40, 40), s = rnd()
    rp.set([x, y, z, x, y, z], i * 6)
    seeds[i * 2] = s; seeds[i * 2 + 1] = s + 10
  }
  rain.setAttribute('position', new T.BufferAttribute(rp, 3))
  rain.setAttribute('seed', new T.BufferAttribute(seeds, 1))
  const rainMat = glowBlend(new T.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uCam: { value: new T.Vector3() }, uVel: { value: new T.Vector3() } },
    vertexShader: `attribute float seed; uniform float uTime; uniform vec3 uCam; uniform vec3 uVel; varying float vA;
      void main(){
        float s=fract(seed); float tail=step(5.,seed);
        vec3 p=position;
        p.y=mod(p.y-uTime*(32.+s*10.)-uCam.y,60.)-30.;
        p.x=mod(p.x-uCam.x,80.)-40.; p.z=mod(p.z-uCam.z,80.)-40.;
        vec3 streak=vec3(0.,1.1,0.)+uVel*.025;
        p+=streak*tail;
        vA=(1.-tail*.8)*(1.-smoothstep(10.,40.,length(p.xz)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p+uCam,1.);
      }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(vec3(1.,.5,.42)*vA*.22,0.); }`
  }))
  const drizzle = new T.LineSegments(rain, rainMat)
  drizzle.frustumCulled = false
  scene.add(drizzle)

  // --- lamp cones: light hanging in the wet air under every street lamp --------------
  const coneGeo = new T.CylinderGeometry(.35, 4.2, 7.2, 16, 1, true)
  coneGeo.translate(0, -3.6, 0)
  const coneMat = glowBlend(new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {},
    vertexShader: `attribute vec3 tint; varying vec3 vTint; varying float vH; varying vec3 vN; varying vec3 vP;
      void main(){ vTint=tint; vH=-position.y/7.2; mat4 m=modelMatrix*instanceMatrix; vec4 w=m*vec4(position,1.); vP=w.xyz;
        vN=normalize(mat3(m)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vTint; varying float vH; varying vec3 vN; varying vec3 vP;
      void main(){ vec3 eye=normalize(cameraPosition-vP); float edge=pow(abs(dot(eye,vN)),2.);
        float d=length(cameraPosition-vP); float near=1.-smoothstep(120.,260.,d);
        float a=edge*(1.-vH*.8)*near*.11;
        gl_FragColor=vec4(vTint*a,0.); }`
  }))
  const cones = new T.InstancedMesh(coneGeo, coneMat, city.lamps.length)
  const coneTints = new Float32Array(city.lamps.length * 3)
  city.lamps.forEach((l, i) => {
    m4.makeTranslation(l.x, l.y, l.z)
    cones.setMatrixAt(i, m4)
    coneTints.set(l.c, i * 3)
  })
  coneGeo.setAttribute('tint', new T.InstancedBufferAttribute(coneTints, 3))
  scene.add(cones)

  // --- steam: plumes from street vents and rooftop stacks ---------------------------
  const PUFFS = 7
  const vents = []
  for (const r of city.roofs) if (rnd() < .035 && !r.bridge && r.y < 160) vents.push([r.x + R(-.3, .3) * r.w, r.y + .5, r.z + R(-.3, .3) * r.d, 1.6])
  const { xs, zs } = city.streets
  for (let i = 0; i < 70; i++) {
    const [x0, x1] = streetsX[Math.floor(rnd() * streetsX.length)]
    const [z0, z1] = zs[Math.floor(rnd() * zs.length)]
    vents.push([(x0 + x1) / 2 + R(-4, 4), .1, R(z0, z1), 1])
  }
  const puffGeo = new T.PlaneGeometry(1, 1)
  const puffMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.CustomBlending,
    blendEquation: T.AddEquation, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    uniforms: { uTime: shared.uTime, uLight: shared.uStreetLight, uRect: shared.uStreetRect },
    vertexShader: `attribute vec4 vent; uniform float uTime; varying vec2 vUv; varying float vAge; varying vec3 vP;
      void main(){
        float k=float(gl_InstanceID%${PUFFS});
        float age=fract(uTime*.12+k/${PUFFS}.+vent.x*.013);
        float size=(1.2+age*5.)*vent.w;
        vec3 base=vent.xyz+vec3(sin(age*3.+k)*1.5*age,age*18.*vent.w,cos(age*2.+k)*1.5*age);
        vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
        vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        vec3 p=base+(right*position.x+up*position.y)*size;
        vUv=uv; vAge=age; vP=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uLight; uniform vec4 uRect; varying vec2 vUv; varying float vAge; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){
        vec2 q=vUv-.5; float r=length(q);
        float cloud=n(q*4.+vAge*3.+uTime*.2)*.6+n(q*9.-uTime*.3)*.4;
        float a=smoothstep(.5,.05,r)*(.35+cloud)*sin(vAge*3.14159)*.38;
        vec2 luv=(vP.xz-uRect.xy)/uRect.zw;
        vec3 lit=texture2D(uLight,clamp(luv,0.,1.)).rgb*exp(-max(vP.y,0.)/14.);
        vec3 c=vec3(.75,.32,.28)+lit*3.;
        float d=length(cameraPosition-vP);
        a*=1.-smoothstep(220.,420.,d);
        gl_FragColor=vec4(c,a);
      }`
  })
  const steam = new T.InstancedMesh(puffGeo, puffMat, vents.length * PUFFS)
  const ventAttr = new Float32Array(vents.length * PUFFS * 4)
  vents.forEach((v, i) => { for (let k = 0; k < PUFFS; k++) ventAttr.set(v, (i * PUFFS + k) * 4) })
  puffGeo.setAttribute('vent', new T.InstancedBufferAttribute(ventAttr, 4))
  steam.frustumCulled = false
  scene.add(steam)

  function update(t, dt, camera, motor) {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]
      c.s += c.dir * c.speed * dt
      if (c.s > SPAN) c.s -= SPAN * 2
      if (c.s < -SPAN) c.s += SPAN * 2
      const L = c.lane
      const y = L.y + Math.sin(t * .8 + c.bob) * .6
      if (L.axis === 'z') { pos.set(L.at + c.side, y, c.s); e.set(0, c.dir > 0 ? 0 : Math.PI, 0) }
      else { pos.set(c.s, y, L.at + c.side); e.set(0, c.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0) }
      e.z = Math.sin(t * .6 + c.bob) * .03
      q.setFromEuler(e)
      m4.compose(pos, q, one)
      traffic.setMatrixAt(i, m4)
    }
    traffic.instanceMatrix.needsUpdate = true
    for (const l of lights) {
      const a = l.phase + t * l.speed
      l.mesh.rotation.set(Math.cos(a) * l.tilt, 0, Math.sin(a) * l.tilt)
    }
    for (const s of ships) {
      const a = s.phase + t * s.speed
      s.mesh.position.set(Math.cos(a) * s.r, s.y + Math.sin(t * .2 + s.phase) * 4, Math.sin(a) * s.r)
      s.mesh.rotation.y = -a + (s.speed > 0 ? 0 : Math.PI)
    }
    rainMat.uniforms.uCam.value.copy(camera.position)
    rainMat.uniforms.uVel.value.copy(motor.velocity)
  }
  return { update, cars, ships }
}
