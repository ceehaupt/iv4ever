# Unit figures

The figures are original procedural models, constructed in `src/render/unitFigures.ts`. Continuous lofted anatomy,
tapered limbs, natural head proportions, fitted armor, draped cloth, shaped boots, bevelled equipment, smooth surface normals and restrained metal
highlights are available alongside the original block-shaped bodies. Sculpted facial planes, fabric folds and
material-specific surfaces use directional lighting and cool fill. Mail links, cloth weave and wood grain are
procedural. Baked DOM portraits also receive self-shadowing. No external models or textures are used.

`figureAnatomy.ts` builds independently articulated upper arms, forearms, wrists, and palms with three-segment
fingers closing around carried equipment. Higher-resolution faces include a nose bridge, nostrils, eyelids,
ear cartilage and fitted hair/headgear. Garments have collars, cuffs and plackets; plate armor has overlapping
faulds, lamellar armor has individual laced plates, and spears have flattened leaf blades and socket bindings.
Cloth and skin blend between neighboring bones at elbows and knees; rigid armor, grips, fingers and tools
retain their shape. Rolled bedding, straps and buckles move together, while capes lag behind the body.

Rider hips, thighs and boots are fitted surfaces rather than seat blocks. Chariots have a floor, side/front
walls and an open rear/top; draft horses carry a harness rather than a riding saddle. The legionary's
segmented armor and janissary's belt follow the torso; the iklwa warrior carries an oval hide shield and
flat spear blade. The Almogàvar carries one javelin in hand and a separate strapped backup on his back.
`vehicleFigures.ts` supplies continuous track belts, individual track shoes/road wheels, sloped armor,
vents, hatches, sights and barrel fittings. Anti-air uses a tracked chassis, paired elevated autocannons,
ammunition housings and radar. `shipFigures.ts` supplies flared hulls, inset planked decks, railings,
billowing seamed sails, articulated oars, anchors, lifeboats, bridge fittings, cranes and deck guns.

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
only a small, preallocated bone palette changes each frame.

Aircraft propellers have separate rotor bones. Continuous rotation composes with the sampled fuselage pose,
so banking and the short attack clip cannot freeze or undersample their spin. Idle engines also rotate;
animation off freezes the complete pose. Offline pose sheets use a slower, resolvable turn per clip.

Steps follow travelled distance, with heel strike,
flat stance, toe-off and smooth swing-foot clearance. Shoulders counter the legs and tool-bearing arms have a
restrained swing. Normal travel accelerates/decelerates at route ends and blends into/out of a standing pose;
turning also blends between path segments. Every arrival retires independently of longer/queued animations,
including wrapped map copies, so an arrived worker cannot keep walking while another unit finishes.

`figureAttack.ts` defines preparation, strike/fire, recoil and recovery timing. Weapons specify slash,
thrust, throw, bow or firearm poses; two-handed grips share reach constraints so the supporting hand cannot
detach while aiming. Mounted weapons use the same attachments. Catapult/trebuchet arms swing around their
axles, barrels recoil, aircraft bank/fire/drop ordnance, and carriers launch a deck aircraft. Every unit has
a distinct attack pose and returns to its carried pose at the end of the clip.

Rifles and crossbows raise the stock to the shoulder before release. Bows and crossbows have separate loaded
ammunition and flying arrow/bolt overlays. Loaded ammunition (including its selection outline) hides at release
and reappears during recovery; the projectile uses a frozen release transform and leaves the weapon before
fading. Trajectories are cosmetic and never affect simulation combat. The Jaguar Warrior's pelt follows the
hips, and the Terrace Builder carries the hoe blade above the grip before swinging it toward the ground.

Guns author their own muzzle point/direction, transformed with the weapon bone. `figureGunfire.ts` renders
a short warm flash followed by a small, expanding smoke puff; autocannons fire a short burst. The live map
and animation studio use the same effects. Billboards share static model geometry and the existing bone
palette, allocate nothing per frame, do not write depth, and disappear outside attacks or when animation is
disabled. Low quality uses fewer smoke puffs. Still portraits retain the normal carried model.

