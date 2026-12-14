# Skyline and silhouette revision

Reference images supplied in Pictures/Screenshots on December 14, 2026 at 11:58:17 and 11:45:34. Keep the ground car, retractable cape, city limits and three islands.

First release

- [ ] Sculpt a seamless tapered black suit, angular cowl, slanted luminous eyes, single red chest mark and glove fins using the supplied artwork. Verify rig and cape.
- [ ] Rebuild Sable bodywork in Blender with a low, sharp silhouette and verify wheels, canopy, lighting and handling.
- [ ] Verify both new models in the production renderer, push the model changes and check them live.

Second release

- [ ] Compare the original Swing distance pipeline, audit island facades, remove grey flattening, replace the rocky void with modelled lit city in every direction.
- [ ] Add a persistent rain toggle with world-space drops, surface impacts and water response. Check wet and dry from flight, driving and water level.
- [ ] Review the combined art in Chrome, refine after viewing, compare frame cost, rerun regression suites, publish and verify on Pages.

# VANTA • Nightfall

## Plan for the playable revision

The approved brief retains the Vanta pilot's overall silhouette with original detailing and a cape that retracts fully when inactive. Keep the pursuit vehicle ground-only. Build three connected islands totaling about 144% of the current map's area using this city's models and preserving performance. Keep permanent black and crimson neon with white highlights. Include an original bat-shaped red signal in the clouds and review every existing Blender asset. This is a free-roam sandbox.

- [x] Inspect the active objective, prior lessons, local fork, deployment source and current rig.
- [x] Study movement, silhouettes and district design. Record references and independent design choices.
- [x] Build a new masked pilot, a folding cape, a mechanical hook and a cable that visibly casts. Preserve the rig and test the poses.
- [x] Connect grapple ascent, launch, dive, pitch-controlled glide and recovery. Replace jet charges with a fuel reserve that refills at rest.
- [x] Build a Blender pursuit car, summon and exit controls, road collision, steering, braking and follow camera.
- [x] Rework the playable city with original island districts, driveable crossings, landmarks, street activity and a matching map.
- [x] Improve dragons, wildlife, ground robots, canopy, waterfalls, lighting, red sky signal and speed effects.
- [x] Remove the race, marker and leaderboard flow. Redesign launch, HUD, pause, options and Tab around navigation and vehicle controls.
- [x] Verify model rebuilds, pack, sound, production build, tests and interactive browser runs. Check startup, frame timing, controls, map, movement, driving and visual quality.
- [x] Record review findings, update player documentation and check the release against the requested scope.

## Acceptance checks

The simulation runs at 60 Hz. Test release and reattachment, climb to glide, dive and pull-up, fuel exhaustion and recovery, car entry, collisions, exit, pause and reset. Check the city map against actual walkable and driveable surfaces. Check shaders, skeletal deformation, screen sizes and rendering cost in a real browser. Preserve the original upstream licence and attribution. Use original Vanta designs throughout.

## Release review

The production Chrome run completed with zero detected script or console errors. Of sixteen street-level camera headings, fourteen acquired a grapple target. There were zero gaps in 505 bridge surface samples. A separate chassis replay using static geometry extracted from the browser crossed all five new spans in both directions. The end-to-end run also covered a real keyboard summon, driving, exit, ejection into glide, fuel recovery, pause, map and waypoint clearing.

- The playable boundary increased from 5,304,228 to 7,634,308 square metres (43.93%). The original city kit remains the source of most facades, road furniture and street crowds. Five new connections supplement the heritage crossing.
- The new meshes include the pilot, hook, Sable, detailed and distant flying traffic, mechanical dragons, drones, airships, trees, shrubs, bats, autonomous sweepers, observatories and basalt formations.
- The 182 Node tests cover fixed-step grapple ascents through 112 metres, launch, glide, dive recovery, jet exhaustion and recharge, chassis contacts, braking, reverse, handbraking, controller inputs and map behavior. The race controller, start cue and race UI were removed. The separate upstream Worker retains compatibility with its own leaderboard data and tests.
- Chrome tested all nine waterfalls, the three island streets, airborne and street summons, braking, reverse, exits, the two channels and outer basin, audio switches and all three graphics modes. After twelve resets the final tour recorded 483 geometries and 122 textures, unchanged from the third reset.
- On Intel Iris Xe the original summit took 18.5 ms per frame at the median. The revised summit and glide typically take 16.7 ms. Driving samples range from 16.7 ms on Vesper and Kiln to 33.2 ms in dense Meridian traffic. Automatic graphics adjusts the internal resolution. The game does not guarantee 60 fps at every location.
- Browser automation uses installed Chrome with the default GPU. Touch and controller emulation do not cover physical devices. See the README for repeatable checks and the design notes for references.

### Release checks
- [x] Rerun the unit suite and the extended Chrome island tour.
- [x] Check touch rotation and controller emulation in Chrome.
- [x] Repeat the final gameplay suite and verify all five new spans in both directions.
- [x] Deploy the verified revision and check the live game. The first live run finished the gameplay checks but caught HTTP 404 errors for domain-root metadata. Use project-relative links for the manifest, touch icon and favicon, and keep the project directory on the framed link.

## Previous release

### VANTA v2 – swing fork, Beyond look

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
