import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { StorySpringBoneChain } from '../../../types/maker';
import {
  applySpringBoneChainPatch,
  cloneSpringBoneChains,
  createSpringBoneChainFromStroke,
  evaluateSpringFalloff,
  resampleSpringPolyline,
  resetSpringBoneChainPose,
  resolveAnchorBoneBinding,
  SpringBoneRuntime,
  suggestSpringChainName,
  updateSpringBoneChainJoint,
} from './SpringBoneManager';
import { sampleVolumeMidpointOnMesh } from './SpringBoneDrawer';

test('resampleSpringPolyline produces N+1 evenly spaced joints preserving endpoints', () => {
  const raw: [number, number, number][] = [
    [0, 1, 0],
    [0, 1, -0.5],
    [0, 0.8, -1.0],
  ];
  const resampled4 = resampleSpringPolyline(raw, 4);
  assert.equal(resampled4.length, 5);
  assert.deepEqual(resampled4[0], [0, 1, 0]);
  assert.deepEqual(resampled4[4], [0, 0.8, -1]);

  // Dynamic resampling from 4 -> 8 -> 3 segments preserves start/end and smooth shape
  const resampled8 = resampleSpringPolyline(resampled4, 8);
  assert.equal(resampled8.length, 9);
  assert.deepEqual(resampled8[0], [0, 1, 0]);
  assert.deepEqual(resampled8[8], [0, 0.8, -1]);

  const resampled3 = resampleSpringPolyline(resampled8, 3);
  assert.equal(resampled3.length, 4);
  assert.deepEqual(resampled3[0], [0, 1, 0]);
  assert.deepEqual(resampled3[3], [0, 0.8, -1]);
});

test('evaluateSpringFalloff is firm at root and progressively softer toward tip', () => {
  for (const curve of ['linear', 'easeIn', 'tipWhip'] as const) {
    const atRoot = evaluateSpringFalloff(0, curve);
    const atMid = evaluateSpringFalloff(0.5, curve);
    const atTip = evaluateSpringFalloff(1, curve);
    assert.equal(atRoot, 1);
    assert.ok(atRoot > atMid && atMid > atTip, `Expected strict decay for ${curve}`);
    assert.ok(atTip > 0 && atTip < 0.3, `Expected soft tip for ${curve}, got ${atTip}`);
  }
});

test('sampleVolumeMidpointOnMesh auto-centers inside mesh volume and falls back on miss', () => {
  const boxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.4, 0.4),
    new THREE.MeshBasicMaterial()
  );
  boxMesh.position.set(0, 1, 0);
  boxMesh.updateMatrixWorld(true);

  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(0, 1, 3),
    new THREE.Vector3(0, 0, -1)
  );
  const hit = sampleVolumeMidpointOnMesh(raycaster, [boxMesh], null);
  assert.ok(hit);
  assert.equal(hit.hitMesh, true);
  // Box spans z = [-0.2, +0.2] -> volume midpoint must be z ≈ 0
  assert.ok(Math.abs(hit.point.z) < 0.005, `Expected z ≈ 0, got ${hit.point.z}`);

  // Miss ray should project onto fallback plane
  const missRay = new THREE.Raycaster(
    new THREE.Vector3(2, 1, 3),
    new THREE.Vector3(0, 0, -1)
  );
  const fallbackPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const missHit = sampleVolumeMidpointOnMesh(missRay, [boxMesh], fallbackPlane);
  assert.ok(missHit);
  assert.equal(missHit.hitMesh, false);
  assert.ok(Math.abs(missHit.point.x - 2) < 1e-4 && Math.abs(missHit.point.z) < 1e-4);
});

