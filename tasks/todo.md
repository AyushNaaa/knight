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
- [ ] Hero: `scripts/hero.py` (bpy 4.2):
  - metaball sculpt, voxel remesh, automatic weights on an RP-named skeleton
  - custom GLB writer; `npm run hero` -> `out/scans/hero.glb`
- [ ] Player: replace the scan-dressing pipeline (figure/tailor/hair/shoes/denim) with the suit
  mesh and a suit shader, keeping swing's animation (movement/acrobat/etc.).
- [ ] Pack: the hero GLB plus re-painted sky and murals.
- [ ] Beyond grade: sky painting, palette, night lighting, neon, rain, wet streets.
- [ ] Mechanics: glide wings (red membranes) and jet boots, on bindings that don't clash with
  swing's controls.
- [ ] World life:
  - hover traffic, searchlights, airships
  - Blender-built mech dragons, drones and robots
  - bats, vegetation, waterfalls
- [ ] Deploy: GitHub Actions (Node 24, pack, sound, build) to Pages; verify live.
