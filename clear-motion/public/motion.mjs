import { AnimationClip, MathUtils, PropertyBinding, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';

export const fps = 30;
const axes = { X: new Vector3(1, 0, 0), Y: new Vector3(0, 1, 0), Z: new Vector3(0, 0, 1) };

export function editableBones(root) {
  const bones = new Map(), counts = new Map();
  root.traverse(node => counts.set(node.name, (counts.get(node.name) || 0) + 1));
  root.traverse(node => {
    if (node.isBone && node.name && counts.get(node.name) === 1) bones.set(node.name, node.quaternion.clone());
  });
  return bones;
}

export function newRecipe(clip) {
  return { version: 1, clip: clip.name, speed: 1, offsets: [] };
}

function inRange(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function validate(recipe, source, bones) {
  if (recipe?.version !== 1 || recipe.clip !== source.name || !inRange(recipe.speed, 0.25, 4) ||
      !Array.isArray(recipe.offsets)) throw new Error('Recipe version, clip or speed is invalid.');
  const used = new Set();
  for (const edit of recipe.offsets) {
    if (!edit || !bones.has(edit.bone)) throw new Error('Missing or ambiguous bone: ' + edit?.bone);
    if (used.has(edit.bone) || !Object.hasOwn(axes, edit.axis) || !inRange(edit.degrees, -180, 180) ||
        !inRange(edit.peak, 0.01, 0.99)) throw new Error('Invalid offset for ' + edit.bone);
    used.add(edit.bone);
  }
}

// A smooth rise and return leaves the two boundary poses intact.
function envelope(phase, peak) {
  const t = phase <= peak ? phase / peak : (1 - phase) / (1 - peak);
  return t * t * (3 - 2 * t);
}

function retime(track, speed) {
  const copy = track.clone();
  // glTF CUBICSPLINE stores in-tangent, value and out-tangent in units per second.
  if (copy.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline) {
    const stride = copy.getValueSize() / 3;
    for (let i = 0; i < copy.values.length; i++) {
      if (Math.floor(i / stride) % 3 !== 1) copy.values[i] *= speed;
    }
  }
  return copy.scale(1 / speed);
}

export function buildVariant(source, bones, recipe) {
  validate(recipe, source, bones);
  const duration = source.duration / recipe.speed;
  const tracks = source.tracks.map(track => retime(track, recipe.speed));
  for (const edit of recipe.offsets) {
    const index = source.tracks.findIndex(track => {
      const binding = PropertyBinding.parseTrackName(track.name);
      return binding.nodeName === edit.bone && binding.propertyName === 'quaternion';
    });
    const original = source.tracks[index];
    const sampler = original?.createInterpolant();
    const frames = Math.max(1, Math.ceil(duration * fps));
    const times = new Set([0, Math.fround(duration), Math.fround(edit.peak * duration)]);
    for (let i = 1; i < frames; i++) times.add(Math.fround(i * duration / frames));
    for (const t of original?.times ?? []) times.add(Math.fround(t / recipe.speed));
    const keys = [...times].sort((a, b) => a - b);
    const values = [], pose = new Quaternion(), offset = new Quaternion();
    for (const t of keys) {
      const phase = MathUtils.clamp(t / duration, 0, 1);
      if (sampler) pose.fromArray(sampler.evaluate(phase * source.duration)).normalize();
      else pose.copy(bones.get(edit.bone));
      offset.setFromAxisAngle(axes[edit.axis], MathUtils.degToRad(edit.degrees) * envelope(phase, edit.peak));
      values.push(...pose.multiply(offset).normalize().toArray());
    }
    const result = new QuaternionKeyframeTrack(edit.bone + '.quaternion', keys, values);
    if (index < 0) tracks.push(result);
    else tracks[index] = result;
  }
  return new AnimationClip(source.name + '-variant', duration, tracks);
}
