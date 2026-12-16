"""Convert between FBX and binary glTF in a fresh Blender background session."""
import math
import shutil
import sys
import tempfile
from pathlib import Path

import bpy


def convert(source, output):
    if (source.suffix.lower(), output.suffix.lower()) not in {(".fbx", ".glb"), (".glb", ".fbx")}:
        raise ValueError("Choose one .fbx and one .glb path")
    if output.exists():
        raise FileExistsError(f"Choose a new output filename: {output}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    if source.suffix.lower() == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(source), anim_offset=0)
    else:
        bpy.ops.import_scene.gltf(filepath=str(source), disable_bone_shape=True)
    if not any(obj.type == "MESH" for obj in bpy.context.scene.objects):
        raise ValueError("The input contains no mesh")

    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        path = Path(temp) / output.name
        if output.suffix.lower() == ".glb":
            result = bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
                                               export_animations=True, export_frame_range=False)
        else:
            actions = list(bpy.data.actions)
            if len(actions) > 1:
                raise ValueError("Export a single variant GLB from the studio before converting to FBX")
            if actions:
                start, end = actions[0].frame_range
                scene.frame_start, scene.frame_end = math.floor(start), math.ceil(end - 1e-5)
                scene.frame_set(scene.frame_start)
            # The GLB importer installs the active action and stashes a muted NLA copy.
            # Bake the evaluated scene so meshes sharing the action stay synchronized.
            result = bpy.ops.export_scene.fbx(filepath=str(path), add_leaf_bones=False,
                                              bake_anim=bool(actions), bake_anim_use_nla_strips=False,
                                              bake_anim_use_all_actions=False, bake_anim_simplify_factor=0,
                                              path_mode="COPY", embed_textures=True)
        if "FINISHED" not in result or not path.is_file() or not path.stat().st_size:
            raise RuntimeError("Blender could not write the model")
        # Exclusive creation also protects an output created by a concurrent conversion.
        with path.open("rb") as src, output.open("xb") as dst:
            try:
                shutil.copyfileobj(src, dst)
            except OSError:
                dst.close()
                output.unlink()
                raise


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) != 2 or not bpy.app.background:
        raise SystemExit("blender -b --factory-startup --python-exit-code 1 --python tools/convert.py -- INPUT OUTPUT")
    convert(Path(args[0]).resolve(strict=True), Path(args[1]).resolve())
