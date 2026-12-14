# VANTA v2: swing fork, Beyond look

The user's feedback on v1 (procedural city and hero): the player model and city realism weren't good
enough, the atmosphere and feel were flat, and the controls differed from swing. v2 forks swing
wholesale (MIT) for the exact city, movement, controls and effects, then re-lights it as a
neo-noir future city and swaps in a Beyond-style hero built in Blender.

## Reference (researched)
- Pitched Beyond film art (Yuhki Demers / Patrick Harpin, 2024):
  - **Palette:** hot magenta and red neon, violet-indigo shadows, black silhouettes, rain, wet
    reflective streets, blue car lights.
- Suit (DCAU wiki and others):
  - **Body:** all black and form-fitting, with no cape and an integrated belt. A tapered
    bright-red chest emblem.
  - **Head:** a full-face mask with long ears and white angular eyes.
  - **Gear:** red wings between the inner arms and the sides, thruster boots, forearm grapples
    and forearm fins.
  - We keep an original name and emblem (no DC names or logos in the repo).

## Plan
- [x] Fork swing's source into the repo; tag the old version `v1-procedural`.
- [x] Sound: lamejs instead of ffmpeg (`npm run sound`).
- [x] Vite: GitHub Pages origin, plain GET scene delivery (`__EDGE__` only in edge mode),
  `scripts/static.mjs` preview server.
- [x] Hero: `scripts/hero.py` (bpy 4.2):
  - signed-distance sculpt, marching cubes, Blender decimate and automatic weights on an
    RP-named skeleton
  - custom GLB writer; output in `art/hero.glb`
- [x] Player: suit mesh plus `player/suit.js` in place of the scan dressing; swing's animation
  solvers are kept.
- [x] Pack: hero GLB plus swing's paintings; props packed separately (`out/props.glb`).
- [x] Beyond grade:
  - red smog sky (procedural clouds), big moon, magenta haze, neon windows
  - red reflections and a crimson ramp in the finish pass; night by default
- [x] Mechanics:
  - glide on X, right mouse or pad X; jets on Z, left mouse or pad Y
  - wing membranes, prone glide pose, flames
  - sounds, plus bursts and rumble on gear moments
- [x] World life:
  - sky-lane aerocars with light trails, two mech dragons, three airships, eight drones,
    nine searchlights, rain
  - Blender-built aerocar, drone, dragon, airship, bush and tree
  - gardens, vines, three waterfalls, bat colonies
- [x] Deploy: GitHub Actions (Node 24, pack, sound, build) to Pages; verified live.

## Review
- The city, movement, camera, effects, race and controls are swing's, unchanged except that
  X and Z (and the captured mouse buttons) are added for the suit's gear.
- Performance on Iris Xe: swing's governor settles to about 60 fps median at about 1530x826
  (summit view). The new per-frame ticks cost under 2 ms in total.
- Verified in the browser:
  - load: local and live
  - glide off the summit (about 41 m/s), jets (43 to 64 m/s), dive to swing catch, wall climb
  - views: rooftop gardens, waterfalls, dragons and airships from the summit, street-level
    rooftop
  - touch layout, forced
- Not verified on real hardware: phones, gamepads.
- Known gaps:
  - The suit's mouth is a simple carved line.
  - Distant searchlight shafts are faint by design.
  - Gotchas found while building this (cast returns a distance; open cones get inked; nested
    shader loops hang on D3D) are recorded in `tasks/lessons.md`.