`figureKinematics.ts` solves arms in 3D with an outward elbow pole and a shared rigid transform for two-handed
grips. Free arms swing independently, shield/rein arms brace, and heads counter shoulder movement. Horses use
four distinct leg phases and articulated knees/hooves. `animalFigures.ts` shapes the spine, neck, muzzle,
ears and feet with smooth cross sections; camels and elephants also have two-bone legs. Knees preserve
their authored bend direction. Fur, wrinkled hide and ivory have separate material responses, with restrained
ear, tail and trunk motion. Move/idle/attack clips have 24/12/16 authored poses;
workers also have a 24-pose preparation/impact/recovery cycle. A selected worker with an active job performs
tool strokes while its feet stay planted. Completing/cancelling the job, deselecting, hiding the scene, or
turning animation off stops the work loop. Cosmetic work never delays turns. Other models reuse their idle
clip instead of allocating unused work poses.

`figureMaterials.ts` shares material response between live meshes and DOM portraits. Skin, worn leather,
brushed steel, bronze, cloth and glass have distinct roughness. Surface-normal detail and patina are filtered by
screen derivatives and enabled at Medium/High quality. Quality changes update
existing actors without rebuilding their geometry, and fine detail fades before it aliases at map scale.

`liveUnitFigures.ts` shares static geometry between matching faction/period/unit models and wrap copies.
Each actor has its own pose and player color. Depth testing resolves the model's surfaces; 2D ground markers
and HUD indicators keep their usual drawing order. Conservative bounds cull offscreen units. Selected-unit
idle motion updates at most 30 times per second, stops while hidden/offscreen, and never blocks turn progression.
Detailed travel takes 2400 ms per hex at normal speed and 220 ms at fast speed. A shorter stride, lower swing-foot
clearance and higher pelvis remove the sustained crouch; the body rises over the supporting foot.
Classic/badges retain their
original 140/60 ms travel timing. Off disables every animation, including mid-move.
The clock starts at the first displayed tick so model preparation cannot consume the visible walking time.
The existing reduced-motion preference defaults animations to off.

`figureEquipment.ts` adds leather grip wraps, tapered sword blades/fullers, barrel fittings and trigger guards.
Bows have curved limbs, fine strings and a nocked arrow. Handheld weapons are enlarged by exactly 10% around
the grip; hands, skeletons and tools retain their authored dimensions. Selection uses a ground-plane ellipse
under the token, which follows its route and stays below the body. A thin cool-light silhouette uses an extra
shared-geometry hull for Detailed figures and cached alpha silhouettes for Classic/badges; it leaves clothing
colors intact. Ring and outline widths stay constant on screen when zooming. These resources exist only for
selected tokens, including wrapped copies, and retire with their tokens/models.

No faction × era × unit cross product or sprite animation sheets are allocated for Detailed map figures.
Unused live models release their geometry after a rebuild; changing map/style or destroying the layer releases
its GPU resources. DOM portraits remain cached still images, rendered from the matching original model.
The atlas's baked action sequences remain available for offline art studies, rather than the Detailed map path.

## Review

For a temporary development gallery, open `/unit-preview.html` on the Vite dev server. It lists all 52 models
with side-by-side idle, movement and attack loops, plus work for workers. Search and filter animations, switch
faction/period/accent, pause or scrub the cycle, slow playback, adjust size/facing, rotate, and toggle selection
markers. Only nearby rows own GPU actors, sharing one viewport-sized WebGL canvas. The page is intentionally
absent from production build inputs.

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
`figureKinematics.test.ts` checks arm lengths, paired grips, attachment transforms, four-beat horse phases and
the work cycle. Rig tests cover all factions' main archetypes, blend weights and the 40-bone WebGL2 budget;
browser checks also cover active-job tool animation, planted feet, stopping work, material quality changes,
and the rendered selection silhouette/ground ring in all appearances, including deselection during movement.
