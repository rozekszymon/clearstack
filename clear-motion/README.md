# ClearMotion

Review a skeletal animation on your own rig, add a timed joint rotation and export the edited clip with the model. The Original and Variant buttons keep the playhead at the same percentage of the movement, even when the variant runs faster. The studio runs on localhost and opens model files in your browser.

![ClearMotion compares the original Reach animation with a 30-degree elbow rotation at the same point in the clip](docs/reach-variant.gif)

## Run locally

From the ClearStack checkout, with Node.js 20+ and a browser with WebGL 2:

```sh
cd clear-motion
npm ci
npm start
```

Open [the studio](http://127.0.0.1:4825). The included mechanical arm has three joints and a three-second **Reach** clip. Pause it, choose **Elbow**, set the rotation to 30° and move the playhead to 50%. Toggle **Original** and **Variant** to compare the pose. Use the one-frame buttons to inspect the approach and recovery. Drag to orbit and scroll to zoom.

The server listens on the loopback interface. Set the `PORT` environment variable before `npm start` to choose another port.

## Bring a model

Choose **Open GLB** and select a self-contained glTF 2.0 binary with embedded textures and buffers. Standard uncompressed GLB works directly. For assets using Draco, Meshopt or KTX2, export an uncompressed copy with ordinary PNG or JPEG textures first. The clip menu lists the model's animations. A rig with no playable clips gets a one-second **Rest** clip that you can animate. Named joints that are unique in the loaded scene appear in the joint menu.

Select several GLBs at once to build a session library. Switch models from the top bar and select a clip. Adjust **Tempo**, then choose a joint, local axis, angle and peak time to add an accent. You can edit several joints, each with its own peak. An angle of zero removes that accent. Use **Skeleton** to inspect the hierarchy and **Side view** to check contact or clearance. The studio remembers edits for each model and clip while the tab is open.

## How a variant is built

ClearMotion reads the original animation tracks and the rig's local rest rotations. At each sample it evaluates the source rotation, then applies the accent around the selected joint's local axis. The offset rises smoothly from zero to the chosen angle and returns to zero at the end. Edited rotation tracks are baked at 30 samples per second with additional keys at the source key times and accent peak. Tempo scales the entire clip, including unedited translation, scale and morph tracks. The same generated clip drives the preview and the GLB export.

**Download GLB** saves the model with the selected variant. Reopen that file to check the skin, clip duration and poses in your destination viewer. **Save recipe** stores the edit as JSON. Load it against the original model and clip to reproduce the variant. The recipe addresses joints by name and local axis, so check the pose when applying it to another compatible rig.

## FBX and Unity

The optional conversion script uses Blender 5.3 in background mode. Run these commands from `clear-motion`, replacing the paths with your filenames. The destination directory must exist. Choose a fresh output filename for each conversion.

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/convert.py -- actor.fbx actor.glb
blender -b --factory-startup --python-exit-code 1 --python tools/convert.py -- Reach-variant.glb Reach-variant.fbx
```

Open the first GLB in the studio. After editing and downloading the variant, use the second command to make an FBX for a game engine. In Unity, import the returned FBX, select the appropriate rig type and preview the imported clip on the model. Check materials and root motion in the target project.

## Agent workflow

The [ClearMotion skill](../.agents/skills/clear-motion/SKILL.md) describes how to turn a motion request into a reusable recipe using the model's own clips and joints. Run `npm test` to check variant sampling and rig handling.
