# Skyline and silhouette revision

Reference images supplied in Pictures/Screenshots on December 14, 2026 at 11:58:17 and 11:45:34. Keep the ground car, retractable cape, city limits and three islands.

First release

- [x] Sculpt a seamless tapered black suit, angular cowl, slanted luminous eyes, single red chest mark and glove fins using the supplied artwork. Verify rig and cape.
- [x] Rebuild Sable bodywork in Blender with a low, sharp silhouette and verify wheels, canopy, lighting and handling.
- [x] Verify both new models in the production renderer, push the model changes and check them live.

Second release

- [x] Compare the original Swing distance pipeline, audit island facades, remove grey flattening, replace the rocky void with modelled lit city in every direction.
- [x] Add a persistent rain toggle with world-space drops, surface impacts and water response. Check wet and dry from flight, driving and water level.
- [x] Review the combined art in Chrome, refine after viewing, compare frame cost, rerun regression suites, publish and verify on Pages.

### Review (December 14)
- Pilot and Sable: the reference renders and the game match (front and back
  views at the summit, the car parked and driving). The summon search still
  read the old chassis constants and threw; fixed.
- Outer city: swing's outskirts, far skyline and mainland are back around the
  three islands with a water moat, extended east of Kiln, north of the river
  and across the northern bay. The basalt blobs are gone. An aerial scan of
  every island found no blob buildings. Distance flats are off and the haze is
  thinner, so far blocks keep their windows.
- Rain: world-space drops on the real roofs, wet ground with a sky sheen,
  lamp streaks and rings, rings and dimples on the water, and a pause-menu
  switch that persists (verified live: on, off, off after reload).
- Performance (Iris Xe): summit, glide and street driving 16.7 ms median.
  The street scene pass is fill-bound (a quarter of the pixels halves it),
  but under vsync each small step showed no gain, so the governor gave up at
  30 fps. It now walks down the stair a level at a time and a laptop window
  may fall to 66% scale. Whole-block culling saved about 3 ms of main-thread
  time. No single layer dominates (interleaved A/B: traffic 2-5 ms, uptown,
  islands and the outer city 2-3 ms each, rain 0.5 ms).

### Review, second round (December 14)
- [x] Reference check: contact sheets in out/shots/compare put the Blender
  renders next to the in-game pilot (front, profile, back, face, street) and
  Sable (prow, stern, side, canopy). Same silhouettes, emblem, forearm
  spikes, fins, slit headlights, underglow, rear ring and canopy.
- [x] Realism: no dot screens, hatching, doubled plates, comic bursts, speed
  slashes or printed afterimage of the pilot; lamp halos are smooth.
- [x] Race removal: nothing of the race, board or signup reaches the build
  (signup is off at build time); the modules remain only for swing's unused
  worker and its tests.
- [x] Devices on the live site: touch, rotation, menu and a simulated
  standard controller pass.
- [x] Memory: seven laps of the islands plus summon and drive; heap stays
  369-400 MB, geometries, textures and programs flat, no page errors.
- Startup is about 49 s locally (52 s live), up from 40 s, mostly from
  building the restored outer city.
- Verified: 184 unit tests; the full Chrome suite locally and against the live
  site (14/16 street grapple anchors, all five bridges, summon, drive, exit,
  eject, map, pause, mobile layout), with no console or HTTP errors.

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

## Resume from 05a014f

- [x] Review reference pilot and Sable in production lighting. Improve black material readability, retain silhouette and rig. Check close-ups, deployment, driving and publish model checkpoint.
- [x] Cover outer channel rain and verify toggle and surface response. Remove remaining distance wash and inspect island and horizon views.
- [x] Repair frontier coverage for parked arrivals, hull contacts and clearance. Verify coast, bridges and movement.
- [x] Review Blender props, measure moving street frame times and startup, optimize without losing visible detail.
- [x] Run unit, production, device and live checks and record remaining limitations.

### Review of the continuation

- Model checkpoint a0fcf3b deployed after the 68-bone rig, close-up and canopy checks. The pilot uses reflected sky fill. Sable picks up nearby city lights.
- The structural review covered 835 district lots, 224 Uptown entries, 99 core parcels and the outer skyline. The five large blank masses identified have bespoke theatre or church facades. Reviewed N/E/S/W views from the summit, High Gardens, Kiln and Vesper in out/shots/wetview. The outermost backdrop still uses simplified geometry and horizon profiles.
- Dry/wet/dry comparisons of the water mesh at fixed time produced 4,867 brighter pixels in the river, 3,885 in the channel and 2,292 in the harbor. The repeated dry frames matched in all three. The old duplicate camera rain is gone.
- The frontier test exposed a penetration on the Vesper threshold at x=1184, z=-831. An allowance for bridge slopes had also applied to the entrance steps. A frame-by-frame regression failed before the fix and passed afterward. The full frontier run passed 31 road summons including both walking approaches, six collisions, low and open ejection, and 20 coastline spans. One road under a deck was excluded from the street sample and a dedicated clearance fixture tested High Gardens.
- Regenerated props and fauna with continuous drone ducts and moving rotor blades, articulated dragon details, vents, lit airships, vegetation, bats and sweepers. Both files together are about 11.5% smaller. Standalone preview in out/prop-qa.png.

## Knight rename while overhaul is paused

