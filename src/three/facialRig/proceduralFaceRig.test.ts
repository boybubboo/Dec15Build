import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  ProceduralFaceRigController,
  createDefaultProceduralFaceRigSettings,
  estimateDefaultProceduralFaceRig,
} from './proceduralFaceRig';
import {
  EXPRESSION_LANDMARK_IDS,
  PROC_MORPH_NAMES,
} from './proceduralExpressionMorphs';
import { DEFAULT_FACE, MOOD_PRESETS } from '../animation/voiceDirector';
import type { SpeechVisemeFrame } from '../../utils/audio/gibberishSpeech';

/**
 * Build a synthetic Tripo-style imported GLB character:
 * - Hips -> Spine -> Head body skeleton (0 facial bones, 0 morph targets)
 * - SkinnedMesh spanning torso, neck, head, upper muzzle/lip, lower jaw/chin
 */
function buildSyntheticTripoCharacter(): {
  root: THREE.Group;
  hips: THREE.Bone;
  head: THREE.Bone;
  skinnedMesh: THREE.SkinnedMesh;
  upperLipVertIndices: number[];
  lowerJawVertIndices: number[];
  torsoVertIndices: number[];
} {
  const root = new THREE.Group();
  root.name = 'TripoCharacterRoot';

  const hips = new THREE.Bone();
  hips.name = 'Hips';
  hips.position.set(0, 0.9, 0);

  const spine = new THREE.Bone();
  spine.name = 'Spine';
  spine.position.set(0, 0.3, 0);
  hips.add(spine);

  const head = new THREE.Bone();
  head.name = 'Head';
  head.position.set(0, 0.35, 0); // World Y = 1.55
  spine.add(head);

  root.add(hips);
  root.updateMatrixWorld(true);

  const positions: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  const upperLipVertIndices: number[] = [];
  const lowerJawVertIndices: number[] = [];
  const torsoVertIndices: number[] = [];

  // Torso/neck vertices weighted to Hips/Spine (bones 0 & 1)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    torsoVertIndices.push(positions.length / 3);
    positions.push(Math.cos(a) * 0.16, 1.0 + (i % 3) * 0.15, Math.sin(a) * 0.12);
    skinIndices.push(1, 0, 0, 0);
    skinWeights.push(0.8, 0.2, 0, 0);
  }

  // Cranium shell weighted 100% to Head (bone index 2)
  const headCenterY = 1.68;
  const r = 0.16;
  for (let lat = -4; lat <= 4; lat++) {
    const phi = (lat / 4) * (Math.PI * 0.45);
    for (let lon = 0; lon < 12; lon++) {
      const theta = (lon / 12) * Math.PI * 2;
      const x = Math.cos(phi) * Math.sin(theta) * r;
      const y = headCenterY + Math.sin(phi) * r;
      const z = Math.cos(phi) * Math.cos(theta) * r;
      positions.push(x, y, z);
      skinIndices.push(2, 0, 0, 0);
      skinWeights.push(1, 0, 0, 0);
    }
  }

  // Explicit upper muzzle / upper lip vertices (head-local Y ≈ +0.10, Z ≈ +0.15)
  for (let i = -2; i <= 2; i++) {
    upperLipVertIndices.push(positions.length / 3);
    positions.push(i * 0.025, 1.55 + 0.11, 0.155);
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }

  // Explicit brow ridge, cheek, and nostril vertices (all 100% Head bone)
  for (const x of [-0.06, -0.04, -0.02, 0.02, 0.04, 0.06]) {
    positions.push(x, 1.55 + 0.195, 0.145);
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }
  for (const x of [-0.075, 0.075]) {
    positions.push(x, 1.55 + 0.095, 0.125); // cheeks
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }
  for (const x of [-0.022, 0.022]) {
    positions.push(x, 1.55 + 0.12, 0.155); // nostrils
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }

  // Explicit lower lip / chin vertices (head-local Y ≈ +0.02, Z ≈ +0.14)
  for (let i = -2; i <= 2; i++) {
    lowerJawVertIndices.push(positions.length / 3);
    positions.push(i * 0.024, 1.55 + 0.025, 0.145);
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeBoundingBox();

  const mat = new THREE.MeshStandardMaterial({ color: 0xcc9977 });
  const skinnedMesh = new THREE.SkinnedMesh(geo, mat);
  skinnedMesh.name = 'CharacterBodyMesh';
  const skeleton = new THREE.Skeleton([hips, spine, head]);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);
  root.updateMatrixWorld(true);

  return {
    root,
    hips,
    head,
    skinnedMesh,
    upperLipVertIndices,
    lowerJawVertIndices,
    torsoVertIndices,
  };
}

