# Rescue Horizon

A 3D search-and-rescue helicopter simulator that runs in the browser, built with three.js and WebGL.
You fly orange-and-white rescue helicopters out of Horizon Station: you search the open ocean, storm-battered
islands and sinking ships, hoist survivors on the winch, and fly them home to the medics.

## Running

```bash
npm install
```

```bash
npm run dev
```

Open the printed local URL. For a production build:

```bash
npm run build
```

```bash
npm run preview
```

`dist/` is fully static (relative paths), so it can be hosted from any static web server.

## Controls

| Key | Action |
| --- | --- |
| `I` | Engine start / shutdown (on the ground) |
| `Space` / `Shift` (or `C`, `Ctrl`) | Collective up / down (climb, descend). Release to hold altitude |
| `W` / `S` | Nose down / nose up (fly forward / slow down, back) |
| `A` / `D` | Pedals: turn left / right |
| `Q` / `E` | Roll left / right (sideslip) |
| `L` | Searchlight: off, search (forward), hover (straight down) |
| `F` / `R` | Winch down / up (deploys the hoist arm) |
| `G` | Toggle the hoist arm |
| **`V`** | **Switch between first-person cockpit view and third-person chase view** |
| `B` | Hoist camera (looking down the cable) |
| Mouse drag / wheel | Look around (cockpit) or orbit and zoom (chase) |
| `Enter` | Finish the mission on the pad once the minimum number of people are rescued |
| `H` | Controls overlay |
| `Esc` / `P` | Pause menu |

Gamepads are supported: left stick for cyclic, right stick for collective and pedals, and the face buttons for winch, light and view.

## Game flow

* **First launch:** pressing Play starts the interactive **flight training** in the free LR-1 Petrel. It covers engine
  start, climb, descent, pedal turns, forward flight, the searchlight, locating a swimmer, lowering the winch, hoisting
  the survivor and landing back on the pad. Each step advances only when you actually perform it. Finishing it unlocks
  the rescue campaign.
* **Campaign:** 12 missions across five types: ocean, island, storm, tornado and emergency. They unlock in order and
  scale in difficulty: wind, sea state, visibility, darkness, survivor count, distance and time pressure. Payouts grow
  with difficulty, and stars reward speed, care and an undamaged airframe. **Quick Rescue** generates endless random
  missions matched to your rank.
* **Hangar:** a 3D hangar with a turntable (drag to rotate, scroll to zoom). It covers five aircraft classes (light,
  medium, long-range, heavy and storm) with stats, prices and rank locks. The **HR-60 Guardian** is the
  concept-sheet aircraft: orange livery, white tail band with RESCUE titles, searchlight turret, winch, wheeled gear,
  cockpit and cabin interiors.
* **Progress** (money, owned aircraft, rank, mission stars and settings) is saved in `localStorage`.

## Technical overview

```
src/
  core/      Engine (renderer, post-processing and grading), BloomPass, Input, Save, Audio (synthesised), Radio, Assets
  world/     Environment (time of day, weather blending, lighting, grading), Sky, Ocean, Terrain, Base, Weather, Vessels, Particles
  models/    Loft and PartBuilder geometry tools, procedural textures and liveries, HelicopterModel, Survivor
  game/      Helicopter (flight model, winch), MissionRunner, Missions, Survivors, Tutorial, CameraRig, HelicopterData
  scenes/    World (menu and flight), HangarScene
  ui/        UI (menus, hangar, briefing, HUD, results)
blender/     generate_assets.py: Blender asset generator (see below)
public/models/  GLB assets produced by the Blender script
```

* **Rendering:** HDR pipeline with PBR materials, filmic ACES tone mapping and a custom Kawase bloom. A grading pass
  applies lift/gamma/gain, saturation, contrast, vignette, grain, lightning flash and rain on the lens, with separate
  grades for day, sunset, night and storm blended by the environment. SMAA anti-aliasing, PCF shadows following the
  aircraft, and a sky-captured PMREM environment map for reflections.
* **Ocean:** 10-wave Gerstner surface on a camera-following radial grid out to 26 km. Its CPU height query matches the
  GPU surface, so buoyancy, collision and hoisting stay in sync. Detail normals, whitecaps and streak foam, subsurface
  scattering, shallow-water tint around islands, sun glint, rain ripples, downwash spray rings and searchlight lighting.
* **Atmosphere:** analytic sky with procedural cumulus and cirrus, sun and moon, stars, fog, rain, volumetric-looking
  lightning, a tornado (waterspout funnel, debris field and wind field), a day/night cycle and smooth weather transitions.
* **Flight model:** collective vertical-speed hold, attitude-driven cyclic with optional hover assist, drag, wind and
  gusts, ground effect, ceiling, fuel burn, engine spool and flameout with autorotation, sink-rate protection near the
  surface, hard-landing damage, rotor strikes and crashes.
* **Hoist:** a pendulum winch with an inextensible cable, wind drag, and water and ground contact. Swimmers and people
  ashore move to a hook set down next to them.
* **Audio:** fully synthesised with WebAudio: rotor thump, turbine whine, wind, rain, sea, winch motor, thunder, radio
  squelch and UI sounds, plus speech-synthesis radio calls with subtitles.

## Blender assets

`blender/generate_assets.py` authors assets in Blender and exports them as glTF binaries:

* `public/models/rocks.glb`: four vertex-coloured boulders used for all shoreline and cliff rocks.
* `public/models/props.glb`: life ring, barrel, buoy, crate and jerrycan, used as flotsam at wreck sites.
* `blender/out/guardian_base.glb` (with `--heli`): an HR-60 Guardian base mesh with the node layout the game uses
  (`MainRotor`, `TailRotor`, `Searchlight`, `Winch`, `Gear`, +Z forward). It is a starting point for hand-modelled
  aircraft. The in-game helicopters are built procedurally in `src/models/HelicopterModel.js`, which also paints
  their liveries.

Regenerate the assets with Blender:

```bash
blender -b -P blender/generate_assets.py -- --heli
```

Or use Blender as a Python module (`pip install bpy`, Python 3.13):

```bash
python blender/generate_assets.py --heli
```

The game loads these files at startup through `src/core/Assets.js`. If a file is missing it falls back to procedural
geometry, so the game always runs.

## Graphics settings

Settings → Graphics offers quality presets (Low, Medium, High, Ultra). They adjust resolution scale, shadow map size,
bloom, SMAA, ocean mesh density and rain particle count. An FPS counter can be enabled there too.