- [x] Isolate from unreleased gameplay work and preserve remote README changes.
- [x] Remove the loader title. Keep skyline, bar, progress text and error handling.
- [x] Update the public name, menu, airship, package, sharing and installed app.
- [x] Rename GitHub repository and verify Pages, tab, manifest and loading screen.

### Knight release review

- Isolated d6de3c4 on the published branch, preserving the newer README and keeping the ongoing gameplay work separate. The subsequent README change b57f54f deployed successfully.
- Verified https://ayushnaaa.github.io/knight/ in Chrome. The tab, installed app names and share title read Knight. The loading screen showed the skyline, bar and live progress without a title. Desktop and mobile layout checks passed. The in-game pause and map menus use Knight. 187 release tests passed. Browser errors were empty.

## Knight combined release

- [x] Check the merged models, scene and night lighting in the production build. All 191 unit tests passed. Chrome completed the model, bridge, skyline, water, driving and reboarding checks. Startup took 68.8 s, with a 33.3 ms median and 34.5 ms p95 for the moving drive sample at 843 px wide.
- [x] Repeat frontier checks after the traffic fix, verify Pages and run the production Chrome and device suites.

### Production review for 29779af

- Pages run 49460282161 succeeded. Verified the deployed shader and Knight title. Chrome review, device simulation and tour each exited cleanly on https://ayushnaaa.github.io/knight/. See out/knight-live-review.log, out/knight-devices.log, out/knight-tour.log and out/final-frontier.log locally.
- Local frontier rerun passed 31/31 eligible summons, two approaches on foot, six crash cases, refusal at 2.59 m overhead, open glide launch and 20 coastal limits. All five bridge routes passed in both directions against live geometry. The street trial connected in 14 of 16 directions.
- Reviewed 16 live views, the deployed pilot, retracted and extended cape, Sable, wildlife and wet streets against the supplied references. Local sheets are out/knight-horizons.png, out/knight-models.png and out/knight-weather.png. The three-island plan is 44.18% larger by boundary area including water. The last skyline uses simplified geometry with a fade from 6200 to 7800 m. The playable city keeps its facade contrast.
- The live river, channel and harbor tests measured 8950, 6738 and 3950 brighter pixels with rain. Repeated dry frames were identical. Touch, rotation, the simulated controller, braking, reversing, swimming and 12 reset/glide cycles passed. Geometry and texture counts held at 500 and 125 across the reset samples. No physical phone or controller was tested.
- Live Chrome on Iris Xe started in 26.6 s (review) and 25.4 s (tour). Median glide was 16.7 ms. Moving drive median was 16.9 ms, p95 33.6 ms at 1105 px internal width. The separate tour measured 16.7 ms median in each district at widths of 974 to 1280 px. Meridian p95 reached 33.4 ms. These are short samples with adaptive graphics. Local results above show the variance.

## Knight movement overhaul

- [x] Compare the latest available pilot reference, current standing hands, hip silhouette, running stride and wall contacts. Research first-person traversal.
- [x] Relax idle arms, hands and fingers. Slim the rear silhouette and stabilize running and climbing. Preserve the suit, emblem and cape.
- [x] Refine steering, pace changes, wall transitions and follow-through without losing traversal reach or changing controls.
- [x] Check fixed-step sequences and compare animated poses from several angles. Test release and verify live.

### Movement review

- Standing: the bind arms are straight, so the old 25 degree forearm offset pushed the hands back. Elbows now rest at about 13 degrees. Fingers cascade from index to pinky (about 30 to 55 degrees through the three joints) with a relaxed thumb. The hip stands 6.5 cm higher than release, so the knees go from 43-47 to 13-17 degrees.
- Rear silhouette: the back of the pelvis rides the hip bone instead of the femurs (hero.py weights) and is tapered and flattened. Hip roll, yaw and sway are halved in the run.
- Run: vertical hip travel fell from 87 to 48 mm and lateral from 34 to 18 mm. On the backswing the hands stayed 17 cm outside the shoulder; they now stay within 6-8 cm (abduction and backswing yaw reduced). The forearm crosses towards the sternum on the forward swing.
- Walk: the hip now stands 3 cm taller through the stride. Mean stance knee is 31 degrees (49 at release, 42 in the first pass) with no added jerk (peak second difference 1.8 mm per frame). Full extension uses an exponential approach, not a hard clip.
- Climb: lateral hip travel fell from 131 to 47 mm. Hands and feet plant, hold still while loaded, then lift. A stationary climber holds every pad still.
- Mechanics, after Mirror's Edge Catalyst and Dying Light 2: a bend carries its speed around the arc at walk, run and sprint, and a reversal still brakes through zero. A sprint starts at running pace and builds to full speed over about 0.6 s, so the stride lengthens with speed. Walk, run and stopping distances are unchanged. Physics version 3.1.
- Checks: 195 unit tests. Locomotion sheets (`node test/locomotion.mjs <label> [rev] [--gait=walk|jog|sprint]`) compare rear, profile and front views of the release and the new build. In-game chase-camera shots on Meridian. Chrome gameplay suite (startup 22.8 s, glide and drive medians 16.7 ms, five bridges both ways) and frontier checks pass locally.
- Live (fd77300 on https://ayushnaaa.github.io/knight/): the deployed bundle carries the new pose constants. The Chrome gameplay suite passed (startup 23.9 s, glide median 16.7 ms, drive median 16.7 ms, p95 33.3 ms, five bridges with no gaps). Chase-camera idle, jog and sprint shots on Meridian showed no browser errors. No physical phone or controller was tested.
