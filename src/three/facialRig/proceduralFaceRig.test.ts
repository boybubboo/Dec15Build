import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  ProceduralFaceRigController,
  createDefaultProceduralFaceRigSettings,
  estimateDefaultProceduralFaceRig,
} from './proceduralFaceRig';
import { DEFAULT_FACE } from '../animation/voiceDirector';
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
