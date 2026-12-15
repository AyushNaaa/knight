# Knight flight and city design

The [original procedural city](https://github.com/earthtojake/swing) assembles districts in layers, records collision bodies alongside the mesh batches, and streams street detail near the camera. The same construction system feeds the new industrial port. A shared atlas supplies its coast, roads and bridge positions to the player map and vehicle spawn search.

## Traversal

The [movement manual](https://dlassets-ssl.xboxlive.com/public/content/ead35963-8c3c-4728-bc52-143f7ca5cff1/GameManual/8bb21ea8-5f71-4d30-ad26-5a8962be2d90/en-US/index.html) and [movement guide](https://primagames.com/eguides/batman-arkham-knight-eguide/waynetech-arsenal/standard-movement) describe how a dive and recovery extend a glide. Knight couples the pilot's pitch to the camera. Descent produces airspeed and climbing spends it. The flight model adds drag when banking and noses down near stall speed. A new grapple cast checks for visible, standable high edges. A held glide on approach triggers a launch.

[Rocksteady's vehicle design notes](https://blog.playstation.com/2014/03/27/arkham-knight-building-the-ultimate-batmobile-on-ps4/) emphasize street clearance and carrying velocity between different traversal modes. The Sable takes its bearings from actual road segments. The driver can eject while the car coasts along the street.

[Blizzard's mobility redesign](https://overwatch.blizzard.com/en-us/news/24064844/rise-as-a-champion-in-overwatch-2-season-9/) describes using limited thrust to encourage downtime. Knight permits recovery in the air as requested. Each tap spends a quarter tank. Refill begins after 1.2 seconds of inactivity and takes about 7.4 seconds from empty.

## Art

[James Tucker's design interview](https://collectible506.com/2020/01/05/james-tucker-interview-redefining-batman-for-batman-beyond/) and the [Harpin and Demers pitch art](https://www.gamesradar.com/batman-beyond-unmade-movie-concept-art/) informed the compact silhouette and high-contrast skyline. The pilot wears modular shells and a folding flight surface. The original red noctule projection is drawn in the sky shader. Its beam scatters in drifting clouds. The HUD uses the same red with white lettering for legibility over dark rooftops.

The city uses the existing Three.js WebGL 2 renderer, its fixed-step collision system and meshopt compression. Custom shaders, streamed facade detail and instanced models reuse the renderer's existing performance controls.