test('estimateDefaultProceduralFaceRig computes symmetrical head-aligned anchors', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const est = estimateDefaultProceduralFaceRig(root, head);

  assert.equal(est.symmetryX, true);
  assert.ok(est.eyeL.position[0] > 0.02, 'Eye_L should sit on +X side');
  assert.ok(
    Math.abs(est.eyeR.position[0] + est.eyeL.position[0]) < 1e-4,
    'Eye_R should mirror Eye_L on X'
  );
  assert.equal(est.eyeL.position[1], est.eyeR.position[1]);
  assert.ok(
    est.upperJawPivot.position[1] > est.lowerJawPivot.position[1],
    'Upper jaw pivot should sit above lower jaw pivot'
  );
  assert.ok(est.eyeL.radius > 0.005);
  assert.ok(est.mouthCavity.scale[0] > 0.01);
  assert.ok(est.landmarks, 'Auto-fit should generate expression landmarks');
  for (const id of EXPRESSION_LANDMARK_IDS) {
    assert.ok(est.landmarks[id], `Landmark ${id} should be populated`);
  }
  assert.ok(
    Math.abs(est.landmarks.browMidL.position[0] + est.landmarks.browMidR.position[0]) < 1e-3,
    'Brow mid markers should mirror across X'
  );
  assert.equal(est.landmarks.upperLipMid.position[0], 0);
  assert.equal(est.landmarks.lowerLipMid.position[0], 0);
});

