# VANTA: Neo City

**[Play it in your browser](https://ayushnaaa.github.io/vanta/)**

Explore Meridian, Vesper and Kiln under a permanent crimson sky. Grapple to a rooftop, dive into the street canyons and call in the Sable to cross the harbour. Free roam starts at the summit.

[![The Vanta skyline](docs/neo-city.jpg)](https://ayushnaaa.github.io/vanta/)

## Controls

| Action | Keyboard and mouse | Touch | Standard gamepad |
| --- | --- | --- | --- |
| Move | WASD | Left stick | Left stick |
| Walk or sprint | C or Shift | Vary stick pressure | Tilt or LT |
| Look | Click to capture, drag or use arrows | Drag on the right | Right stick |
| Zoom | Wheel | Pinch | LB / RB |
| Jump or pull toward a ledge in midair | Space | Jump | A |
| Grapple | E | Grip and drag to aim | RT |
| Dive | Q or Ctrl | Dive | B |
| Glide | Hold X or captured right button | Glide | X |
| Jet pulse | Z or captured left button | Jet | Y |
| Summon, enter or exit Sable | B | Car | Right stick click |
| Drive and steer | WASD | Left stick | Left stick |
| Handbrake | Space | Jump | A |
| Eject into glide | Hold X and press B | Glide and car | X and right stick click |
| Map and waypoint | Tab then click | Tap the map | Pause menu |
| Restart | R | Pause menu | View |
| Pause and settings | Esc, P or / | Pause | Menu |
| Rain on or off | Pause menu | Pause menu | Pause menu |

On the map, use arrow keys or the D-pad to select a landmark. Delete or gamepad X clears the waypoint.

### Moving through the city

Aim slightly above a roof and tap E. Let the cable carry you onto the lip or hold X to launch past it. Where there is no reachable rooftop, hold E to keep tension on a higher attachment and release as you swing up. Steer hard to round a corner. Move into walls to climb.

Look down to trade altitude for speed. Pull up before the street to regain height. Each jet pulse costs 25% of the tank. Fuel starts returning after a 1.2 second rest, even in midair.

Call the Sable on an open street to board automatically. From a rooftop, call it to a nearby road, locate its white diamond and press B beside the car. Hold Shift to accelerate harder. Eject with adequate overhead clearance or press B to brake and step out. The car stays on the ground.

### The city and the weather

The city runs on past the islands in every direction, across the water, out to the horizon. Its blocks keep their windows and relief at any distance; you cannot fly out to them. Rain is on by default and can be switched off in the pause menu. It falls on the actual roofs and streets around you, wets the ground with a sheen of the red sky, and rings the river and channels.

The [design notes](docs/nightfall-design.md) describe the movement, city generation and art references. Vanta builds on the MIT-licensed [swing](https://github.com/earthtojake/swing) by @earthtojake.

## Build it yourself

You need Node 24 and a browser with hardware-accelerated WebGL 2.

```sh
npm ci
npm run pack    # out/pack.bin and out/props.glb: paintings, hero and props
npm run sound   # out/sound/*.mp3, synthesized in JavaScript (about a minute)
npm run dev     # builds out/build and serves it at http://127.0.0.1:4173/
```

The game-ready Blender models live in `art/`. To rebuild them you need Python 3.11 with `bpy==4.2.0` (Blender as a module) and `scikit-image`:

```sh
python scripts/hero.py art/hero.glb
python scripts/props.py art/props.glb
python scripts/car.py art/car.glb
python scripts/fauna.py art/fauna.glb
```

Run the unit suite with `npm run test:activity`. For the end-to-end checks, start `npm run preview -- --port 4277` after building and run `node test/nightfall.mjs` in another terminal. Set CHROME to the browser executable if needed. The test records screenshots under `out/shots/current/` and drives the car across the actual static geometry of every new bridge in both directions.

Run `npm run test:nightfall -- http://127.0.0.1:4277/ tour --tour` for the island, swimming, quality and repeated reset checks. Replace `tour --tour` with `devices --devices` for touch and standard gamepad emulation.

Every push to `main` builds and deploys to GitHub Pages ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)).

## Credits

- [swing](https://github.com/earthtojake/swing) by @earthtojake (Thompson Labs LLC), MIT. See [THIRD_PARTY_LICENSE.swing.txt](THIRD_PARTY_LICENSE.swing.txt).
- Art direction after the *Batman Beyond* animated series and the 2024 film pitch art by Yuhki Demers and Patrick Harpin.
