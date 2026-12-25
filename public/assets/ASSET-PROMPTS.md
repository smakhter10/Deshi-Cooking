# Deshi Cooking sprite art

Generated with the built-in image generator as two transparent PNG sheets. The game uses individual square crops from the sheets.

## Food sheet

Use case: stylized-concept. Asset type: a transparent PNG game sprite atlas for an original Bangladeshi roadside chai game. Exact equal four columns by three rows, twelve isolated illustrations with transparent gaps. Center each sprite with margins. No grid, text, background, or plates behind raw ingredients. Readable at 32 pixels. Clean clay-rendered low-poly hand-painted style with warm light and distinct silhouettes. Front three-quarter view and transparent exterior alpha.

- Row 1: aqua water jug, dark loose tea leaves with green leaves, frosted cream milk bottle, coral scoop of white sugar cubes.
- Row 2: golden bread bun, golden butter pat, pale uncooked triangular singara, golden oil in a square glass bottle.
- Row 3: dark amber tea in a terracotta cup, creamy milk tea in an ivory cup, open toasted butter bun on a turquoise saucer, fried triangular singara on an ivory plate.

## Character sheet

Use case: stylized-concept. Asset type: transparent PNG character portrait sprite sheet for an original Bangladeshi roadside chai game. Equal two columns by two rows. Four isolated chest-up characters, centered with transparent margins. Vintage hand-painted low-poly clay game art, forest teal, honey and terracotta, warm cream lighting, expressive faces readable at small sizes. No frames, text, props, or backgrounds. True alpha transparency.

- Top left: Bangladeshi cook with short black hair, ochre headband and apron over a teal kurta.
- Top right: Bangladeshi cook with curly black hair, blue headband and apron over a brick-red kurta.
- Bottom left: Bangladeshi woman customer with dark braid, indigo scarf and moss kurta.
- Bottom right: older Bangladeshi man customer with salt-and-pepper beard and ochre shirt.


## Roadside character and model pack

Built-in image generation produced full-body PNG atlases and painterly surface art. The game loads transparent frames from `actors/`, with portraits cropped from the same artwork. `models/tea-stall.glb` contains nine original furniture and appliance models. The GLB embeds textures sourced from `materials/`. Run `node scripts/export-stall-models.mjs` to rebuild the GLB after editing the model source or material maps.

- **Ratan atlas** — six transparent full-body poses of a Bangladeshi cook in a teal kurta, mustard apron, sandals and checked red gamcha headband. Three-quarter front and rear views each include idle, stride and empty-handed carry poses. Keep pose scale and foot height consistent for use on the isometric kitchen grid.
- **Mili atlas** — the same six-pose layout for a Bangladeshi cook with a braided hairstyle, plum kurti, sage apron, salwar and a blue-and-white gamcha headband. Original storybook miniature style, warm light, separate transparent cells.
- **Guest atlas** — front and rear standing and seated poses for two Bangladeshi tea-stall customers. The game mirrors each three-quarter seated pose for the two sides.
- **Rear seated guest prompts** — the existing seated and rear standing sprites were the pose and identity references for ImageGen. The prompts kept the woman’s moss salwar kameez and indigo orna and the man’s ochre panjabi and plum checked lungi. Each called for one full-body, rear three-quarter sprite facing right in the original painted style, with bent knees, palms on thighs, and a transparent background. The art leaves the existing 3D stool visible.
- **Seated drinking prompts** — each guest’s front or rear seated frame provided the character, outfit, camera angle, and pose registration for ImageGen. Each two-frame sheet shows the same seated guest reaching toward the table, then raising a cupped hand to the lips. The prompts specify a transparent background, fixed hips and feet, matching painted art, and an empty hand so the renderer can animate the actual served glass. The game mirrors the front and rear poses for both sides.
- **Cook walking atlases** — use the matching cook as reference. Draw separate transparent frames in four columns and two rows, three-quarter front above and three-quarter rear below. Each row shows a left-foot stride, passing pose, right-foot stride, and a step with both palms held in the original carry position. Keep the clothes, silhouette, scale, and foot baseline consistent with the idle pose.
- **Eight-direction cook views** — generated with the built-in image generator from each cook’s existing sprite. Three rows show a straight front view, a right-facing profile, and a straight rear view. The walking sheets have four columns for idle, left stride, passing step, and right stride, with relaxed arms swinging opposite the feet. The carrying sheets have two columns for idle and walking with empty cupped hands at the same height. Keep each cook’s clothing, gamcha, silhouette, scale, and foot baseline consistent, with a transparent background. The profile is mirrored for left-facing movement. Runtime frames are saved under `actors/` with `straight-front`, `profile`, and `straight-rear` in their names.
- **Guest walking atlases** — use each matching guest as reference in a three-column, two-row sheet. Preserve the panjabi and checked lungi or the moss salwar kameez and indigo orna. Separate the stride, passing and opposite stride poses for the front and rear views with transparent gutters.
- **Clothing palettes** — `actors/masks/` contains grayscale material masks for the older guest's panjabi and the cooks' aprons. Edit `--guest-shirt-1`, `--guest-shirt-2`, `--guest-shirt-3`, and `--staff-apron-indigo` in `src/style.css` to change the colors. After replacing a frame with art in the same base colors, run `pwsh -File scripts/make-clothing-masks.ps1` and check the seams between cloth and skin.
- **Material atlas** — flat painted texture panels for teal and vermilion corrugated tin with alpana-inspired flowers and curls, worn honey-colored mango wood, and a red checked gamcha. No lettering or perspective.

## Archived roadside plant sprites

The first scenery pass used built-in image generation. Its alpha PNGs are archived in `assets/archive/scenery/`. The game now renders the lawn, flower pots, and banana leaves as procedural materials and 3D meshes. Each prompt specified an original Deshi Cooking game prop with a hand-painted clay miniature finish, soft facets, subtle brush texture, warm upper-left daylight, a slightly elevated three-quarter view, and a muted palette. Each prop is isolated and fully visible on a transparent background, without ground, shadows, labels, or additional objects.

- **Shade tree** (`shade-tree.png`) — compact Bangladeshi roadside shade tree with a sturdy warm brown trunk, visible branches, and a broad, asymmetric crown of small clustered jade and olive leaves. Keep the lower third mainly trunk.
- **Flower pot** (`flower-pot.png`) — reddish unglazed terracotta with a broad lip and a restrained incised pattern. The lower 40% is pot, with orange marigolds, two crimson hibiscus flowers, rounded leaves, and a little visible soil above.
- **Banana plant** (`banana-plant.png`) — one short pale green pseudostem with six arching, ribbed banana leaves, naturally split tips, and muted jade and yellow greens. Foliage starts above the lower quarter. Omit fruit, planter, and exposed roots.
- **Roadside grass** (`roadside-grass.png`) — a compact Bangladeshi grass tuft with upright inner blades, outward arching leaves, and a few pale seed stalks. Muted olive, green, and ochre. Keep the base tight and omit flowers, rocks, and dirt.