test('ProceduralFaceRigController injects Upper_Jaw & Lower_Jaw bones, normalizes weights, and spawns face attachments', () => {
  const { root, head, skinnedMesh, upperLipVertIndices, lowerJawVertIndices, torsoVertIndices } =
    buildSyntheticTripoCharacter();
  const origGeo = skinnedMesh.geometry;
  const origSkeleton = skinnedMesh.skeleton;
  assert.equal(origSkeleton.bones.length, 3);

  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);
  assert.equal(ctrl.isEnabled(), true);

  // 1. Bones parented directly to Head and injected into SkinnedMesh skeleton
  const upperBone = head.getObjectByName('Upper_Jaw') as THREE.Bone | undefined;
  const lowerBone = head.getObjectByName('Lower_Jaw') as THREE.Bone | undefined;
  assert.ok(upperBone && upperBone.isBone, 'Upper_Jaw bone should exist under Head');
  assert.ok(lowerBone && lowerBone.isBone, 'Lower_Jaw bone should exist under Head');
  assert.equal(upperBone.parent, head);
  assert.equal(lowerBone.parent, head);

  assert.equal(skinnedMesh.skeleton.bones.length, 5, 'Skeleton should now contain 3 body + 2 jaw bones');
  const upperBoneIdx = skinnedMesh.skeleton.bones.indexOf(upperBone);
  const lowerBoneIdx = skinnedMesh.skeleton.bones.indexOf(lowerBone);
  assert.ok(upperBoneIdx >= 3 && lowerBoneIdx >= 3);
  for (const inv of skinnedMesh.skeleton.boneInverses) {
    assert.ok(inv.elements.every((n) => Number.isFinite(n)), 'All boneInverses must be finite');
  }

  // 2. Skin weights normalized to 1.0 across every vertex; jaw regions weighted; torso untouched
  const si = skinnedMesh.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
  const sw = skinnedMesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
  for (let v = 0; v < si.count; v++) {
    const sum = sw.getX(v) + sw.getY(v) + sw.getZ(v) + sw.getW(v);
    assert.ok(Math.abs(sum - 1.0) < 1e-3, `Vertex ${v} skinWeight sum must equal 1.0 (got ${sum})`);
  }

  let lowerAssigned = 0;
  for (const v of lowerJawVertIndices) {
    const slots = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)];
    const wts = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
    const idx = slots.indexOf(lowerBoneIdx);
    if (idx >= 0 && wts[idx] > 0.25) lowerAssigned++;
  }
  assert.equal(
    lowerAssigned,
    lowerJawVertIndices.length,
    'Every lower-lip/chin vertex should receive smooth Lower_Jaw weight'
  );

  let upperAssigned = 0;
  for (const v of upperLipVertIndices) {
    const slots = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)];
    const wts = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
    const idx = slots.indexOf(upperBoneIdx);
    if (idx >= 0 && wts[idx] > 0.1) upperAssigned++;
  }
  assert.ok(upperAssigned > 0, 'Upper-lip/muzzle vertices should receive Upper_Jaw weight');

  for (const v of torsoVertIndices) {
    const slots = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)];
    const wts = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
    for (let k = 0; k < 4; k++) {
      if (slots[k] === upperBoneIdx || slots[k] === lowerBoneIdx) {
        assert.equal(wts[k], 0, 'Torso vertices must not receive jaw weight');
      }
    }
  }

  // 3. Procedural eyes, eyelids, mouth cavity, upper/lower teeth, and tongue hierarchy
  assert.ok(root.getObjectByName('Procedural_Eye_L'), 'Eye_L group should exist');
  assert.ok(root.getObjectByName('Procedural_Eye_R'), 'Eye_R group should exist');
  assert.ok(root.getObjectByName('Procedural_Mouth_Cavity'), 'Mouth cavity dome should exist');
  assert.ok(upperBone.getObjectByName('Procedural_Upper_Teeth'), 'Upper teeth should be parented to Upper_Jaw');
  assert.ok(lowerBone.getObjectByName('Procedural_Lower_Teeth'), 'Lower teeth should be parented to Lower_Jaw');
  const tongue = lowerBone.getObjectByName('Procedural_Tongue') as THREE.Mesh | undefined;
  assert.ok(tongue && tongue.isMesh, 'Tongue mesh should be parented to Lower_Jaw');

  // 4. Runtime speech animation, tongue phoneme deformation, gaze clamping, and periodic blinks
  const restLowerQuat = lowerBone.quaternion.clone();
  const restUpperQuat = upperBone.quaternion.clone();

  const aaViseme: SpeechVisemeFrame = {
    openAh: 0.95,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    teeth: 0,
    smile: 0,
    snarl: 0,
    energy: 0.9,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
  };
  for (let i = 0; i < 20; i++) {
    ctrl.update(1 / 60, aaViseme, DEFAULT_FACE, {
      cameraWorldPos: new THREE.Vector3(5, 3, 2), // extreme off-axis camera to test clamp
    });
  }
  assert.ok(
    lowerBone.quaternion.angleTo(restLowerQuat) > 0.15,
    'Lower_Jaw should rotate open during wide AA vowel'
  );
  assert.ok(
    upperBone.quaternion.angleTo(restUpperQuat) > 0.02,
    'Upper_Jaw should subtly lift during wide AA vowel'
  );

  // Measure tongue tip Y during AA (flattened) vs L/T/D (lifted tip)
  const tonguePos = tongue.geometry.getAttribute('position') as THREE.BufferAttribute;
  const maxTongueTipY = () => {
    let maxZ = -Infinity;
    for (let i = 0; i < tonguePos.count; i++) {
      if (tonguePos.getZ(i) > maxZ) maxZ = tonguePos.getZ(i);
    }
    let best = -Infinity;
    for (let i = 0; i < tonguePos.count; i++) {
      if (tonguePos.getZ(i) >= maxZ - 0.008 && tonguePos.getY(i) > best) {
        best = tonguePos.getY(i);
      }
    }
    return best;
  };
  const tongueTipY_AA = maxTongueTipY();

  const ltdViseme: SpeechVisemeFrame = {
    openAh: 0.35,
    roundOo: 0,
    wideEe: 0.35,
    close: 0,
    teeth: 0.9,
    smile: 0,
    snarl: 0,
    energy: 0.6,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
    tongueTip: 0.9,
    tongueLift: 0.75,
  };
  for (let i = 0; i < 25; i++) {
    ctrl.update(1 / 60, ltdViseme, DEFAULT_FACE);
  }
  const tongueTipY_LTD = maxTongueTipY();
  assert.ok(
    tongueTipY_LTD > tongueTipY_AA + 0.004,
    `Tongue tip should lift for L/T/D sounds (AA=${tongueTipY_AA.toFixed(4)}, LTD=${tongueTipY_LTD.toFixed(4)})`
  );

  // Verify gaze clamping stays within ±28° yaw and ±18° pitch even with extreme target
  const eyeBallL = root.getObjectByName('Eye_L_Sphere');
  assert.ok(eyeBallL);
  assert.ok(Math.abs(eyeBallL.rotation.y) <= THREE.MathUtils.degToRad(29));
  assert.ok(Math.abs(eyeBallL.rotation.x) <= THREE.MathUtils.degToRad(19));

  // Verify periodic automatic blink closes eyelids within 5.5s of simulated time
  const upperLidL = root.getObjectByName('Eye_L_UpperLid');
  assert.ok(upperLidL);
  let maxUpperLidRot = -Infinity;
  let minUpperLidRot = Infinity;
  for (let i = 0; i < 340; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
    if (upperLidL.rotation.x > maxUpperLidRot) maxUpperLidRot = upperLidL.rotation.x;
    if (upperLidL.rotation.x < minUpperLidRot) minUpperLidRot = upperLidL.rotation.x;
  }
  assert.ok(
    maxUpperLidRot - minUpperLidRot > 0.35,
    'Automatic periodic blink should sweep upper eyelid closed over 2-5 seconds'
  );

  // 5. Teardown restores original geometry & skeleton cleanly
  ctrl.dispose();
  assert.equal(skinnedMesh.geometry, origGeo, 'Original geometry should be restored on dispose');
  assert.equal(skinnedMesh.skeleton, origSkeleton, 'Original skeleton should be restored on dispose');
  assert.equal(head.getObjectByName('Upper_Jaw'), undefined);
  assert.equal(head.getObjectByName('Lower_Jaw'), undefined);
});

