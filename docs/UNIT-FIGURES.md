# Unit figures

The figures are original procedural models, constructed in `src/render/unitFigures.ts`. Continuous lofted anatomy,
tapered limbs, natural head proportions, fitted armor, draped cloth, shaped boots, bevelled equipment, smooth surface normals and restrained metal
highlights are available alongside the original block-shaped bodies. Sculpted facial planes, fabric folds and
material-specific surfaces use directional lighting and cool fill. Mail links, cloth weave and wood grain are
procedural. Baked DOM portraits also receive self-shadowing. No external models or textures are used.

`unitFigureStyle.ts` defines a visual direction for all 18 civilizations. Clothing, headgear, shield construction,
woven edges and equipment vary independently of the player's chosen color. Broad shoulder cloth, front/back
chest panels, waist sashes, shield cloth and selected vehicle/sail panels receive that color through the live
shader's `uTeam` uniform. Colored cloth gets a stronger light fill to stay recognizable in shadow and at map scale;
portraits use the same accents and fill.
Skin, wood, leather and metal keep their original materials. Unique units retain their defining equipment.

## Equipment and eras

The actual unit's technology determines its equipment period. A spearman does not acquire a modern helmet
just because its owner discovers computers. Civilians and reconnaissance figures evolve with their owner's
era; infantry gains field equipment and later ballistic helmets and modern rifles. Vehicle equipment also
develops. Ancient civilizations' later-era appearances are imagined continuations, rather than claims about
modern historical uniforms. Broad civilization labels cover many periods and communities; these small
figures deliberately suggest material and dress traditions rather than reproduce a particular regiment.

Appearance uses only the viewer's existing snapshot: own research, met civilizations and explored city eras.
It does not request hidden foreign technologies. Raiders and unknown or legacy factions have a generic fallback.
The unit dock, stack portraits, handbook, setup profiles and tooltips respect the selected appearance. In-game
portraits use the unit owner's visible faction and period, and update immediately when the setting changes.

Historical construction references (descriptive research only; no images or meshes copied):

- [The Met: Corinthian helmet and greaves](https://www.metmuseum.org/art/collection/search/703054):
  the Greek armor ensemble and its spear, shield and sword.
- [V&A: Japanese arms and armor](https://www.vam.ac.uk/articles/samurai-japanese-arms-armour):
  linked lamellar plates, shoulder pieces, skirt protection and helmet neck guards.
- [The Met: Inca tunic](https://www.metmuseum.org/art/collection/search/751901):
  rectangular garments, woven edges and checkerboard military textiles.
- [National Army Museum: uniform and equipment of 1914](https://ww1.nam.ac.uk/937/news/uniform-equipment-1914/):
  khaki service dress and carrying equipment, distinct from earlier colored uniforms.

## Movement and rendering budget

Settings offers **Classic figures**, **Detailed figures**, and **Symbol badges**. The stored `lowpoly` preference
continues to mean Classic, which remains the default. `blockyUnitFigures.ts` and `blockyFigures3d.ts` preserve
the original models, palette, faceted lighting and outlines. They use the lightweight six-facing sprite atlas;
close-up sheets are prepared during browser idle time. Badges keep the original symbols.

Detailed figures are live 3D meshes, rendered inside Pixi's existing WebGL2 context. `figureMotion.ts` authors
walk poses with a two-bone knee solve, planted stance feet and raised swing feet, plus quadruped gaits, wheel
and propeller rotation, ship roll, and aircraft banking. Idle poses add breathing and head motion; attack poses
add weapon swings and recoil when a surviving visible unit fights. `figureRig.ts` compiles these poses into
bone clips once per encountered model, sharing transforms between equipment on the same limb. Rotations
interpolate as quaternions, preserving rigid bone lengths between poses. The GPU skins the shared geometry;
only a small, preallocated bone palette changes each frame. Steps follow travelled distance, with heel strike,
flat stance, toe-off and smooth swing-foot clearance. Shoulders counter the legs and tool-bearing arms have a
restrained swing. Normal travel accelerates/decelerates at route ends and blends into/out of a standing pose;
turning also blends between path segments. Every arrival retires independently of longer/queued animations,
including wrapped map copies, so an arrived worker cannot keep walking while another unit finishes.

`liveUnitFigures.ts` shares static geometry between matching faction/period/unit models and wrap copies.
Each actor has its own pose and player color. Depth testing resolves the model's surfaces; 2D ground markers
and HUD indicators keep their usual drawing order. Conservative bounds cull offscreen units. Selected-unit
idle motion updates at most 30 times per second, stops while hidden/offscreen, and never blocks turn progression.
Detailed travel takes 1800 ms per hex at normal speed and 220 ms at fast speed. Classic/badges retain their
original 140/60 ms travel timing. Off disables every animation, including mid-move.
The clock starts at the first displayed tick so model preparation cannot consume the visible walking time.
The existing reduced-motion preference defaults animations to off.

No faction × era × unit cross product or sprite animation sheets are allocated for Detailed map figures.
Unused live models release their geometry after a rebuild; changing map/style or destroying the layer releases
its GPU resources. DOM portraits remain cached still images, rendered from the matching original model.
The atlas's baked action sequences remain available for offline art studies, rather than the Detailed map path.

## Review

Storybook → Map → 3D figures includes Live Animation, Gallery, Civilizations, Eras, Movement and facing/turntable studies.
Use the faction, era, facing, terrain, zoom and outline controls. Map → Units checks real terrain and HUD
indicators. Review normal map size as well as close zoom: small details must not obscure unit roles.

`unitFigureStyle.test.ts` checks faction coverage, stable equipment periods, materials, normals, player
markings and the sprite bounds of every faction/period variant. `figureMotion.test.ts` checks articulation,
looping, transformed pivots and movement bounds. `figureRig.test.ts` checks bone budgets, continuous sampling,
materials, rigid bone lengths during interpolation and the retained Classic models. `e2e/figures.spec.ts` checks
independent worker arrivals during simultaneous/sequential movement in all wrap copies, GPU-rendered foot movement, faction
accents with unchanged skin/equipment, the real game's painted walking frames, immediate portrait switching,
baked facings for art studies, attacks, and fast/off behavior.
