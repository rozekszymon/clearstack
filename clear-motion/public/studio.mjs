import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { buildVariant, editableBones, newRecipe, validate, fps } from './motion.mjs';
import { demo } from './demo.mjs';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(el => [el.id, el]));
function message(text, error = false) {
  ui.status.textContent = text; ui.status.classList.toggle('error', error);
}
const scene = new T.Scene();
scene.background = new T.Color(0x19272a);
let renderer;
try { renderer = new T.WebGLRenderer({antialias:true}); }
catch { message('The 3D preview needs WebGL 2. Enable hardware acceleration and reopen the studio.', true); throw new Error('WebGL 2 unavailable'); }
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
ui.stage.append(renderer.domElement);
const camera = new T.PerspectiveCamera(36, 1, .01, 1000);
const orbit = new OrbitControls(camera, renderer.domElement);
scene.add(new T.HemisphereLight(0xfff5e1, 0x829497, 2));
const key = new T.DirectionalLight(0xffe6c1, 2.5);
key.position.set(3, 5, 4); scene.add(key);
const grid = new T.GridHelper(12, 24, 0x536461, 0x34464a);
scene.add(grid);
new ResizeObserver(() => {
  const {clientWidth:w, clientHeight:h} = ui.stage;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}).observe(ui.stage);

let root, bones, clips, helper, mixer, active, originalView, radius, recipes;
let phase = 0, playing = true, last = performance.now(), generation = 0;
const library = [{name:'Desk arm'}];
let currentModel = 0;
const selected = () => Number(ui.clip.value);
const recipe = () => recipes[selected()];
function options(select, values) {
  select.replaceChildren(...values.map(([value, name]) => new Option(name, value)));
}
function frameModel() {
  const box = new T.Box3().setFromObject(root);
  if (box.isEmpty()) box.setFromCenterAndSize(new T.Vector3(), new T.Vector3(1,1,1));
  const size = box.getSize(new T.Vector3());
  radius = Math.max(.001, size.length() * .5);
  box.getCenter(orbit.target);
  camera.position.copy(orbit.target).addScaledVector(new T.Vector3(.65, .35, 1).normalize(), radius * 3.8);
  camera.near = radius * .002; camera.far = radius * 150; camera.updateProjectionMatrix();
  grid.position.set(orbit.target.x, box.min.y - radius * .008, orbit.target.z);
  grid.scale.setScalar(radius / 2);
  orbit.update();
}
function pose() {
  active.time = phase * active.getClip().duration;
  mixer.update(0);
  ui.phase.value = phase;
  ui.time.value = active.time.toFixed(2) + ' / ' + active.getClip().duration.toFixed(2) + ' s';
}
function selectView(original) {
  originalView = original;
  mixer.stopAllAction();
  if (active) mixer.uncacheClip(active.getClip());
  const clip = original ? clips[selected()] : buildVariant(clips[selected()], bones, recipe());
  active = mixer.clipAction(clip);
  active.setLoop(T.LoopOnce, 1); active.clampWhenFinished = true; active.play(); active.paused = true;
  ui.variant.setAttribute('aria-pressed', String(!original));
  ui.source.setAttribute('aria-pressed', String(original));
  pose();
}
function showControls() {
  const entry = recipe().offsets.find(item => item.bone === ui.bone.value);
  ui.speed.value = recipe().speed; ui.rate.value = recipe().speed + '×';
  ui.axis.value = entry?.axis ?? 'Z'; ui.degrees.value = entry?.degrees ?? 0; ui.peak.value = entry?.peak ?? .5;
  ui.angle.value = ui.degrees.value + '°'; ui.beat.value = Math.round(ui.peak.value * 100) + '%';
}
function loadModel(asset, entry) {
  if (!asset.clips.length) asset.clips.push(new T.AnimationClip('Rest', 1, []));
  if (root) {
    mixer.stopAllAction(); mixer.uncacheRoot(root); scene.remove(root, helper); helper.dispose();
    const textures = new Set(), materials = new Set();
    root.traverse(node => {
      node.geometry?.dispose(); node.skeleton?.dispose();
      for (const mat of [].concat(node.material ?? [])) materials.add(mat);
    });
    for (const mat of materials) {
      for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
      mat.dispose();
    }
    for (const tex of textures) { tex.dispose(); tex.source?.data?.close?.(); }
  }
  root = asset.root; clips = asset.clips; bones = editableBones(root);
  const names = new Set();
  for (const [i, clip] of clips.entries()) {
    const base = clip.name || 'Clip ' + (i + 1);
    let name = base, n = 2;
    while (names.has(name)) name = base + ' (' + n++ + ')';
    clip.name = name; names.add(name);
  }
  scene.add(root);
  helper = new T.SkeletonHelper(root); helper.visible = false; scene.add(helper);
  ui.skeleton.setAttribute('aria-pressed', 'false');
  mixer = new T.AnimationMixer(root); active = null; phase = 0;
  recipes = entry.recipes ?? clips.map(newRecipe);
  options(ui.clip, clips.map((c, i) => [i,c.name]));
  ui.clip.value = String(entry.clipIndex ?? 0);
  options(ui.bone, [...bones.keys()].map(name => [name,name]));
  for (const input of [ui.bone,ui.axis,ui.degrees,ui.peak]) input.disabled = bones.size === 0;
  ui.asset.textContent = entry.name;
  frameModel(); showControls(); selectView(false);
  message(clips.length + ' clip(s) · ' + bones.size + ' editable joints');
}
ui.clip.onchange = () => { phase = 0; showControls(); selectView(originalView); };
ui.bone.onchange = showControls;
ui.speed.oninput = () => { recipe().speed = Number(ui.speed.value); showControls(); selectView(false); };
function editJoint() {
  const bone = ui.bone.value, degrees = Number(ui.degrees.value);
  recipe().offsets = recipe().offsets.filter(item => item.bone !== bone);
  if (degrees) recipe().offsets.push({bone, degrees, axis:ui.axis.value, peak:Number(ui.peak.value)});
  ui.angle.value = degrees + '°'; ui.beat.value = Math.round(100 * ui.peak.value) + '%'; selectView(false);
}
ui.axis.onchange = ui.degrees.oninput = ui.peak.oninput = editJoint;
ui.source.onclick = () => selectView(true);
ui.variant.onclick = () => selectView(false);
ui.skeleton.onclick = () => { helper.visible = !helper.visible; ui.skeleton.setAttribute('aria-pressed', String(helper.visible)); };
ui.side.onclick = () => { camera.position.copy(orbit.target); camera.position.x += radius * 3.8; orbit.update(); };
function playback(run) { playing = run; ui.play.textContent = run ? 'Pause' : 'Play'; }
ui.play.onclick = () => playback(!playing);
function seek(p) { playback(false); phase = T.MathUtils.clamp(p, 0, 1); pose(); }
ui.phase.oninput = () => seek(Number(ui.phase.value));
ui.prev.onclick = () => seek(phase - 1 / (fps * active.getClip().duration));
ui.next.onclick = () => seek(phase + 1 / (fps * active.getClip().duration));
renderer.setAnimationLoop(now => {
  const elapsed = Math.min(.1, (now - last) / 1000); last = now;
  if (playing && active) { phase = (phase + elapsed / active.getClip().duration) % 1; pose(); }
  renderer.render(scene, camera);
});

