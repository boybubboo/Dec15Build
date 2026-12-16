import assert from 'node:assert/strict';
import test from 'node:test';
import type { CustomAssetMeta } from '../../types/maker';
import { createDefaultProceduralFaceRigSettings } from '../../three/facialRig/proceduralFaceRig';
import {
  buildCharacterArchive,
  characterToGlbFilename,
  characterToZipFilename,
  parseCharacterArchiveZip,
} from './makerArchive';

test('buildCharacterArchive & parseCharacterArchiveZip round-trip character metadata, face rig, and GLB binary', async () => {
  const faceRig = createDefaultProceduralFaceRigSettings();
  faceRig.enabled = true;
  faceRig.showEyes = true;
  faceRig.showEyeballs = true;
  faceRig.upperTeethStyle = 'fangs';
  faceRig.fangSharpness = 0.85;
  faceRig.fangSize = 1.4;
  faceRig.buckTeethFlatness = 1;
  faceRig.showIris = false;
  faceRig.pupilColor = '#DC2626';
  faceRig.pupilSize = 0.56;
  faceRig.tongueStyle = 'curved';
  faceRig.tongueTipThickness = 1.6;
  faceRig.tongueWidth = 1.35;
  faceRig.eyeSocketSize = 1.42;
  faceRig.eyeSocketClampToSkin = true;
  faceRig.eyeSocketFillL = {
    offset: [0.1, -0.05, -0.18],
    scale: [1.1, 0.95, 0.4],
    rotationDeg: [4, -8, 2],
  };
  faceRig.eyeSocketFillR = {
    offset: [-0.1, -0.05, -0.18],
    scale: [1.1, 0.95, 0.4],
    rotationDeg: [4, 8, -2],
  };
  faceRig.savedClosedMouthPose = {
    restMouthClose: 0.95,
    jawCloseMaxDeg: 28,
    jawCloseLift: 0.7,
    mouthCloseFront: 1.25,
    mouthCloseSides: 1.6,
    mouthCloseTuck: 0.55,
    mouthCloseReach: 1.5,
    mouthCloseBalance: 0.25,
    upperTeethCloseSlide: 0.45,
    upperTeethCloseDepth: 0.3,
  };

  const meta: CustomAssetMeta = {
    id: 'asset_donkey_test',
    name: 'Donkey Buddy',
    category: 'character',
    fileName: 'donkey-buddy.glb',
    byteSize: 16,
    hasSkeleton: true,
    boneNames: ['Hips', 'Spine', 'mixamorigHead'],
    animationClips: ['idle', 'walk'],
    clipMap: {},
    groundOffset: 0,
    defaultScale: 1,
    animSpeed: 1,
    createdAt: '2026-12-15T00:00:00.000Z',
    rigSettings: {
      mode: 'procedural',
      boneMap: { head: 'mixamorigHead' },
      limbSwingAxis: 'auto',
      armRelaxAngle: 0,
      armSpreadAngle: 0,
      idleArmSpreadAngle: 0,
      mirrorArmRelax: true,
      mirrorLimbSwing: true,
      motionStrength: 1,
      headMotion: 1,
      facingOffsetDeg: 0,
      proceduralFaceRig: faceRig,
    },
  };

  const rawBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 16, 0, 0, 0, 1, 2, 3, 4]);
  const glbBuffer = rawBytes.buffer.slice(0);

  assert.equal(characterToZipFilename('Donkey Buddy!'), 'donkey-buddy.character.zip');
  assert.equal(characterToGlbFilename('Donkey Buddy!'), 'donkey-buddy.glb');

  const packed = await buildCharacterArchive(meta, glbBuffer);
  assert.equal(packed.filename, 'donkey-buddy.character.zip');
  assert.equal(packed.glbFilename, 'donkey-buddy.glb');
  assert.ok(packed.zipBytes > 0);

  const zipBytes = await packed.blob.arrayBuffer();
  const unpacked = await parseCharacterArchiveZip(zipBytes);

  assert.equal(unpacked.meta.id, 'asset_donkey_test');
  assert.equal(unpacked.meta.name, 'Donkey Buddy');
  const restoredFace = unpacked.meta.rigSettings?.proceduralFaceRig;
  assert.ok(restoredFace);
  assert.equal(restoredFace.enabled, true);
  assert.equal(restoredFace.showEyes, true);
  assert.equal(restoredFace.showEyeballs, true);
  assert.equal(restoredFace.upperTeethStyle, 'fangs');
  assert.equal(restoredFace.fangSharpness, 0.85);
  assert.equal(restoredFace.fangSize, 1.4);
  assert.equal(restoredFace.buckTeethFlatness, 1);
  assert.equal(restoredFace.showIris, false);
  assert.equal(restoredFace.pupilColor, '#DC2626');
  assert.equal(restoredFace.tongueStyle, 'curved');
  assert.equal(restoredFace.tongueTipThickness, 1.6);
  assert.equal(restoredFace.tongueWidth, 1.35);
  assert.equal(restoredFace.eyeSocketSize, 1.42);
  assert.equal(restoredFace.eyeSocketClampToSkin, true);
  assert.deepEqual(restoredFace.eyeSocketFillL, faceRig.eyeSocketFillL);
  assert.deepEqual(restoredFace.eyeSocketFillR, faceRig.eyeSocketFillR);
  assert.deepEqual(restoredFace.savedClosedMouthPose, faceRig.savedClosedMouthPose);

  const extractedBytes = new Uint8Array(unpacked.buffer);
  assert.deepEqual(Array.from(extractedBytes), Array.from(rawBytes));
});
