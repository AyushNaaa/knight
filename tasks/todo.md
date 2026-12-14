# VANTA: Neo City

An open-world grapple-swing and glide game in a neo-noir future city: red sky, black
towers, neon, hover traffic. Built with Three.js + Vite and deployed to GitHub Pages
(https://ayushnaaa.github.io/vanta/).

Movement physics, camera and input are ported from earthtojake/swing (MIT, (c) 2026
Thompson Labs LLC). The city, renderer, character, glide/boost mechanics, audio and
game modes are new.

The aesthetic is an homage only: no DC names, logos or characters.

## Reference analysis (swing)
- Fixed 60 Hz step. The `motor` (motor.js) is a state machine (ground/land/jump/air/swing/
  wall/vault/swim) with moves (zip/point/launch/corner/skid/roll).
- World collision is a list of yawed boxes and cylinders (`ctx.shapes`) on a 12 m grid
  (geometry.js). Tags drive behaviour: building, parapet (auto-stepped below 0.54 m),
  prop, ground.
- Swing: hooks.js scores grip points on exposed faces of `grip` shapes and forecasts
  1.3 s of travel. strand.js is the rope. Release quality comes from the climb angle on a
  loaded line (best at 0.2 rad or more) and builds `flow`.
- Camera: a physical boom with collision. It auto-pitches with the fall unless the
  pointer is captured.
- Render: a custom material plus a finish pass: depth ink, plate misregistration, bloom,
  grain, flourishes.

## Done
- [x] Clone and analyse the reference; port the motion, camera and input code
- [x] Vite + three@0.180 scaffold with `base: './'`
- [x] City generator: grid, districts, deco/gothic/rotunda/low-rise archetypes, spire,
      skybridges, parapets, rooftop clutter, blade signs, billboards, lamps, far skyline,
      bay and bridge
- [x] World shader: interior-mapped windows, shopfronts and sign bands, toon key and
      halftone, wet roads, street light map, red height fog, drop shadow, lightning
- [x] Sky: crimson gradient, torn clouds, halftone moon, stars, lightning in the clouds
- [x] Post: HDR MSAA target, depth ink, plates, screened bloom kept off the figure, speed
      smear, flourishes (burst, lines, impact, boost), grade, grain, vignette
- [x] Hero: procedural suit, chevrons front and back, gauntlet and calf lights, eye
      slits, membrane wings, jet flames, boot light trails, full procedural animation set
- [x] Cable with cast, ring and a white-hot perfect-release window
- [x] Glide (Shift in air) with an opening burst and dive-swoop; jet boost with charges
- [x] Hover traffic (two street-level lanes and six high lanes, police strobes),
      searchlights, airships with screens, drizzle
- [x] Input: keyboard/mouse with pointer lock; gamepad
- [x] HUD: speed, altitude, jets, style chain and callouts; start and pause card
- [x] Audio: WebAudio wind, wings, grapple, zip, jets, landing, sirens, thunder, darksynth
      loop that follows speed
- [x] Night Run: a 12-gate loop round the spire, x-ray rings, light pillar, off-screen
      arrow, splits and best time; 30 data shards saved in the browser
- [x] Dynamic resolution governor; the loop survives a failed frame
- [x] Camera shake, lens kick, slow motion on perfect releases and swoops; intro swoop
- [x] Deploy: repo AyushNaaa/vanta, GitHub Actions to Pages

- [x] Touch controls (stick, look drag, hold buttons); logic checked with synthetic touches
- [x] Lamp light cones and steam plumes
- [x] Settings: look speed, invert, graphics preset, music

## Next (ideas)
- [ ] Hero: sculpted cowl and hands, cloth-like wing folding
- [ ] Ridable hover traffic through `ctx.movers` (the motor already supports cars)
- [ ] Screen-space reflections on wet streets

## Review
The live site works end to end at https://ayushnaaa.github.io/vanta/ (nine GitHub Actions
deploys, all green). The ported motor carries the swing feel; glide and jets extend it.
Timed releases are rewarded visibly (white-hot line, callouts, slow motion, chain).
A 38-second fuzz run of random inputs produced no NaNs, nothing out of bounds and no
console errors.

## Verification log
- Scripted pilots in the browser: run off the roof, glide, swing, release, boost and
  wall climb all work. An avenue swing chain with releases timed on the angle grades
  every release at 1.0, maxes flow, reaches x2 chain and gains height at about 73 m/s.
- Intel Iris Xe at 1504x868 with 4x MSAA: about 60 fps (p50 17 ms, p95 19 ms while
  swinging).
- Fuzz: 38 s of random inputs crossed every mode (air, swing, wall, jump, land, ground),
  reached 91 m/s, with no NaN, nothing out of bounds and no console errors.
- Live site: glide off the start tower confirmed on GitHub Pages.
- Fixed: a resize crash (bloom targets disposed through their wrapper), a grey figure
  caused by bloom veiling glare, emblems hidden inside the torso, a spawn facing a wall,
  and race gates doubling back.
