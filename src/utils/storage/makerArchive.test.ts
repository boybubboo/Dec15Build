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
  faceRig.upperTeethStyle = 'buck';
  faceRig.buckTeethFlatness = 1;
  faceRig.showIris = false;
  faceRig.pupilColor = '#DC2626';
  faceRig.pupilSize = 0.56;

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
  assert.equal(unpacked.meta.rigSettings?.proceduralFaceRig?.upperTeethStyle, 'buck');
  assert.equal(unpacked.meta.rigSettings?.proceduralFaceRig?.buckTeethFlatness, 1);
  assert.equal(unpacked.meta.rigSettings?.proceduralFaceRig?.showIris, false);
  assert.equal(unpacked.meta.rigSettings?.proceduralFaceRig?.pupilColor, '#DC2626');

  const extractedBytes = new Uint8Array(unpacked.buffer);
  assert.deepEqual(Array.from(extractedBytes), Array.from(rawBytes));
});