test('SpringBoneRuntime tracks anchor bone, preserves bone lengths, deforms vertices, and restores cleanly', () => {
  const charGroup = new THREE.Group();
  const tailBone = new THREE.Bone();
  tailBone.name = 'Tail_Root';
  tailBone.position.set(0, 1.0, -0.3);
  charGroup.add(tailBone);

  const tailGeom = new THREE.CylinderGeometry(0.08, 0.05, 0.8, 8, 8);
  tailGeom.rotateX(Math.PI / 2);
  const tailMesh = new THREE.Mesh(tailGeom, new THREE.MeshBasicMaterial());
  tailMesh.position.set(0, 1.0, -0.7);
  charGroup.add(tailMesh);
  charGroup.updateMatrixWorld(true);

  const restPosSnapshot = new Float32Array(
    (tailGeom.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
  );

  const rootWorld = new THREE.Vector3(0, 1.0, -0.3);
  const anchorBinding = resolveAnchorBoneBinding(charGroup, rootWorld);
  assert.equal(anchorBinding.anchorBoneName, 'Tail_Root');
  assert.equal(suggestSpringChainName(anchorBinding.anchorBoneName, []), 'Tail_Chain');

  const chain: StorySpringBoneChain = {
    id: 'tail_1',
    name: 'Tail_Chain',
    visible: true,
    segments: 4,
    jointsLocal: [
      [0, 1.0, -0.3],
      [0, 1.0, -0.5],
      [0, 1.0, -0.7],
      [0, 1.0, -0.9],
      [0, 1.0, -1.1],
    ],
    anchorBoneName: anchorBinding.anchorBoneName,
    anchorRestLocalMat: anchorBinding.anchorRestLocalMat,
    influenceRadius: 0.35,
    stiffness: 0.32,
    damping: 0.25,
    gravity: 0.45,
    windDrag: 0.2,
    falloffCurve: 'tipWhip',
  };

  const runtime = new SpringBoneRuntime();
  // Initialize at rest
  runtime.step([chain], charGroup, 0.016, false);

  // Animate anchor bone sideways & simulate with an extreme lag spike dt (should clamp safely)
  for (let f = 0; f < 15; f++) {
    tailBone.position.x = Math.sin(f * 0.35) * 0.35;
    runtime.step([chain], charGroup, f === 5 ? 2.5 : 0.016, true);
  }

  const simWorld = runtime.getSimulatedWorldPositions(chain.id);
  const restWorld = runtime.getRestWorldPositions(chain.id);
  assert.ok(simWorld && restWorld);

  // Root must remain pinned to animated rest root
  assert.ok(simWorld[0].distanceTo(restWorld[0]) < 1e-4);

  // Segment lengths must stay preserved (~0.2 each) with zero explosion/NaN
  for (let i = 1; i < simWorld.length; i++) {
    assert.ok(Number.isFinite(simWorld[i].x) && Number.isFinite(simWorld[i].y));
    const len = simWorld[i].distanceTo(simWorld[i - 1]);
    assert.ok(Math.abs(len - 0.2) < 0.01, `Expected segment ${i} length ≈ 0.2, got ${len}`);
  }

  // Tip should show visible secondary lag/gravity displacement
  const tipDisp = simWorld[4].distanceTo(restWorld[4]);
  assert.ok(tipDisp > 0.015, `Expected visible tip follow-through displacement, got ${tipDisp}`);

  // Vertices on the mesh should have been deformed
  const livePos = (tailGeom.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
  let maxVertDelta = 0;
  for (let i = 0; i < livePos.length; i++) {
    maxVertDelta = Math.max(maxVertDelta, Math.abs(livePos[i] - restPosSnapshot[i]));
  }
  assert.ok(maxVertDelta > 0.005, `Expected mesh vertices to deform, maxDelta=${maxVertDelta}`);

  // Pause / reset must restore exact rest mesh positions cleanly
  runtime.step([chain], charGroup, 0.016, false);
  for (let i = 0; i < livePos.length; i++) {
    assert.ok(Math.abs(livePos[i] - restPosSnapshot[i]) < 1e-6);
  }
});

test('Asset Vault spring bone helpers create, tweak, resample, reset, and deep-clone independently for Story import', () => {
  const created = createSpringBoneChainFromStroke(
    [],
    [
      [0, 1.0, -0.2],
      [0, 0.95, -0.45],
      [0, 0.85, -0.7],
      [0, 0.7, -0.95],
      [0, 0.5, -1.2],
    ],
    { anchorBoneName: 'Ear_L_Bone', anchorRestLocalMat: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    () => 'spring_test_1'
  );
  assert.equal(created.id, 'spring_test_1');
  assert.equal(created.name, 'Ear_L');
  assert.equal(created.segments, 4);
  assert.equal(created.initialJointsLocal?.length, 5);

  const tweaked = updateSpringBoneChainJoint(created, 4, [0.25, 0.65, -1.3]);
  assert.deepEqual(tweaked.jointsLocal[4], [0.25, 0.65, -1.3]);

  const resampled = applySpringBoneChainPatch(tweaked, { segments: 6 });
  assert.equal(resampled.segments, 6);
  assert.equal(resampled.jointsLocal.length, 7);

  const reset = resetSpringBoneChainPose(resampled);
  assert.equal(reset.jointsLocal.length, 7);
  assert.deepEqual(reset.jointsLocal[6], [0, 0.5, -1.2]);

  const cloned = cloneSpringBoneChains([reset]);
  assert.equal(cloned.length, 1);
  cloned[0].jointsLocal[0][0] = 99;
  assert.equal(reset.jointsLocal[0][0], 0);
});
