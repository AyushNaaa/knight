# VANTA: Neo City

**[Play it in your browser](https://ayushnaaa.github.io/vanta/)**

A neo-noir web-swinging game under a blood-red sky. Swing between towers, spread your wings and glide down the avenues, fire your boot jets, and race the clock through a painted future city full of sky-lane traffic, police drones, searchlights, ad airships and mech dragons circling the skyline.

[![A black-suited hero on the summit above the neon city](docs/neo-city.jpg)](https://ayushnaaa.github.io/vanta/)

VANTA is a fork of [swing](https://github.com/earthtojake/swing) by [@earthtojake](https://x.com/earthtojake) (MIT). The city, movement, camera, renderer and race are swing's, kept as they are. VANTA re-lights it as a night city and adds a new hero, glide wings and jets, and new life in the sky. It is an unofficial fan homage to the look of *Batman Beyond* and its pitched animated film. It is not affiliated with or endorsed by DC or Warner Bros.

## Controls

swing's controls are unchanged. The suit's gear uses keys swing leaves free.

| Action | Keyboard and mouse | Touch | Standard gamepad |
| --- | --- | --- | --- |
| Move (camera-relative) | WASD | Drag from lower left | Left stick |
| Slow walk / sprint | Hold C / Shift | Push farther to run | Tilt gently / hold LT |
| Look | Click to capture the mouse, right drag or arrow keys | Drag on the right | Right stick |
| Zoom | Wheel | Pinch above the sticks | LB / RB |
| Jump | Space | Jump | A |
| Swing | Hold E | Hold Swing and drag to aim | Hold RT |
| Dive | Hold Q or Ctrl | Hold Dive | Hold B |
| Line zip | Space in mid-air | Jump in mid-air | A in mid-air |
| Corner swing | Hold E and steer hard with A or D | Hold Swing and flick it sideways | Hold RT and push the stick sideways |
| **Glide (wings)** | **Hold X**, or hold the right mouse button once captured | **Hold Glide** | **Hold X** |
| **Jets** | **Z**, or click the left mouse button once captured | **Jet** | **Y** |
| Face the next sphere in a race | F (T works too) | Tap the arrow | Click the right stick |
| Restart on the summit | R | Flag button | View |
| Pause and controls | Esc, P or / | Pause | Menu |

**Swinging:**
- Hold **E** to catch a line and let go on the upswing to launch.
- Releases timed early throw you forward; later ones throw you up.
- Speed builds over a chain of well-timed releases.

**Gliding:**
- Spread the wings with **X** off any edge.
- The glide follows your view: look down to dive and build speed, then level out.
- A dive pulled into a glide comes out fast.

**Jets:**
- There are two charges, refilled on any landing or wall, plus one for each new swing.
- On a roof they make a rocket jump; in the air they push you along your view, and while gliding along your flight path.

## What VANTA adds to swing

- **The hero.** A Blender-built suit ([`scripts/hero.py`](scripts/hero.py)):
  - a sculpted signed-distance body, polygonized and auto-weighted in Blender (`bpy`)
  - a full cowl with long ears, forearm fins, an integrated belt and thruster soles
  - rigged to swing's skeleton, so every animation in swing's player plays on it
  - a suit shader ([`src/player/suit.js`](src/player/suit.js)) for the gloss-black suit, painted magenta and cyan rims, the red chest emblem and the white lenses, drawn crisply in bind space
- **Wings and jets** ([`src/player/gear.js`](src/player/gear.js)):
  - red membrane wings that unfold from wrist to hip, with a prone glide pose added to swing's acrobat
  - flames from the boots
  - live-synthesized jet, wing and wind sounds ([`src/sound/gear.js`](src/sound/gear.js))
- **The night city.** swing's dusk becomes a red smog sky with a big moon:
  - magenta haze between the towers and neon-coloured windows
  - red reflections in glass and wet roofs, and a crimson grade in the final pass
- **Life in the sky** ([`src/world/neo.js`](src/world/neo.js)), with models built in Blender by [`scripts/props.py`](scripts/props.py):
  - aerocars in sky lanes checked against every tower, with light trails
  - two mech dragons whose bodies undulate and whose wings beat in the vertex shader
  - ad airships with animated screens
  - police drones with scan beams
  - rooftop searchlights and rain

## Build it yourself

You need Node 24 and a browser with hardware-accelerated WebGL 2.

```sh
npm ci
npm run pack    # out/pack.bin and out/props.glb: paintings, hero and props
npm run sound   # out/sound/*.mp3, synthesized in JavaScript (about a minute)
npm run dev     # builds out/build and serves it at http://127.0.0.1:4173/
```

The hero and props are committed as `art/hero.glb` and `art/props.glb`. To rebuild them you need Python 3.11 with `bpy==4.2.0` (Blender as a module) and `scikit-image`:

```sh
python scripts/hero.py art/hero.glb
python scripts/props.py art/props.glb
```

Every push to `main` builds and deploys to GitHub Pages ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)).

## Credits

- [swing](https://github.com/earthtojake/swing) by @earthtojake (Thompson Labs LLC), MIT. See [THIRD_PARTY_LICENSE.swing.txt](THIRD_PARTY_LICENSE.swing.txt).
- Art direction after the *Batman Beyond* animated series and the 2024 film pitch art by Yuhki Demers and Patrick Harpin.
