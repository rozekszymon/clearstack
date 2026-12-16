import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function demo() {
  const root = new T.Group();
  root.name = 'DeskArm';
  const base = new T.Bone(), elbow = new T.Bone(), tip = new T.Bone();
  base.name = 'Shoulder'; elbow.name = 'Elbow'; tip.name = 'Wrist';
  base.position.y = 0.22; elbow.position.y = 1.1; tip.position.y = 0.95;
  root.add(base); base.add(elbow); elbow.add(tip);
  root.updateMatrixWorld(true);
  const joints = [base, elbow, tip];
  const skeleton = new T.Skeleton(joints);
  const parts = [];
  function piece(geometry, color, joint, x, y, z) {
    geometry.translate(x, y, z);
    const count = geometry.attributes.position.count;
    const indices = new Uint16Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { indices[i * 4] = joint; weights[i * 4] = 1; }
    geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
    const rgb = new T.Color(color).toArray();
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set(rgb, i * 3);
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    parts.push(geometry);
  }
  const enamel = 0xe9a345, steel = 0x426369, cap = 0xd7e6d9;
  for (const x of [-0.14, 0.14]) {
    piece(new T.BoxGeometry(0.13, 1.08, 0.22), enamel, 0, x, 0.77, 0);
    piece(new T.BoxGeometry(0.1, 0.93, 0.17), steel, 1, x, 1.795, 0);
    piece(new T.BoxGeometry(0.09, 0.27, 0.12), cap, 2, x, 2.4, 0);
  }
  [0.22, 1.32, 2.27].forEach((y, i) => piece(new T.SphereGeometry(0.19 - i * 0.025, 20, 12), steel, i, 0, y, 0));
  const arm = new T.SkinnedMesh(mergeGeometries(parts), new T.MeshStandardMaterial({
    vertexColors: true, metalness: 0.35, roughness: 0.4
  }));
  root.add(arm); arm.bind(skeleton);
  for (const geometry of parts) geometry.dispose();
  const stand = new T.Mesh(new T.CylinderGeometry(0.34, 0.43, 0.17, 40), new T.MeshStandardMaterial({color: steel}));
  stand.position.y = 0.085;
  root.add(stand);
  const axis = new T.Vector3(0, 0, 1);
  function rotation(name, angles) {
    const values = angles.flatMap(deg => new T.Quaternion().setFromAxisAngle(axis, T.MathUtils.degToRad(deg)).toArray());
    return new T.QuaternionKeyframeTrack(name + '.quaternion', [0, 0.75, 1.5, 2.25, 3], values);
  }
  return { root, clips: [new T.AnimationClip('Reach', 3, [
    rotation('Shoulder', [-18, -38, -48, -32, -18]), rotation('Elbow', [52, 48, 15, 54, 52])
  ])] };
}