test('ProceduralFaceRigController bakes 14 curve-coupled morphs, supports presets, eye states & attachMouth toggle', () => {
  const { root, skinnedMesh, torsoVertIndices } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.enableExpressionMorphs = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const stats = ctrl.getStats();
  assert.equal(stats.bakedMorphCount, PROC_MORPH_NAMES.length);
  assert.ok(stats.expressionVertexCount > 0, 'Head expression vertices should be deformed by baked morphs');

  const dict = skinnedMesh.morphTargetDictionary ?? {};
  const posMorphs = skinnedMesh.geometry.morphAttributes.position ?? [];
  for (const name of PROC_MORPH_NAMES) {
    assert.notEqual(dict[name], undefined, `Baked morph ${name} should exist in morphTargetDictionary`);
    const attr = posMorphs[dict[name]] as THREE.BufferAttribute;
    assert.ok(attr, `BufferAttribute for ${name} should exist`);
    // Verify torso vertices receive zero displacement from any facial morph
    for (const tv of torsoVertIndices) {
      assert.equal(attr.getX(tv), 0);
      assert.equal(attr.getY(tv), 0);
      assert.equal(attr.getZ(tv), 0);
    }
  }

  // Test Mad preset: inner brow furrow + nostril flare + frown
  const mad = MOOD_PRESETS.find((p) => p.id === 'mad')!;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, mad.face);
  }
  const inf = skinnedMesh.morphTargetInfluences!;
  assert.ok(inf[dict.proc_browInnerDown] > 0.6, 'Mad should drive proc_browInnerDown');
  assert.ok(inf[dict.proc_nostrilFlare] > 0.6, 'Mad should drive proc_nostrilFlare');
  assert.ok(inf[dict.proc_mouthFrown] > 0.5, 'Mad with attachMouth=true should drive proc_mouthFrown');

  // Test Happy preset with attachMouth: false -> brows, cheeks & nostrils stay active while mouth clears
  const happy = MOOD_PRESETS.find((p) => p.id === 'happy')!;
  const happyBrowsOnly = { ...happy.face, attachMouth: false };
  for (let i = 0; i < 55; i++) {
    ctrl.update(1 / 60, null, happyBrowsOnly);
  }
  assert.ok(inf[dict.proc_cheekPuff] > 0.15, 'Cheek puff should remain active when mouth is detached');
  assert.ok(inf[dict.proc_mouthSmile] < 0.03, 'proc_mouthSmile should clear to ~0 when attachMouth is false');
  assert.ok(inf[dict.proc_mouthFrown] < 0.03, 'proc_mouthFrown should clear to ~0 when attachMouth is false');

  // Test wide-eyed (Surprised) vs closed upper eyelid angle
  const upperLidL = root.getObjectByName('Eye_L_UpperLid')!;
  const surprised = MOOD_PRESETS.find((p) => p.id === 'surprised')!;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, surprised.face);
  }
  const wideLidAngle = upperLidL.rotation.x;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, eyeOpen: 0 });
  }
  const closedLidAngle = upperLidL.rotation.x;
  assert.ok(wideLidAngle < -1.05, `Wide-eyed should raise upper lid beyond normal (got ${wideLidAngle})`);
  assert.ok(closedLidAngle > -0.05, `Closed eyes should close upper lid (got ${closedLidAngle})`);

  ctrl.dispose();
});

