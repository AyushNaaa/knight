# Lessons

- For this revision, ship the pilot and car together before integrating the separate skyline and rain work. Test close views of both game models in the actual postprocessing pipeline.

- Review the full skyline from the summit in all directions. A distant rock cluster can read as a featureless building. Keep rendered scenery beyond the gameplay boundary. Use the supplied silhouette as the suit reference and check it in profile as well as from behind.

## Release verification
- On project Pages use relative paths for the icons and web app manifest. Test each response and validate the framed link against the project directory.
- Follow the active renderer through its feature flags. The archipelago uses river/channel.js, so changing only the fallback water mesh leaves the new channels empty.
- Verify acceleration before an encounter with traffic. Use controlled geometry for collision distances, then check the live streets separately.
- Check the full cape after deployment as well as the first activation frame.

## Clarified Vanta design
- Treat the named references as influences for original art, traversal feel and the three-island layout. Preserve the fork's detailed city assets and the player's general silhouette. Measure total area against the baseline, keep the car grounded and retract the cape when idle.

## When a reference is the quality bar, fork it (2026-12-14)
- **Correction:** v1 reimplemented swing's ideas in a simpler procedural city and hero. The
  user found the player model, city realism and feel not good enough, and asked for swing's
  exact city and controls.
- **Rule:** when the user names an open-source reference as the bar and its licence allows it
  (swing is MIT), start from a fork and change the look. Don't rebuild a lesser copy.
  Preserve the reference's controls exactly; add new actions only on unused inputs.
- **Rule:** keep attribution: the upstream copyright in LICENSE, the upstream licence file, and
  a credit in the README and the in-game credit line.

## swing-specific gotchas
- `motor.cast(a, b, r, false)` returns the distance to the first hit in metres, not a fraction.
  A clear segment returns its own length.
- Open-ended cylinder or cone meshes drawn as light (additive or `ctx.beam`) get dashed ink
  rims from the finish pass. Use camera-facing billboard shafts instead.
- Thin, far-away additive quads (light trails) can be inked as dark lines. Fade them out with
  distance.
- On Windows (ANGLE/D3D), a 27-iteration nested loop in a fragment shader (3D Voronoi) froze the
  tab while compiling. Use value noise.
- The finish pass treats alpha 0 as the player figure. Effects must preserve destination alpha
  (`ctx.beam` / `ctx.mark`, or `blendSrcAlpha=Zero`, `blendDstAlpha=One`).
- A synchronous answer where the original code awaited a fetch can run listeners before the
  caller has finished initialising (`let` TDZ: "Cannot access 'M' before initialization").
  Stubs for async APIs should stay async (`Promise.resolve().then(...)`). Reload and check
  the console after every change that touches startup, before pushing.

## December 14 continuation
- Swing's light-shaft blend (`ctx.beam`) marks alpha, and the ray pass then
  rules dashed lines along long thin beams (searchlights, rain streaks). Use
  plain additive blending that keeps destination alpha for those.
- A flat billboard turned toward the camera from its base still goes edge-on
  along a long beam; turn each vertex toward the eye (cylindrical billboard).
- When bisecting GPU cost, pin the quality level (`?quality=high`) and
  compare runs at the same width: the governor silently changes the MSAA
  level and resolution between runs, which faked a "10 ms shader".
- Frame times quantize to 16.7/33.3/50 ms under vsync; measure GPU time with
  `EXT_disjoint_timer_query_webgl2` and CPU with `performance.now()` around
  `game.render` to know which side to cut.
- After renaming module constants, grep every use: the summon search kept the
  old names and threw only at runtime, which the unit tests never reached.
- On a busy laptop GPU timings drift by 5 ms or more between runs. Compare
  two configurations frame by frame (toggle every other frame, median each
  side); a same-versus-same control should differ by under 0.1 ms.
- Hide a self-managing layer by its materials (material.visible=false), not
  object.visible: layers that trim themselves to the frustum set visible
  again every frame, so the test silently measures nothing.
- To tell fill from geometry cost, shrink the scene target's viewport while
  keeping everything else: if time falls with area, it is fill.
- Under vsync, a governor that judges each step by the frame rate sees no
  gain until the frame fits a refresh. Keep stepping while the rate is
  stuck on a lower stair.

## Continuation checks

- A reset removes a parked vehicle. Approach it with directional input and verify its location throughout boarding.
- Check the hull after every step, including transient penetrations that the solver corrects on a later frame. Apply ramp clearance only to driveable bridge surfaces.
- Compare water under the same camera and simulation time, isolating the surface from falling streaks. A small crop between ring crests gives a false negative.
- Report frame times while travelling separately from stationary samples. Record the drawing buffer resolution and startup phases.
- Check approaching traffic over the canopy opening and dismount interval. A clear exit at the start can be occupied by the time the pilot reaches the street.
- Inspect the skinned silhouette over multiple gait phases from behind and in profile. A neutral front render cannot reveal hip wobble or rigid hand poses.
- Find gait phase from ankle separation (feet passing is mid-stance). The lowest point of a swinging foot is not mid-swing, and using it inverted my first hip-bob retime.
- Near full extension a few millimetres of leg shortfall reads as 10-20 degrees of knee bend. Measure knee angles directly, not hip height alone, and raise hip targets with a soft limit rather than a hard clamp.
