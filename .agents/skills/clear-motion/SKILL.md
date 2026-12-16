---
name: clear-motion
description: Use ClearMotion to inspect a GLB rig, author a timed motion variant as a portable JSON recipe, compare poses, and export an animated model for reuse.
---

# ClearMotion

Use the studio in the ClearStack checkout. From `clear-motion` run `npm ci` on first use and `npm start`, then open the localhost URL printed by the server. For FBX input or output, use the Blender conversion commands in the module README.

Read the clip and joint names from the loaded model. A rig without a playable clip offers `Rest`. For an existing movement, identify the phase the user wants changed, such as lift, contact or recovery. Pause at that phase and compare Original and Variant with the same camera. The frame buttons step by 1/30 s in the current view.

A recipe is JSON. For the built-in desk arm, the following adds a 30° elbow accent at 45% of Reach and plays at 1.25× speed:

```json
{
  "version": 1,
  "clip": "Reach",
  "speed": 1.25,
  "offsets": [
    { "bone": "Elbow", "axis": "Z", "degrees": 30, "peak": 0.45 }
  ]
}
```

Use the actual clip name and uniquely named bones on the user's model. Axes are local X, Y or Z. Each joint accepts one accent, with degrees from −180 to 180 and peak from 0.01 to 0.99. Speed ranges from 0.25 to 4. An empty offsets array works for retiming an existing clip. Start with a small rotation to establish the local axis and sign. For coordinated motion, offset the peaks on successive joints and inspect the resulting contact or clearance.

Load the recipe against its source clip. Check the first pose, peak and last pose, then scrub through the interval where contact matters. Deliver the recipe for repeatable edits. When the request includes a baked model, download the variant GLB and reopen it to check the clip and skin. Report which views or exports you actually verified. A downloaded variant already includes the edit; use the original model when revising the recipe.