test('ProceduralFaceRigController separates Top Teeth, Bottom Teeth, Tongue anchors and supports Buck Teeth style presets', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  // Independently position & scale Top Teeth, Bottom Teeth, and Tongue (e.g., for an odd horse muzzle)
  settings.upperTeeth = { position: [0.004, 0.105, 0.14], scale: [0.05, 0.035, 0.08] };
  settings.lowerTeeth = { position: [-0.002, 0.05, 0.125], scale: [0.044, 0.03, 0.072] };
  settings.tongue = { position: [0.002, 0.062, 0.105], scale: [0.048, 0.032, 0.095] };
  settings.upperTeethStyle = 'buck';
  settings.lowerTeethStyle = 'none';
  settings.buckTeethSize = 1.45;
  settings.buckTeethTopWidth = 0.75;
  settings.buckTeethBottomWidth = 1.25;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const lowerBone = head.getObjectByName('Lower_Jaw')!;
  const upperTeethGroup = upperBone.getObjectByName('Procedural_Upper_Teeth')!;
  const lowerTeethGroup = lowerBone.getObjectByName('Procedural_Lower_Teeth')!;
  const tongueMesh = lowerBone.getObjectByName('Procedural_Tongue')!;

  assert.ok(Math.abs(upperTeethGroup.position.x - 0.004) < 1e-4);
  assert.ok(Math.abs(upperTeethGroup.position.y - (0.105 - 0.125)) < 1e-4);
  assert.ok(Math.abs(lowerTeethGroup.position.z - (0.125 - 0.03)) < 1e-4);
  assert.ok(Math.abs(tongueMesh.position.z - (0.105 - 0.03)) < 1e-4);

  // Buck style creates upper teeth meshes; 'none' leaves lower teeth group empty
  assert.ok(upperTeethGroup.children.length > 0, 'Buck style should spawn upper teeth meshes');
  assert.equal(lowerTeethGroup.children.length, 0, 'Style "none" should spawn 0 lower teeth meshes');

  ctrl.dispose();
});

test('ProceduralFaceRigController applies & reads back rotationDeg for eyes, teeth, tongue, and mouth cavity', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028, rotationDeg: [12, 18, -8] };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028, rotationDeg: [12, -18, 8] };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = {
    position: [0, 0.065, 0.095],
    scale: [0.06, 0.04, 0.065],
    rotationDeg: [15, 0, 0],
  };
  settings.upperTeeth = {
    position: [0, 0.1, 0.13],
    scale: [0.05, 0.035, 0.07],
    rotationDeg: [22, -6, 4],
  };
  settings.lowerTeeth = {
    position: [0, 0.05, 0.12],
    scale: [0.045, 0.03, 0.065],
    rotationDeg: [-14, 5, -3],
  };
  settings.tongue = {
    position: [0, 0.06, 0.1],
    scale: [0.045, 0.03, 0.08],
    rotationDeg: [10, 0, 0],
  };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const eyeGroupL = root.getObjectByName('Procedural_Eye_L')!;
  const cavityGroup = root.getObjectByName('Procedural_Mouth_Cavity')!;
  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const lowerBone = head.getObjectByName('Lower_Jaw')!;
  const upperTeethGroup = upperBone.getObjectByName('Procedural_Upper_Teeth')!;
  const lowerTeethGroup = lowerBone.getObjectByName('Procedural_Lower_Teeth')!;
  const tongueMesh = lowerBone.getObjectByName('Procedural_Tongue')!;

  assert.ok(Math.abs(THREE.MathUtils.radToDeg(eyeGroupL.rotation.x) - 12) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(cavityGroup.rotation.x) - 15) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(upperTeethGroup.rotation.x) - 22) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(lowerTeethGroup.rotation.x) + 14) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(tongueMesh.rotation.x) - 10) < 0.1);

  // Rotate Top Teeth gizmo handle directly and read back settings + verify live mesh sync
  const upperTeethGizmo = ctrl.getGizmoObject('upperTeeth')!;
  upperTeethGizmo.rotation.set(
    THREE.MathUtils.degToRad(30),
    THREE.MathUtils.degToRad(-12),
    THREE.MathUtils.degToRad(6),
    'XYZ'
  );
  const readUpper = ctrl.readSettingsFromGizmoDrag('upperTeeth', true)!;
  assert.deepEqual(readUpper.upperTeeth?.rotationDeg, [30, -12, 6]);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(upperTeethGroup.rotation.x) - 30) < 0.1);

  // Rotate Left Eye gizmo with symmetryX=true -> Eye_R receives mirrored [rx, -ry, -rz]
  const eyeLGizmo = ctrl.getGizmoObject('eyeL')!;
  eyeLGizmo.rotation.set(
    THREE.MathUtils.degToRad(8),
    THREE.MathUtils.degToRad(24),
    THREE.MathUtils.degToRad(-10),
    'XYZ'
  );
  const readEye = ctrl.readSettingsFromGizmoDrag('eyeL', true)!;
  assert.deepEqual(readEye.eyeL.rotationDeg, [8, 24, -10]);
  assert.deepEqual(readEye.eyeR.rotationDeg, [8, -24, 10]);

  // Verify showMouthCavity=false hides the backdrop dome while keeping teeth and tongue
  const noDomeSettings = { ...settings, showMouthCavity: false };
  ctrl.applySettings(noDomeSettings);
  assert.equal(root.getObjectByName('Procedural_Mouth_Cavity'), undefined);
  assert.ok(head.getObjectByName('Procedural_Upper_Teeth'));
  assert.ok(head.getObjectByName('Procedural_Lower_Teeth'));
  assert.ok(head.getObjectByName('Procedural_Tongue'));

  // Verify showWireframe defaults to false (clean view) and toggles wireMesh visibility when enabled
  ctrl.setGuidesVisible(true, 'eyeL');
  const eyeGizmoL = ctrl.getGizmoObject('eyeL')!;
  const getWireMesh = (g: THREE.Object3D) =>
    g.children.find((c) => ((c as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined)?.wireframe);
  assert.equal(getWireMesh(eyeGizmoL)?.visible, false, 'Wireframe globe should be hidden by default');
  ctrl.applySettings({ ...noDomeSettings, showWireframe: true });
  ctrl.setGuidesVisible(true, 'eyeL');
  const eyeGizmoLWithWire = ctrl.getGizmoObject('eyeL')!;
  assert.equal(
    getWireMesh(eyeGizmoLWithWire)?.visible,
    true,
    'Wireframe globe should appear when showWireframe is true'
  );

  ctrl.dispose();
});

