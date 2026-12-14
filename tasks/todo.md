# VANTA: Neo City (working title)

An open-world grapple-swing and glide game in a neo-noir future city: red sky, black
towers, neon, hover traffic. Built with Three.js + Vite and deployed to GitHub Pages.

Movement physics, camera and input are ported from earthtojake/swing (MIT, (c) 2026
Thompson Labs LLC). The city, renderer, character, glide/boost mechanics, audio and
game modes are new.

The aesthetic is an homage only: no DC names, logos or characters.

## Reference analysis (swing)
- Fixed 60 Hz step. The `motor` (motor.js) is a state machine (ground/land/jump/air/swing/
  wall/vault/swim) with moves (zip/point/launch/corner/skid/roll).
- World collision is a list of yawed boxes and cylinders (`ctx.shapes`) on a 12 m grid
  (geometry.js). Tags drive behaviour: building, parapet, prop, ground, and so on.
- Swing: hooks.js scores grip points on exposed faces of `grip` shapes and forecasts
  1.3 s of travel. strand.js is the rope: pendulum, release timing builds `flow`.
- Camera: a physical boom with collision, look-ahead and FOV that widens with speed.
- Render: a custom material (brush/halftone/rooms) plus a finish pass that does depth-based
  ink, colour-plate misregistration, bloom, grain and flourishes (burst, speed lines,
  impact).

## Plan
- [x] Clone and analyse the reference; port the motion, camera and input code
- [ ] Scaffold Vite + three@0.180 with `base: './'`
- [ ] City generator: districts, setback towers, spires, skybridges, parapets,
      rooftop props, streets. Emits collision shapes plus merged meshes
- [ ] World shader: procedural windows and rooms, neon trims, toon bands, halftone,
      red height fog, player drop shadow
- [ ] Sky: crimson gradient, moon, clouds, distant skyline, searchlights
- [ ] Post: HDR target, depth ink, plates, bloom, grain, vignette, flourishes
- [ ] Player: procedural suited figure (black suit, red emblem, glowing eyes,
      deployable wings), procedural animation per motor mode
- [ ] Grapple cable rendering
- [ ] Glide (Shift in air) and dive-swoop, jet boost (F) with charges
- [ ] Hover traffic (instanced light streams), blimps, holo billboards, rain
- [ ] Input: keyboard/mouse (pointer lock) and gamepad
- [ ] HUD: speed, flow/style combo, boost charges, prompts; pause/controls panel
- [ ] Audio: WebAudio synth (wind, grapple, boost, landing, ambience, darksynth loop)
- [ ] Night Run race (holo gates, timer, best splits) and data shards
- [ ] Quality tiers and dynamic resolution
- [ ] Browser testing: load, play, mechanics, perf, screenshots
- [ ] Deploy: GitHub repo and Pages

## Review
(to fill in)
