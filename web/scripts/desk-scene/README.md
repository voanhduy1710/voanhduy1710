# Rebuild the 3D desk's assets

Only needed to change the scene itself; about 40 minutes on an 8-thread desktop PC. The scripts model the room in Blender's Python
module, path-trace the light with Cycles and bake it into one texture per group in `public/desk/scene/`. The browser draws those
textures as they are: no live lights, shadows or reflections.

```
python -m venv venv && venv/Scripts/pip install bpy==5.3.1 pyoidn scikit-image pillow numpy scipy svgpathtools   # Python 3.13
npm i gltfpack            # then set GLTFPACK=<path>/node_modules/gltfpack/cli.js
mkdir work/src            # copy src/* here, plus wood_diff.jpg and wood_rough.jpg:
#   https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/black_walnut_veneer_02/  (diff and rough maps, 2k)
python cat.py work model && python cat.py work albedo 1024     # the cat's shape and coat
python bake.py work prepare
python bake.py work bake <group> 1 40     # wall desk floor room props props2 plant cat paper shade
python city.py work work/city.png 2048 48 ; python leaves.py work work/leaves.png 1024 48     # only if the view changes
python pack.py work ../../public/desk/scene
```

The views outside the window are in [VIEWS.md](VIEWS.md).

- The cat can be changed on its own: `cat.py`, then `bake.py` for `cat` and for `desk` (its shadow is in the desk's picture), then
  `pack.py`. The hand follows the shape of its head: `python hand.py work model`, `python hand.py work path`,
  `python hand.py work pack ../../public/desk/scene/hand.bin`.
- The bookshelf: `python shelf.py work prepare`, `python shelf.py work bake 1 40`,
  `python shelf.py work pack ../../public/desk/scene/wall.webp`, then copy `shelf.glb`, `shelf.webp`, `shelf-low.webp` and
  `shelfwall.webp` from `work/shelf`. After a new bake of the wall run `pack` again.
- One render at a time: a bake takes about 4 GB.
- The desk's picture holds the shadows of what stands on it, the wall's picture the light of the skill lights. Something
  moved or added there needs that group again.
- `pack.py` writes the textures, `desk.glb` and `meta.json` together; commit them together, the code and the tests read places from
  `meta.json`. Then build and restart: a running server hands out new files to old code.