test('ProceduralFaceRigController supports flat buck teeth ends and iris/pupil size, color & hide controls', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  // Flat-ended buck teeth + custom red pupil with iris hidden
  settings.upperTeethStyle = 'buck';
  settings.buckTeethSize = 1.4;
  settings.buckTeethFlatness = 1.0;
  settings.showIris = false;
  settings.irisSize = 1.3;
  settings.showPupil = true;
  settings.pupilColor = '#FF0000';
  settings.pupilSize = 0.6;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const upperTeethGroup = upperBone.getObjectByName('Procedural_Upper_Teeth')!;
  assert.ok(upperTeethGroup.children.length >= 3, 'Flat buck teeth should build gum + incisor meshes');

  // Verify eye DataTexture hides iris and colors center pupil pixels pure red
  const eyeBallL = root.getObjectByName('Eye_L_Sphere') as THREE.Mesh;
  const eyeMat = eyeBallL.material as THREE.MeshStandardMaterial;
  const texData = (eyeMat.map as THREE.DataTexture).image.data as Uint8Array;
  let redCount = 0;
  let blueCount = 0;
  for (let i = 0; i < texData.length; i += 4) {
    if (texData[i] > 230 && texData[i + 1] < 30 && texData[i + 2] < 30) redCount++;
    if (texData[i + 2] > 180 && texData[i] < 100) blueCount++;
  }
  assert.ok(redCount > 0, 'Pupil center should render custom red pupilColor');
  assert.equal(blueCount, 0, 'Hiding iris should remove iris color pixels');

  // Also test hiding both iris and pupil -> sclera-only eyeball
  ctrl.applySettings({
    ...settings,
    showIris: false,
    showPupil: false,
  });
  const eyeMatHidden = (root.getObjectByName('Eye_L_Sphere') as THREE.Mesh)
    .material as THREE.MeshStandardMaterial;
  const hiddenData = (eyeMatHidden.map as THREE.DataTexture).image.data as Uint8Array;
  for (let i = 0; i < hiddenData.length; i += 4) {
    assert.ok(hiddenData[i] >= 240 && hiddenData[i + 1] >= 240 && hiddenData[i + 2] >= 235);
  }

  ctrl.dispose();
});
