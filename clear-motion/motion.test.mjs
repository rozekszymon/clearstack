import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { demo } from './public/demo.mjs';
import { editableBones, newRecipe, buildVariant } from './public/motion.mjs';

test('variants preserve the source, match both boundaries, and add local rotation at the peak', () => {
  const {root, clips:[source]} = demo();
  const bones = editableBones(root);
  const recipe = newRecipe(source);
  recipe.speed = 2;
  recipe.offsets.push({bone:'Shoulder', axis:'X', degrees:45, peak:0.4});
  const snapshot = structuredClone(T.AnimationClip.toJSON(source));
  const output = buildVariant(source, bones, recipe);
  assert.equal(output.duration, 1.5);
  const before = source.tracks[0].createInterpolant(), after = output.tracks[0].createInterpolant();
  for (const phase of [0, .4, 1]) {
    const expected = new T.Quaternion().fromArray(before.evaluate(phase * 3)).normalize();
    if (phase === .4) expected.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0), Math.PI/4));
    assert.ok(expected.angleTo(new T.Quaternion().fromArray(after.evaluate(phase * 1.5)).normalize()) < .00001);
  }
  assert.deepEqual([...output.tracks[1].times], [...source.tracks[1].times].map(t => t/2));
  assert.deepEqual(T.AnimationClip.toJSON(source), snapshot);
});

test('a rig in a rest pose can gain animation on any uniquely named bone', () => {
  const {root} = demo(); const bones = editableBones(root);
  const source = new T.AnimationClip('Rest', 1, []);
  const recipe = newRecipe(source);
  recipe.offsets = [{bone:'Wrist', axis:'Z', degrees:-60, peak:.5}];
  const output = buildVariant(source, bones, recipe);
  assert.equal(output.tracks[0].name, 'Wrist.quaternion');
  assert.ok(output.tracks[0].values.every(Number.isFinite));
  const other = new T.Bone(); other.name = 'Wrist'; root.add(other);
  assert.throws(() => buildVariant(source, editableBones(root), recipe), /ambiguous bone/);
  assert.throws(() => buildVariant(source, bones, {...recipe, speed:0}), /speed/);
});
