# VANTA: Neo City

**[Play in your browser](https://ayushnaaa.github.io/vanta/)**

An open-world grapple, swing and glide game in a neo-noir future city: black towers
under a red sky, neon signs, interior-lit windows, hover traffic and searchlights.
Everything is generated in code and drawn by custom shaders in Three.js.

[![Swinging down a neon canyon](docs/canyon.jpg)](https://ayushnaaa.github.io/vanta/)

## Controls

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move | W A S D | Left stick |
| Look | Mouse (click to capture) | Right stick |
| Swing line | Hold E or left mouse | Hold RT |
| Jump, or line zip in mid-air | Space | A |
| Sprint; glide in mid-air | Hold Shift | Hold LT |
| Dive | Hold Q or Ctrl | Hold B |
| Jet boost | F or right mouse | X |
| Night Run race | T | Y |
| Restart on the tower | R | View |
| Pause / mute / hide HUD | Esc / M / H | Menu |

On a phone: drag on the left to move, drag on the right to look, and hold the on-screen
buttons to swing, glide, dive, jump and boost.

Let go of the line on the upswing to be thrown forward. When the line flares white-hot
you are in the perfect release window: let go then and you keep your height, gain speed
and build your chain. Hold Shift after a release to open the wings, dive with Q to build speed, and let
go of Q to swoop out of it. Jets refill when you land, touch a wall or catch a line.

## Build

```sh
npm ci
npm run dev      # http://127.0.0.1:5317/
npm run build    # static site in dist/
```

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Credits

The movement physics, rope, parkour and camera are adapted from
[swing](https://github.com/earthtojake/swing) by Thompson Labs LLC (MIT). The city, the
renderer, the character, the glide and jet mechanics, audio and game modes are new.

The look is an homage to neo-noir animation. It is an original work and is not affiliated
with any studio or franchise.