function listModels(index) {
  options(ui.library, library.map((entry, i) => [i,entry.name]));
  ui.library.value = String(index);
}
async function openModel(index) {
  const entry = library[index];
  const ticket = ++generation;
  try {
    let asset;
    if (entry.file) {
      const manager = new T.LoadingManager();
      manager.setURLModifier(url => {
        if (/^(blob:|data:)/.test(url)) return url;
        throw new Error('Pack external images and buffers into the GLB first.');
      });
      const gltf = await new GLTFLoader(manager).parseAsync(await entry.file.arrayBuffer(), '');
      asset = {root:gltf.scene, clips:gltf.animations.filter(clip => Number.isFinite(clip.duration) && clip.duration > 0)};
    } else asset = demo();
    if (ticket !== generation) return;
    library[currentModel].recipes = recipes;
    library[currentModel].clipIndex = selected();
    loadModel(asset, entry);
    currentModel = index; ui.library.value = String(index);
  } catch (e) {
    if (ticket === generation) { ui.library.value = String(currentModel); message(e.message, true); }
  }
}
ui.model.onchange = () => {
  const files = [...ui.model.files]; ui.model.value = ''; if (!files.length) return;
  const first = library.length;
  library.push(...files.map(file => ({file,name:file.name})));
  listModels(first); openModel(first);
};
ui.library.onchange = () => openModel(Number(ui.library.value));
ui.recipe.onchange = async () => {
  const file = ui.recipe.files[0]; ui.recipe.value = ''; if (!file) return;
  const ticket = generation;
  try {
    const data = JSON.parse(await file.text());
    if (ticket !== generation) return;
    const i = clips.findIndex(c => c.name === data.clip);
    if (i < 0) throw new Error('Clip missing: ' + data.clip);
    validate(data, clips[i], bones);
    recipes[i] = data; ui.clip.value = String(i);
    if (data.offsets.length) ui.bone.value = data.offsets[0].bone;
    showControls(); selectView(false); message('Recipe applied.');
  } catch (e) { message(e.message, true); }
};
function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
ui.save.onclick = () => download(JSON.stringify(recipe(), null, 2), clips[selected()].name + '.motion.json', 'application/json');
ui.export.onclick = async () => {
  ui.export.disabled = true;
  try {
    const output = buildVariant(clips[selected()], bones, recipe());
    if (!output.tracks.length) throw new Error('Give a joint a rotation before exporting a rest pose.');
    // Clone at rest. The preview can keep playing while materials are encoded.
    mixer.stopAllAction();
    let copy;
    try { copy = cloneRig(root); } finally { selectView(originalView); }
    // Loaders can address unnamed animated nodes by UUID. Clones have new UUIDs.
    const originals = [], copies = [];
    root.traverse(node => originals.push(node)); copy.traverse(node => copies.push(node));
    copies.forEach((node, i) => { node.uuid = originals[i].uuid; });
    const buffer = await new GLTFExporter().parseAsync(copy, {binary:true, animations:[output], onlyVisible:false});
    download(buffer, output.name + '.glb', 'model/gltf-binary');
    message('Exported ' + output.name + '.glb');
  } catch (e) { message(e.message, true); }
  finally { ui.export.disabled = false; }
};
listModels(0);
loadModel(demo(), library[0]);
