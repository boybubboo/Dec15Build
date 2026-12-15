import * as THREE from 'three';
import type {
  FaceAnchorId,
  FaceRigTestPose,
  ProceduralFaceRigSettings,
  RigBoneRole,
} from '../../types/motion';
import type { SpeechVisemeFrame } from '../../utils/audio/gibberishSpeech';
import type { FaceParams } from '../animation/voiceDirector';

export interface ProceduralFaceRigStats {
  headBoneName: string | null;
  upperJawBoneInjected: boolean;
  lowerJawBoneInjected: boolean;
  upperJawVertexCount: number;
  lowerJawVertexCount: number;
  totalHeadVertexCount: number;
  skinnedMeshCount: number;
  eyesSpawned: boolean;
  mouthInternalsSpawned: boolean;
}

export interface FaceAnchorVisualMeta {
  id: FaceAnchorId;
  label: string;
  shortLabel: string;
  color: string;
  hint: string;
  isScalableRadius: boolean;
}

export const FACE_ANCHOR_META: FaceAnchorVisualMeta[] = [
  {
    id: 'eyeL',
    label: 'Left Eye Socket (Eye_L)',
    shortLabel: 'Eye_L',
    color: '#22D3EE',
    hint: 'Position & radius of left procedural eyeball + eyelids',
    isScalableRadius: true,
  },
  {
    id: 'eyeR',
    label: 'Right Eye Socket (Eye_R)',
    shortLabel: 'Eye_R',
    color: '#38BDF8',
    hint: 'Position & radius of right procedural eyeball + eyelids',
    isScalableRadius: true,
  },
  {
    id: 'upperJawPivot',
    label: 'Upper Jaw Pivot',
    shortLabel: 'Upper Jaw',
    color: '#F59E0B',
    hint: 'Hinge under nose/cheekbones + vertex influence sphere for subtle upper lift',
    isScalableRadius: true,
  },
  {
    id: 'lowerJawPivot',
    label: 'Lower Jaw Pivot',
    shortLabel: 'Lower Jaw',
    color: '#FB7185',
    hint: 'Hinge near ear/jawline + vertex influence sphere for primary jaw open/close',
    isScalableRadius: true,
  },
  {
    id: 'mouthCavity',
    label: 'Mouth Cavity Center',
    shortLabel: 'Mouth Cavity',
    color: '#34D399',
    hint: 'Position & 3D scale for dark inner mouth dome, teeth arches, and tongue',
    isScalableRadius: false,
  },
];

export const DEFAULT_FACE_RIG_TEST_POSE: FaceRigTestPose = {
  active: false,
  lowerJawOpen: 0,
  upperJawLift: 0,
  eyeOpen: 1,
  eyeYaw: 0,
  eyePitch: 0,
  tongueTip: 0,
  tongueLift: 0,
  tongueOut: 0,
  talkWave: false,
  blinkNonce: 0,
};

export function createDefaultProceduralFaceRigSettings(): ProceduralFaceRigSettings {
  return {
    enabled: false,
    symmetryX: true,
    eyeL: { position: [0.055, 0.085, 0.09], radius: 0.026 },
    eyeR: { position: [-0.055, 0.085, 0.09], radius: 0.026 },
    upperJawPivot: { position: [0, 0.02, 0.045], radius: 0.09 },
    lowerJawPivot: { position: [0, -0.01, 0.015], radius: 0.115 },
    mouthCavity: { position: [0, -0.012, 0.082], scale: [0.075, 0.048, 0.068] },
    showEyes: true,
    showMouthInternals: true,
    enableJawSkinning: true,
    irisColor: '#4A7BD0',
    pupilSize: 0.42,
    eyelidColor: '#C58B65',
    gazeMode: 'camera',
    autoBlink: true,
    lowerJawMaxDeg: 28,
    upperJawMaxDeg: 8,
  };
}

export function cloneProceduralFaceRigSettings(
  src?: ProceduralFaceRigSettings | null
): ProceduralFaceRigSettings | undefined {
  if (!src) return undefined;
  return {
    ...src,
    eyeL: { position: [...src.eyeL.position] as [number, number, number], radius: src.eyeL.radius },
    eyeR: { position: [...src.eyeR.position] as [number, number, number], radius: src.eyeR.radius },
    upperJawPivot: {
      position: [...src.upperJawPivot.position] as [number, number, number],
      radius: src.upperJawPivot.radius,
    },
    lowerJawPivot: {
      position: [...src.lowerJawPivot.position] as [number, number, number],
      radius: src.lowerJawPivot.radius,
    },
    mouthCavity: {
      position: [...src.mouthCavity.position] as [number, number, number],
      scale: [...src.mouthCavity.scale] as [number, number, number],
    },
  };
}

interface OriginalSkinnedBackup {
  geometry: THREE.BufferGeometry;
  skeleton: THREE.Skeleton;
  bindMatrix: THREE.Matrix4;
}

interface EyeAssemblyHandle {
  side: 'L' | 'R';
  anchorGroup: THREE.Group;
  eyeball: THREE.Mesh;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
}

interface TongueMeshHandle {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  restPositions: Float32Array;
  uCoords: Float32Array;
  vCoords: Float32Array;
  lengthSpan: number;
  widthSpan: number;
  heightSpan: number;
  lastSig: string;
}

interface AnchorGizmoHandle {
  id: FaceAnchorId;
  root: THREE.Group;
  coreMesh: THREE.Mesh;
  wireMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

// Reusable scratch math objects (zero allocations in per-frame update)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vHeadPos = new THREE.Vector3();
const _vHeadScale = new THREE.Vector3();
const _vCharScale = new THREE.Vector3();
const _qHeadWorld = new THREE.Quaternion();
const _qHeadWorldInv = new THREE.Quaternion();
const _qCharWorld = new THREE.Quaternion();
const _qAnchorWorld = new THREE.Quaternion();
const _qAnchorWorldInv = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _mAnchorWorldInv = new THREE.Matrix4();
const _mMeshToAnchor = new THREE.Matrix4();
const _mHeadWorldInv = new THREE.Matrix4();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-6) return x < edge0 ? 0 : 1;
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (abLenSq > 1e-8) {
    t = THREE.MathUtils.clamp(
      ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq,
      0,
      1
    );
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

export function findHeadBoneNode(
  modelRoot: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
): THREE.Bone | null {
  let mapped: THREE.Bone | null = null;
  let fallback: THREE.Bone | null = null;
  let secondary: THREE.Bone | null = null;
  const wanted = boneMap?.head?.toLowerCase();

  modelRoot.traverse((obj) => {
    const b = obj as THREE.Bone;
    if (!b.isBone) return;
    const low = b.name.toLowerCase();
    if (wanted && low === wanted) {
      mapped = b;
      return;
    }
    if (
      !fallback &&
      /(?:^|[_\s.:-])head(?:$|[_\s.:-]|\d)/.test(low) &&
      !/(end|top|nub|tip|eye|jaw|ear|hair|hat|helmet|brow|mouth|neck)/.test(low)
    ) {
      fallback = b;
    } else if (
      !secondary &&
      low.includes('head') &&
      !/(end|top|nub|tip|eye|jaw|ear|hair|hat|helmet)/.test(low)
    ) {
      secondary = b;
    }
  });
  return mapped ?? fallback ?? secondary;
}

function collectHeadSkinnedMeshes(
  modelRoot: THREE.Object3D,
  headBone: THREE.Bone
): THREE.SkinnedMesh[] {
  const meshes: THREE.SkinnedMesh[] = [];
  modelRoot.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.skeleton || !sm.geometry) return;
    if (sm.userData._isProceduralFaceMesh) return;
    const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup | undefined;
    const bones = orig ? orig.skeleton.bones : sm.skeleton.bones;
    if (bones.includes(headBone)) {
      meshes.push(sm);
    }
  });
  return meshes;
}

function isDescendantOf(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

function computeAnchorRootTransform(
  headBone: THREE.Bone,
  charRoot: THREE.Object3D
): {
  localQuat: THREE.Quaternion;
  localScale: number;
  worldMatrix: THREE.Matrix4;
  worldMatrixInv: THREE.Matrix4;
} {
  charRoot.updateWorldMatrix(true, true);
  headBone.getWorldPosition(_vHeadPos);
  headBone.getWorldQuaternion(_qHeadWorld);
  headBone.getWorldScale(_vHeadScale);
  charRoot.getWorldQuaternion(_qCharWorld);
  charRoot.getWorldScale(_vCharScale);

  _qHeadWorldInv.copy(_qHeadWorld).invert();
  const localQuat = _qHeadWorldInv.clone().multiply(_qCharWorld);
  const headAvgScale = Math.max(1e-5, (Math.abs(_vHeadScale.x) + Math.abs(_vHeadScale.y) + Math.abs(_vHeadScale.z)) / 3);
  const charAvgScale = Math.max(1e-5, (Math.abs(_vCharScale.x) + Math.abs(_vCharScale.y) + Math.abs(_vCharScale.z)) / 3);
  const localScale = charAvgScale / headAvgScale;

  const worldMatrix = new THREE.Matrix4().compose(
    _vHeadPos.clone(),
    _qCharWorld.clone(),
    new THREE.Vector3(charAvgScale, charAvgScale, charAvgScale)
  );
  const worldMatrixInv = worldMatrix.clone().invert();
  return { localQuat, localScale, worldMatrix, worldMatrixInv };
}

/**
 * Analyzes vertices weighted to the Head bone and estimates natural starting
 * placements for Eye_L, Eye_R, Upper_Jaw_Pivot, Lower_Jaw_Pivot, and Mouth_Cavity_Center.
 */
export function estimateDefaultProceduralFaceRig(
  modelRoot: THREE.Object3D,
  charRoot: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
): ProceduralFaceRigSettings {
  const base = createDefaultProceduralFaceRigSettings();
  const headBone = findHeadBoneNode(modelRoot, boneMap);
  if (!headBone) return base;

  const { worldMatrixInv } = computeAnchorRootTransform(headBone, charRoot);
  const skinnedMeshes = collectHeadSkinnedMeshes(modelRoot, headBone);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;

  for (const sm of skinnedMeshes) {
    const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup | undefined;
    const geom = orig ? orig.geometry : sm.geometry;
    const bones = orig ? orig.skeleton.bones : sm.skeleton.bones;
    const headIndices = new Set<number>();
    bones.forEach((b, idx) => {
      if (b === headBone || (isDescendantOf(b, headBone) && b.name !== 'Upper_Jaw' && b.name !== 'Lower_Jaw')) {
        headIndices.add(idx);
      }
    });
    const pos = geom.attributes.position;
    const sIdx = geom.attributes.skinIndex;
    const sWt = geom.attributes.skinWeight;
    if (!pos || !sIdx || !sWt) continue;

    sm.updateWorldMatrix(true, false);
    _mMeshToAnchor.copy(worldMatrixInv).multiply(sm.matrixWorld);

    for (let i = 0; i < pos.count; i++) {
      let hw = 0;
      if (headIndices.has(sIdx.getX(i))) hw += sWt.getX(i);
      if (headIndices.has(sIdx.getY(i))) hw += sWt.getY(i);
      if (headIndices.has(sIdx.getZ(i))) hw += sWt.getZ(i);
      if (headIndices.has(sIdx.getW(i))) hw += sWt.getW(i);
      if (hw < 0.3) continue;

      _vA.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(_mMeshToAnchor);
      if (_vA.x < minX) minX = _vA.x;
      if (_vA.x > maxX) maxX = _vA.x;
      if (_vA.y < minY) minY = _vA.y;
      if (_vA.y > maxY) maxY = _vA.y;
      if (_vA.z < minZ) minZ = _vA.z;
      if (_vA.z > maxZ) maxZ = _vA.z;
      count++;
    }
  }

  if (count < 8 || !Number.isFinite(minX)) {
    return base;
  }

  const w = Math.max(0.06, maxX - minX);
  const h = Math.max(0.06, maxY - minY);
  const d = Math.max(0.06, maxZ - minZ);
  // Detect protruding snout / muzzle (e.g. horse, donkey, wolf, dragon) vs flatter humanoid face
  const snoutRatio = maxZ / Math.max(0.05, w);
  const hasSnout = snoutRatio > 0.68;

  const round3 = (n: number) => Math.round(n * 1000) / 1000;

  const eyeX = round3(THREE.MathUtils.clamp(w * (hasSnout ? 0.22 : 0.23), 0.015, 0.14));
  const eyeY = round3(minY + h * (hasSnout ? 0.54 : 0.56));
  const eyeZ = round3(minZ + d * (hasSnout ? 0.55 : 0.84));
  const eyeR = round3(THREE.MathUtils.clamp(w * 0.125, 0.012, 0.085));

  const mouthY = round3(minY + h * (hasSnout ? 0.27 : 0.25));
  const mouthZ = round3(maxZ - d * (hasSnout ? 0.16 : 0.13));

  const upperJawY = round3(mouthY + h * 0.10);
  const upperJawZ = round3(mouthZ - d * (hasSnout ? 0.24 : 0.18));
  const upperJawR = round3(THREE.MathUtils.clamp(Math.max(w * 0.42, d * 0.30), 0.04, 0.30));

  const lowerJawY = round3(mouthY - h * 0.02);
  const lowerJawZ = round3(mouthZ - d * (hasSnout ? 0.36 : 0.30));
  const lowerJawR = round3(THREE.MathUtils.clamp(Math.max(w * 0.48, d * 0.38), 0.05, 0.36));

  const cavScaleX = round3(THREE.MathUtils.clamp(w * 0.36, 0.025, 0.22));
  const cavScaleY = round3(THREE.MathUtils.clamp(h * 0.21, 0.018, 0.16));
  const cavScaleZ = round3(THREE.MathUtils.clamp(d * (hasSnout ? 0.28 : 0.24), 0.025, 0.22));

  return {
    ...base,
    eyeL: { position: [eyeX, eyeY, eyeZ], radius: eyeR },
    eyeR: { position: [-eyeX, eyeY, eyeZ], radius: eyeR },
    upperJawPivot: { position: [0, upperJawY, upperJawZ], radius: upperJawR },
    lowerJawPivot: { position: [0, lowerJawY, lowerJawZ], radius: lowerJawR },
    mouthCavity: {
      position: [0, mouthY, round3(mouthZ - cavScaleZ * 0.25)],
      scale: [cavScaleX, cavScaleY, cavScaleZ],
    },
  };
}

/**
 * Creates a crisp procedural iris + pupil + sclera equirectangular texture.
 * Centered at (u=0.5, v=0.5), which sits directly on +Z after rotateY(-PI/2) on SphereGeometry.
 */
function createProceduralEyeTexture(irisColorHex: string, pupilSize: number): THREE.Texture {
  const clampedPupil = THREE.MathUtils.clamp(pupilSize, 0.18, 0.65);

  if (typeof document === 'undefined') {
    // Headless Node test environment fallback (DataTexture)
    const size = 16;
    const data = new Uint8Array(size * size * 4);
    const iris = new THREE.Color(irisColorHex);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const dist = Math.hypot(dx * 2, dy);
        const idx = (y * size + x) * 4;
        if (dist < 0.14 * clampedPupil) {
          data[idx] = 10;
          data[idx + 1] = 10;
          data[idx + 2] = 14;
          data[idx + 3] = 255;
        } else if (dist < 0.16) {
          data[idx] = Math.round(iris.r * 255);
          data[idx + 1] = Math.round(iris.g * 255);
          data[idx + 2] = Math.round(iris.b * 255);
          data[idx + 3] = 255;
        } else {
          data[idx] = 247;
          data[idx + 1] = 245;
          data[idx + 2] = 240;
          data[idx + 3] = 255;
        }
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.Texture();
    return fallback;
  }

  // Sclera base with soft organic warmth
  ctx.fillStyle = '#F7F4EE';
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;
  const cy = height * 0.5;
  // Equirectangular aspect is 2:1 so radius in px on equator is equal in X and Y!
  const irisR = height * 0.245;
  const pupilR = irisR * clampedPupil;

  // Soft warm ambient shading around back of sclera
  const scleraGrad = ctx.createRadialGradient(cx, cy, irisR * 0.9, cx, cy, width * 0.45);
  scleraGrad.addColorStop(0, 'rgba(255, 253, 250, 0)');
  scleraGrad.addColorStop(0.65, 'rgba(232, 214, 206, 0.18)');
  scleraGrad.addColorStop(1, 'rgba(196, 152, 148, 0.42)');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, width, height);

  // Dark limbal ring
  const baseColor = new THREE.Color(irisColorHex);
  const darkLimbal = baseColor.clone().multiplyScalar(0.28);
  const brightMid = baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.26);
  const innerRing = baseColor.clone().lerp(new THREE.Color('#FFE8B0'), 0.22);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.06, 0, Math.PI * 2);
  ctx.fillStyle = `#${darkLimbal.getHexString()}`;
  ctx.fill();

  // Main iris radial gradient
  const irisGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.9, cx, cy, irisR);
  irisGrad.addColorStop(0, `#${innerRing.getHexString()}`);
  irisGrad.addColorStop(0.35, `#${brightMid.getHexString()}`);
  irisGrad.addColorStop(0.78, `#${baseColor.getHexString()}`);
  irisGrad.addColorStop(1, `#${darkLimbal.getHexString()}`);
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Radial iris fibers for rich stylized depth
  ctx.clip();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const alpha = 0.08 + (i % 3) * 0.045;
    ctx.strokeStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 0.85})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * pupilR * 0.95, cy + Math.sin(a) * pupilR * 0.95);
    ctx.lineTo(cx + Math.cos(a) * irisR * 0.98, cy + Math.sin(a) * irisR * 0.98);
    ctx.stroke();
  }
  ctx.restore();

  // Deep black pupil
  ctx.beginPath();
  ctx.arc(cx, cy, pupilR, 0, Math.PI * 2);
  ctx.fillStyle = '#090A0F';
  ctx.fill();

  // Crisp dual specular catchlights
  ctx.beginPath();
  ctx.arc(cx - irisR * 0.30, cy - irisR * 0.28, irisR * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx + irisR * 0.24, cy + irisR * 0.26, irisR * 0.075, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a stylized curved horseshoe dental arch (gums + individual rounded teeth).
 * Designed in unit cavity space (width ≈ 1, height ≈ 1, depth ≈ 1) centered around mouth cavity.
 */
function buildStylizedTeethArchGroup(
  isUpper: boolean,
  scale: [number, number, number],
  toothMat: THREE.Material,
  gumMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  group.name = isUpper ? 'Procedural_Upper_Teeth' : 'Procedural_Lower_Teeth';
  group.userData._isProceduralFaceMesh = true;

  const [sx, sy, sz] = scale;
  const archW = sx * (isUpper ? 0.84 : 0.76);
  const archD = sz * (isUpper ? 0.68 : 0.62);
  const toothCount = 6;
  const toothH = sy * (isUpper ? 0.30 : 0.26);
  const toothW = (archW * 1.45) / toothCount;
  const toothThick = Math.max(0.004, sz * 0.14);
  const ySign = isUpper ? 1 : -1;

  // Curved gum strip behind tooth roots
  const gumPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = (i / 12) * Math.PI - Math.PI * 0.5; // -PI/2 .. +PI/2
    const x = Math.sin(t) * (archW * 0.52);
    const z = Math.cos(t) * (archD * 0.55) - archD * 0.12;
    gumPts.push(new THREE.Vector3(x, ySign * toothH * 0.65, z));
  }
  const gumCurve = new THREE.CatmullRomCurve3(gumPts);
  const gumGeo = new THREE.TubeGeometry(gumCurve, 18, Math.max(0.003, sy * 0.13), 8, false);
  const gumMesh = new THREE.Mesh(gumGeo, gumMat);
  gumMesh.name = isUpper ? 'UpperGumArch' : 'LowerGumArch';
  gumMesh.userData._isProceduralFaceMesh = true;
  group.add(gumMesh);

  // Stylized rounded teeth distributed along the front horseshoe arc
  const baseToothGeo = new THREE.SphereGeometry(0.5, 10, 8);
  baseToothGeo.scale(1.0, 1.0, 0.72);
  for (let i = 0; i < toothCount; i++) {
    const frac = (i + 0.5) / toothCount; // 0..1
    const angle = (frac - 0.5) * Math.PI * 0.88;
    const isCenter = Math.abs(frac - 0.5) < 0.22;
    const x = Math.sin(angle) * (archW * 0.5);
    const z = Math.cos(angle) * (archD * 0.54) - archD * 0.1;
    const hScale = isCenter ? toothH * 1.12 : toothH * 0.92;
    const wScale = isCenter ? toothW * 0.96 : toothW * 0.84;

    const tooth = new THREE.Mesh(baseToothGeo, toothMat);
    tooth.position.set(x, ySign * (toothH * 0.12), z);
    tooth.rotation.y = angle;
    tooth.scale.set(wScale, hScale, toothThick);
    tooth.userData._isProceduralFaceMesh = true;
    group.add(tooth);
  }

  return group;
}

/**
 * Builds a subdivided curved 3D tongue geometry with stored rest positions & (u, v)
 * coordinates for zero-allocation procedural vertex-wave animation.
 */
function buildProceduralTongue(
  scale: [number, number, number],
  tongueMat: THREE.Material
): TongueMeshHandle {
  const [sx, sy, sz] = scale;
  const segU = 14; // back root (0) -> front tip (1)
  const segV = 10; // left (-1) -> right (+1)
  const rings = segU + 1;
  const cols = segV + 1;

  const lengthSpan = Math.max(0.02, sz * 0.74);
  const widthSpan = Math.max(0.015, sx * 0.56);
  const heightSpan = Math.max(0.008, sy * 0.24);

  // Create top + bottom closed surface by building a flattened tapered tube/lozenge
  const vertCount = rings * cols * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const uCoords = new Float32Array(vertCount);
  const vCoords = new Float32Array(vertCount);
  const indices: number[] = [];

  for (let side = 0; side < 2; side++) {
    const isTop = side === 0;
    const baseOffset = side * rings * cols;
    for (let iu = 0; iu < rings; iu++) {
      const u = iu / segU; // 0 = root (back), 1 = tip (front)
      // Taper width smoothly at back and round off nicely at front tip
      const widthEnv = Math.sin(Math.pow(u, 0.72) * Math.PI * 0.88 + 0.18) * (1 - Math.pow(u, 4) * 0.45);
      // Slight gentle upward arch in the middle, soft taper at tip
      const archY = Math.sin(u * Math.PI) * heightSpan * 0.45;
      const thickEnv = Math.max(0.18, Math.sin(u * Math.PI * 0.92 + 0.12));

      for (let iv = 0; iv < cols; iv++) {
        const vNorm = iv / segV; // 0..1
        const v = vNorm * 2 - 1; // -1..+1
        const idx = baseOffset + iu * cols + iv;

        const x = v * (widthSpan * 0.5) * widthEnv;
        const dome = Math.sqrt(Math.max(0, 1 - v * v));
        // Subtle medial groove along top center of tongue
        const groove = isTop ? -Math.exp(-v * v * 14) * heightSpan * 0.16 * Math.sin(u * Math.PI) : 0;
        const y = archY + (isTop ? 1 : -0.55) * dome * heightSpan * 0.55 * thickEnv + groove;
        const z = (u - 0.52) * lengthSpan;

        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;
        uvs[idx * 2] = vNorm;
        uvs[idx * 2 + 1] = u;
        uCoords[idx] = u;
        vCoords[idx] = v;
      }
    }

    for (let iu = 0; iu < segU; iu++) {
      for (let iv = 0; iv < segV; iv++) {
        const a = baseOffset + iu * cols + iv;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (isTop) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, tongueMat);
  mesh.name = 'Procedural_Tongue';
  mesh.userData._isProceduralFaceMesh = true;

  return {
    mesh,
    geometry,
    restPositions: new Float32Array(positions),
    uCoords,
    vCoords,
    lengthSpan,
    widthSpan,
    heightSpan,
    lastSig: '',
  };
}

export class ProceduralFaceRigController {
  private readonly modelRoot: THREE.Object3D;
  private readonly charRoot: THREE.Object3D;
  private headBone: THREE.Bone | null = null;
  private anchorRoot: THREE.Group | null = null;
  private upperJawBone: THREE.Bone | null = null;
  private lowerJawBone: THREE.Bone | null = null;
  private upperJawRestQuat = new THREE.Quaternion();
  private lowerJawRestQuat = new THREE.Quaternion();

  private eyesGroup: THREE.Group | null = null;
  private eyeAssemblies: EyeAssemblyHandle[] = [];
  private eyeTexture: THREE.Texture | null = null;
  private eyeMaterial: THREE.MeshStandardMaterial | null = null;
  private eyelidMaterial: THREE.MeshStandardMaterial | null = null;

  private mouthCavityGroup: THREE.Group | null = null;
  private upperTeethGroup: THREE.Group | null = null;
  private lowerTeethGroup: THREE.Group | null = null;
  private tongueHandle: TongueMeshHandle | null = null;
  private mouthMaterials: THREE.Material[] = [];

  private gizmosGroup: THREE.Group | null = null;
  private gizmos = new Map<FaceAnchorId, AnchorGizmoHandle>();
  private guidesVisible = false;
  private selectedGizmoId: FaceAnchorId | null = null;

  private modifiedMeshes = new Set<THREE.SkinnedMesh>();
  private settings: ProceduralFaceRigSettings | null = null;
  private boneMap: Partial<Record<RigBoneRole, string>> | undefined;
  private stats: ProceduralFaceRigStats = {
    headBoneName: null,
    upperJawBoneInjected: false,
    lowerJawBoneInjected: false,
    upperJawVertexCount: 0,
    lowerJawVertexCount: 0,
    totalHeadVertexCount: 0,
    skinnedMeshCount: 0,
    eyesSpawned: false,
    mouthInternalsSpawned: false,
  };

  // Runtime smooth animation states
  private elapsed = 0;
  private nextBlinkAt = 2.6;
  private blinkTimer = -1;
  private lastBlinkNonce = 0;
  private smoothLowerJawRad = 0;
  private smoothUpperJawRad = 0;
  private smoothEyeYaw = 0;
  private smoothEyePitch = 0;
  private smoothUpperLidRad = -0.92;
  private smoothLowerLidRad = 0.72;
  private smoothTongueTip = 0;
  private smoothTongueLift = 0;
  private smoothTongueOut = 0;
  private smoothTongueFlatten = 0;
  private smoothSpeechEnergy = 0;

  private cameraWorldPos = new THREE.Vector3(0, 1.5, 2.2);
  private hasCameraWorldPos = false;
  private explicitGazeTargetWorld: THREE.Vector3 | null = null;
  private testPose: FaceRigTestPose | null = null;

  constructor(modelRoot: THREE.Object3D, charRoot: THREE.Object3D) {
    this.modelRoot = modelRoot;
    this.charRoot = charRoot;
  }

  public isEnabled(): boolean {
    return Boolean(this.settings?.enabled && this.headBone);
  }

  public getSettings(): ProceduralFaceRigSettings | null {
    return this.settings;
  }

  public getStats(): ProceduralFaceRigStats {
    return { ...this.stats };
  }

  public getHeadBone(): THREE.Bone | null {
    return this.headBone;
  }

  public getUpperJawBone(): THREE.Bone | null {
    return this.upperJawBone;
  }

  public getLowerJawBone(): THREE.Bone | null {
    return this.lowerJawBone;
  }

  public setCameraWorldPosition(pos: THREE.Vector3) {
    this.cameraWorldPos.copy(pos);
    this.hasCameraWorldPos = true;
  }

  public setGazeTargetWorld(pos: THREE.Vector3 | null) {
    if (!pos) {
      this.explicitGazeTargetWorld = null;
    } else {
      if (!this.explicitGazeTargetWorld) this.explicitGazeTargetWorld = new THREE.Vector3();
      this.explicitGazeTargetWorld.copy(pos);
    }
  }

  public setTestPose(pose: FaceRigTestPose | null) {
    this.testPose = pose ? { ...pose } : null;
    if (pose?.blinkNonce && pose.blinkNonce !== this.lastBlinkNonce) {
      this.lastBlinkNonce = pose.blinkNonce;
      this.blinkTimer = 0;
    }
  }

  public triggerBlink() {
    this.blinkTimer = 0;
  }

  /**
   * Rebuilds/updates procedural bones, vertex skinning, eyes, eyelids, mouth cavity,
   * teeth, tongue, and interactive Face Setup gizmos cleanly at rest pose.
   */
  public applySettings(
    next: ProceduralFaceRigSettings | undefined,
    boneMap?: Partial<Record<RigBoneRole, string>>
  ) {
    this.boneMap = boneMap;
    if (!next || !next.enabled) {
      this.teardown();
      this.settings = next ? cloneProceduralFaceRigSettings(next) ?? null : null;
      return;
    }

    const headBone = findHeadBoneNode(this.modelRoot, boneMap);
    if (!headBone) {
      this.teardown();
      this.settings = cloneProceduralFaceRigSettings(next) ?? null;
      return;
    }

    const prevGuides = this.guidesVisible;
    const prevSelected = this.selectedGizmoId;
    this.teardown();

    this.settings = cloneProceduralFaceRigSettings(next) ?? null;
    if (!this.settings) return;
    this.headBone = headBone;
    this.stats.headBoneName = headBone.name;

    // Build character-aligned anchor root parented directly to Head bone
    const { localQuat, localScale, worldMatrixInv } = computeAnchorRootTransform(
      headBone,
      this.charRoot
    );
    const anchorRoot = new THREE.Group();
    anchorRoot.name = 'ProceduralFaceAnchorRoot';
    anchorRoot.userData._isProceduralFaceMesh = true;
    anchorRoot.position.set(0, 0, 0);
    anchorRoot.quaternion.copy(localQuat);
    anchorRoot.scale.setScalar(localScale);
    headBone.add(anchorRoot);
    this.anchorRoot = anchorRoot;

    // 1. Dynamically create Upper_Jaw & Lower_Jaw THREE.Bone nodes parented directly to Head
    const makeJawBone = (name: string, anchorPos: [number, number, number]): THREE.Bone => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.userData._isProceduralFaceBone = true;
      // Convert character-aligned anchorRoot local offset into Head-bone local space
      _vA.set(anchorPos[0], anchorPos[1], anchorPos[2]).multiplyScalar(localScale).applyQuaternion(localQuat);
      bone.position.copy(_vA);
      bone.quaternion.copy(localQuat);
      bone.scale.setScalar(localScale);
      headBone.add(bone);
      return bone;
    };

    const upperJaw = makeJawBone('Upper_Jaw', this.settings.upperJawPivot.position);
    const lowerJaw = makeJawBone('Lower_Jaw', this.settings.lowerJawPivot.position);
    this.upperJawBone = upperJaw;
    this.lowerJawBone = lowerJaw;
    this.upperJawRestQuat.copy(upperJaw.quaternion);
    this.lowerJawRestQuat.copy(lowerJaw.quaternion);

    // 2. Inject Upper_Jaw & Lower_Jaw into SkinnedMesh skeletons + compute smooth normalized vertex weights
    if (this.settings.enableJawSkinning) {
      this.injectJawBonesAndSkinWeights(headBone, upperJaw, lowerJaw, worldMatrixInv, this.settings);
    }

    // 3. Spawn procedural Eye_L and Eye_R spheres + upper & lower eyelid hemispheres
    if (this.settings.showEyes) {
      this.buildProceduralEyes(anchorRoot, this.settings);
    }

    // 4. Spawn dark mouth cavity dome, upper teeth (on Upper_Jaw), lower teeth & tongue (on Lower_Jaw)
    if (this.settings.showMouthInternals) {
      this.buildMouthInternals(anchorRoot, upperJaw, lowerJaw, this.settings);
    }

    // 5. Build interactive Face Setup visual gizmo markers inside anchorRoot
    this.buildAnchorGizmos(anchorRoot, this.settings);
    this.setGuidesVisible(prevGuides, prevSelected);
  }

  private injectJawBonesAndSkinWeights(
    headBone: THREE.Bone,
    upperJawBone: THREE.Bone,
    lowerJawBone: THREE.Bone,
    anchorWorldInv: THREE.Matrix4,
    cfg: ProceduralFaceRigSettings
  ) {
    this.charRoot.updateWorldMatrix(true, true);
    const meshes = collectHeadSkinnedMeshes(this.modelRoot, headBone);
    let upperCount = 0;
    let lowerCount = 0;
    let headVertTotal = 0;
    let injectedMeshes = 0;

    const pU = cfg.upperJawPivot.position;
    const rU = Math.max(0.015, cfg.upperJawPivot.radius);
    const pL = cfg.lowerJawPivot.position;
    const rL = Math.max(0.015, cfg.lowerJawPivot.radius);
    const pM = cfg.mouthCavity.position;
    const sM = cfg.mouthCavity.scale;

    const mouthY = pM[1];
    const mouthZ = pM[2] + sM[2] * 0.45;
    const featherY = Math.max(0.01, sM[1] * 0.28);

    // Upper & lower active segments (from hinge pivot forward to lip/muzzle front)
    const upperFrontX = pU[0];
    const upperFrontY = Math.max(mouthY + sM[1] * 0.28, pU[1]);
    const upperFrontZ = Math.max(pU[2] + 0.01, mouthZ);

    const lowerFrontX = pL[0];
    const lowerFrontY = Math.min(mouthY - sM[1] * 0.28, pL[1]);
    const lowerFrontZ = Math.max(pL[2] + 0.01, mouthZ);

    const eyeBottomY = Math.min(
      cfg.eyeL.position[1] - cfg.eyeL.radius * 0.55,
      cfg.eyeR.position[1] - cfg.eyeR.radius * 0.55
    );

    const slotIndices = [0, 0, 0, 0, 0, 0];
    const slotWeights = [0, 0, 0, 0, 0, 0];

    for (const sm of meshes) {
      if (!sm.userData._procFaceOriginal) {
        sm.userData._procFaceOriginal = {
          geometry: sm.geometry,
          skeleton: sm.skeleton,
          bindMatrix: sm.bindMatrix.clone(),
        } as OriginalSkinnedBackup;
      }
      const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup;
      const origBones = orig.skeleton.bones;
      const headIdx = origBones.indexOf(headBone);
      if (headIdx < 0) continue;

      const headRegionIndices = new Set<number>([headIdx]);
      origBones.forEach((b, idx) => {
        if (b !== upperJawBone && b !== lowerJawBone && isDescendantOf(b, headBone)) {
          headRegionIndices.add(idx);
        }
      });

      const clonedGeo = orig.geometry.clone();
      const posAttr = clonedGeo.attributes.position;
      const srcIdx = clonedGeo.attributes.skinIndex;
      const srcWt = clonedGeo.attributes.skinWeight;
      if (!posAttr || !srcIdx || !srcWt) {
        clonedGeo.dispose();
        continue;
      }

      const vCount = posAttr.count;
      const newSkinIdx = new Uint16Array(vCount * 4);
      const newSkinWt = new Float32Array(vCount * 4);

      const nextBones = [...origBones, upperJawBone, lowerJawBone];
      const upperIdx = nextBones.length - 2;
      const lowerIdx = nextBones.length - 1;

      sm.updateWorldMatrix(true, false);
      _mMeshToAnchor.copy(anchorWorldInv).multiply(sm.matrixWorld);

      for (let i = 0; i < vCount; i++) {
        const i0 = srcIdx.getX(i);
        const i1 = srcIdx.getY(i);
        const i2 = srcIdx.getZ(i);
        const i3 = srcIdx.getW(i);
        const w0 = srcWt.getX(i);
        const w1 = srcWt.getY(i);
        const w2 = srcWt.getZ(i);
        const w3 = srcWt.getW(i);

        let wHeadTotal = 0;
        if (headRegionIndices.has(i0)) wHeadTotal += w0;
        if (headRegionIndices.has(i1)) wHeadTotal += w1;
        if (headRegionIndices.has(i2)) wHeadTotal += w2;
        if (headRegionIndices.has(i3)) wHeadTotal += w3;

        if (wHeadTotal < 0.05) {
          newSkinIdx[i * 4] = i0;
          newSkinIdx[i * 4 + 1] = i1;
          newSkinIdx[i * 4 + 2] = i2;
          newSkinIdx[i * 4 + 3] = i3;
          newSkinWt[i * 4] = w0;
          newSkinWt[i * 4 + 1] = w1;
          newSkinWt[i * 4 + 2] = w2;
          newSkinWt[i * 4 + 3] = w3;
          continue;
        }

        headVertTotal++;

        // Rest vertex position in character-aligned Head space
        _vA.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(_mMeshToAnchor);
        const vx = _vA.x;
        const vy = _vA.y;
        const vz = _vA.z;

        // Smooth distance-based falloff for Lower_Jaw (chin / lower lip below mouth split)
        const distLower = Math.sqrt(
          pointToSegmentDistSq(vx, vy, vz, pL[0], pL[1], pL[2], lowerFrontX, lowerFrontY, lowerFrontZ)
        );
        const radialL = 1 - smoothstep(rL * 0.22, rL, distLower);
        const belowSplit = smoothstep(mouthY + featherY, mouthY - featherY, vy);
        const fwdL = smoothstep(pL[2] - rL * 0.30, pL[2] + rL * 0.16, vz);
        let fLower = radialL * belowSplit * fwdL;

        // Smooth distance-based falloff for Upper_Jaw (upper lip / snout above mouth split, below eyes)
        const distUpper = Math.sqrt(
          pointToSegmentDistSq(vx, vy, vz, pU[0], pU[1], pU[2], upperFrontX, upperFrontY, upperFrontZ)
        );
        const radialU = 1 - smoothstep(rU * 0.20, rU, distUpper);
        const aboveSplit = smoothstep(mouthY - featherY, mouthY + featherY, vy);
        const belowEyes = smoothstep(eyeBottomY + featherY * 1.4, eyeBottomY - featherY * 0.6, vy);
        const fwdU = smoothstep(pU[2] - rU * 0.24, pU[2] + rU * 0.16, vz);
        let fUpper = radialU * aboveSplit * belowEyes * fwdU * 0.90;

        // Ensure combined jaw share never exceeds 1.0 of the vertex's head weight
        const sumF = fLower + fUpper;
        if (sumF > 0.98) {
          const s = 0.98 / sumF;
          fLower *= s;
          fUpper *= s;
        }

        if (fLower < 0.002 && fUpper < 0.002) {
          newSkinIdx[i * 4] = i0;
          newSkinIdx[i * 4 + 1] = i1;
          newSkinIdx[i * 4 + 2] = i2;
          newSkinIdx[i * 4 + 3] = i3;
          newSkinWt[i * 4] = w0;
          newSkinWt[i * 4 + 1] = w1;
          newSkinWt[i * 4 + 2] = w2;
          newSkinWt[i * 4 + 3] = w3;
          continue;
        }

        if (fLower >= 0.05) lowerCount++;
        if (fUpper >= 0.05) upperCount++;

        const jawShare = Math.min(1, fLower + fUpper);
        const headKeepRatio = Math.max(0, 1 - jawShare);
        const wLowerAdd = wHeadTotal * fLower;
        const wUpperAdd = wHeadTotal * fUpper;

        // Build candidate list: existing 4 slots (with head-region weights scaled by headKeepRatio) + 2 jaw slots
        let countSlots = 0;
        const pushSlot = (bIdx: number, wt: number) => {
          if (wt <= 1e-5) return;
          for (let k = 0; k < countSlots; k++) {
            if (slotIndices[k] === bIdx) {
              slotWeights[k] += wt;
              return;
            }
          }
          slotIndices[countSlots] = bIdx;
          slotWeights[countSlots] = wt;
          countSlots++;
        };

        pushSlot(i0, headRegionIndices.has(i0) ? w0 * headKeepRatio : w0);
        pushSlot(i1, headRegionIndices.has(i1) ? w1 * headKeepRatio : w1);
        pushSlot(i2, headRegionIndices.has(i2) ? w2 * headKeepRatio : w2);
        pushSlot(i3, headRegionIndices.has(i3) ? w3 * headKeepRatio : w3);
        if (wLowerAdd > 1e-5) pushSlot(lowerIdx, wLowerAdd);
        if (wUpperAdd > 1e-5) pushSlot(upperIdx, wUpperAdd);

        // Sort descending by weight so the top 4 strongest influences are kept
        for (let a = 0; a < countSlots - 1; a++) {
          for (let b = a + 1; b < countSlots; b++) {
            if (slotWeights[b] > slotWeights[a]) {
              const ti = slotIndices[a];
              slotIndices[a] = slotIndices[b];
              slotIndices[b] = ti;
              const tw = slotWeights[a];
              slotWeights[a] = slotWeights[b];
              slotWeights[b] = tw;
            }
          }
        }

        const keep = Math.min(4, countSlots);
        let normSum = 0;
        for (let k = 0; k < keep; k++) normSum += slotWeights[k];
        const invSum = normSum > 1e-6 ? 1 / normSum : 1;

        for (let k = 0; k < 4; k++) {
          if (k < keep) {
            newSkinIdx[i * 4 + k] = slotIndices[k];
            newSkinWt[i * 4 + k] = slotWeights[k] * invSum;
          } else {
            newSkinIdx[i * 4 + k] = headIdx;
            newSkinWt[i * 4 + k] = 0;
          }
        }
      }

      clonedGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(newSkinIdx, 4));
      clonedGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(newSkinWt, 4));
      clonedGeo.attributes.skinIndex.needsUpdate = true;
      clonedGeo.attributes.skinWeight.needsUpdate = true;

      // Replace geometry & rebuild Skeleton with fresh boneInverses via calculateInverses()
      if (sm.geometry !== orig.geometry) {
        sm.geometry.dispose();
      }
      sm.geometry = clonedGeo;

      this.charRoot.updateWorldMatrix(true, true);
      const nextSkeleton = new THREE.Skeleton(nextBones);
      nextSkeleton.calculateInverses();
      if (sm.skeleton !== orig.skeleton) {
        sm.skeleton.dispose();
      }
      sm.bind(nextSkeleton, sm.matrixWorld.clone());
      this.modifiedMeshes.add(sm);
      injectedMeshes++;
    }

    this.stats.upperJawBoneInjected = injectedMeshes > 0;
    this.stats.lowerJawBoneInjected = injectedMeshes > 0;
    this.stats.upperJawVertexCount = upperCount;
    this.stats.lowerJawVertexCount = lowerCount;
    this.stats.totalHeadVertexCount = headVertTotal;
    this.stats.skinnedMeshCount = injectedMeshes;
  }

  private buildProceduralEyes(anchorRoot: THREE.Group, cfg: ProceduralFaceRigSettings) {
    const eyesGroup = new THREE.Group();
    eyesGroup.name = 'ProceduralFaceEyes';
    eyesGroup.userData._isProceduralFaceMesh = true;
    anchorRoot.add(eyesGroup);
    this.eyesGroup = eyesGroup;

    this.eyeTexture = createProceduralEyeTexture(cfg.irisColor, cfg.pupilSize);
    this.eyeMaterial = new THREE.MeshStandardMaterial({
      map: this.eyeTexture,
      roughness: 0.1,
      metalness: 0.04,
    });
    this.eyelidMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.eyelidColor),
      roughness: 0.68,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    // Shared unit sphere rotated -PI/2 on Y so equirectangular iris center (u=0.5, v=0.5) faces +Z
    const eyeSphereGeo = new THREE.SphereGeometry(1, 28, 20);
    eyeSphereGeo.rotateY(-Math.PI / 2);

    // Upper eyelid hemisphere (theta 0..PI*0.52 covers upper half; rotation.x = 0 is closed, negative lifts open)
    const upperLidGeo = new THREE.SphereGeometry(1.075, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    // Lower eyelid hemisphere (theta PI*0.48..PI covers lower half; rotation.x = 0 is closed, positive drops open)
    const lowerLidGeo = new THREE.SphereGeometry(
      1.068,
      24,
      14,
      0,
      Math.PI * 2,
      Math.PI * 0.48,
      Math.PI * 0.52
    );

    const spawnOne = (side: 'L' | 'R', pos: [number, number, number], radius: number) => {
      const r = Math.max(0.005, radius);
      const group = new THREE.Group();
      group.name = side === 'L' ? 'Procedural_Eye_L' : 'Procedural_Eye_R';
      group.userData._isProceduralFaceMesh = true;
      group.position.set(pos[0], pos[1], pos[2]);
      group.scale.setScalar(r);

      const eyeball = new THREE.Mesh(eyeSphereGeo, this.eyeMaterial!);
      eyeball.name = side === 'L' ? 'Eye_L_Sphere' : 'Eye_R_Sphere';
      eyeball.userData._isProceduralFaceMesh = true;
      group.add(eyeball);

      const upperLid = new THREE.Mesh(upperLidGeo, this.eyelidMaterial!);
      upperLid.name = side === 'L' ? 'Eye_L_UpperLid' : 'Eye_R_UpperLid';
      upperLid.rotation.x = -0.92;
      upperLid.userData._isProceduralFaceMesh = true;
      group.add(upperLid);

      const lowerLid = new THREE.Mesh(lowerLidGeo, this.eyelidMaterial!);
      lowerLid.name = side === 'L' ? 'Eye_L_LowerLid' : 'Eye_R_LowerLid';
      lowerLid.rotation.x = 0.72;
      lowerLid.userData._isProceduralFaceMesh = true;
      group.add(lowerLid);

      eyesGroup.add(group);
      this.eyeAssemblies.push({ side, anchorGroup: group, eyeball, upperLid, lowerLid });
    };

    spawnOne('L', cfg.eyeL.position, cfg.eyeL.radius);
    spawnOne('R', cfg.eyeR.position, cfg.eyeR.radius);
    this.stats.eyesSpawned = true;
  }

  private buildMouthInternals(
    anchorRoot: THREE.Group,
    upperJawBone: THREE.Bone,
    lowerJawBone: THREE.Bone,
    cfg: ProceduralFaceRigSettings
  ) {
    const [mx, my, mz] = cfg.mouthCavity.position;
    const scale = cfg.mouthCavity.scale;
    const [sx, sy, sz] = scale;

    const cavityMat = new THREE.MeshStandardMaterial({
      color: '#1E080D',
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.BackSide,
    });
    const toothMat = new THREE.MeshStandardMaterial({
      color: '#F7F3E9',
      roughness: 0.24,
      metalness: 0.02,
    });
    const gumMat = new THREE.MeshStandardMaterial({
      color: '#C96D75',
      roughness: 0.48,
      metalness: 0.0,
    });
    const tongueMat = new THREE.MeshStandardMaterial({
      color: '#D86776',
      roughness: 0.34,
      metalness: 0.02,
    });
    this.mouthMaterials = [cavityMat, toothMat, gumMat, tongueMat];

    // 1. Dark Inner Mouth Cavity Dome (open at +Z front, dark concave interior behind teeth & tongue)
    const cavityGroup = new THREE.Group();
    cavityGroup.name = 'Procedural_Mouth_Cavity';
    cavityGroup.userData._isProceduralFaceMesh = true;
    cavityGroup.position.set(mx, my, mz);

    // Back hemisphere + deep throat shell (phi spans back side leaving front +Z opening clear)
    const domeGeo = new THREE.SphereGeometry(0.5, 22, 16, Math.PI * 0.12, Math.PI * 1.76, 0.12, Math.PI - 0.24);
    // Rotate so the open mouth aperture faces +Z
    domeGeo.rotateY(Math.PI * 0.5);
    domeGeo.scale(sx * 1.05, sy * 1.08, sz * 1.12);
    const domeMesh = new THREE.Mesh(domeGeo, cavityMat);
    domeMesh.name = 'MouthCavityDome';
    domeMesh.userData._isProceduralFaceMesh = true;
    cavityGroup.add(domeMesh);

    anchorRoot.add(cavityGroup);
    this.mouthCavityGroup = cavityGroup;

    // 2. Stylized Upper Teeth parented directly to Upper_Jaw bone
    // Because Upper_Jaw bone has identical orientation & scale to anchorRoot, offset is simply (mouth - pivot)
    const [ux, uy, uz] = cfg.upperJawPivot.position;
    const upperTeeth = buildStylizedTeethArchGroup(true, scale, toothMat, gumMat);
    upperTeeth.position.set(mx - ux, my - uy + sy * 0.16, mz - uz + sz * 0.08);
    upperJawBone.add(upperTeeth);
    this.upperTeethGroup = upperTeeth;

    // 3. Stylized Lower Teeth parented directly to Lower_Jaw bone
    const [lx, ly, lz] = cfg.lowerJawPivot.position;
    const lowerTeeth = buildStylizedTeethArchGroup(false, scale, toothMat, gumMat);
    lowerTeeth.position.set(mx - lx, my - ly - sy * 0.18, mz - lz + sz * 0.05);
    lowerJawBone.add(lowerTeeth);
    this.lowerTeethGroup = lowerTeeth;

    // 4. Curved 3D Tongue parented directly to Lower_Jaw bone
    const tongue = buildProceduralTongue(scale, tongueMat);
    tongue.mesh.position.set(mx - lx, my - ly - sy * 0.18, mz - lz - sz * 0.02);
    lowerJawBone.add(tongue.mesh);
    this.tongueHandle = tongue;

    this.stats.mouthInternalsSpawned = true;
  }

  private buildAnchorGizmos(anchorRoot: THREE.Group, cfg: ProceduralFaceRigSettings) {
    const group = new THREE.Group();
    group.name = 'ProceduralFaceAnchorGizmos';
    group.userData._isProceduralFaceMesh = true;
    group.visible = this.guidesVisible;
    anchorRoot.add(group);
    this.gizmosGroup = group;

    const unitCoreGeo = new THREE.SphereGeometry(0.011, 14, 12);
    const unitWireGeo = new THREE.SphereGeometry(1, 18, 12);
    const unitRingGeo = new THREE.RingGeometry(0.015, 0.02, 24);

    const makeOne = (
      meta: FaceAnchorVisualMeta,
      pos: [number, number, number],
      wireScale: [number, number, number]
    ) => {
      const root = new THREE.Group();
      root.name = `FaceGizmo_${meta.id}`;
      root.position.set(pos[0], pos[1], pos[2]);
      root.scale.set(wireScale[0], wireScale[1], wireScale[2]);
      root.userData.faceAnchorId = meta.id;

      // Core handle keeps constant comfortable size by inverse-scaling on visual core
      const coreMat = new THREE.MeshBasicMaterial({
        color: meta.color,
        depthTest: false,
        transparent: true,
        opacity: 0.94,
      });
      const coreMesh = new THREE.Mesh(unitCoreGeo, coreMat);
      coreMesh.renderOrder = 995;
      coreMesh.userData.faceAnchorId = meta.id;
      coreMesh.scale.set(
        1 / Math.max(0.004, wireScale[0]),
        1 / Math.max(0.004, wireScale[1]),
        1 / Math.max(0.004, wireScale[2])
      );
      root.add(coreMesh);

      const wireMat = new THREE.MeshBasicMaterial({
        color: meta.color,
        wireframe: true,
        transparent: true,
        opacity: 0.34,
        depthTest: false,
      });
      const wireMesh = new THREE.Mesh(unitWireGeo, wireMat);
      wireMesh.renderOrder = 994;
      wireMesh.userData.faceAnchorId = meta.id;
      if (meta.id === 'mouthCavity') {
        // Wireframe matches cavity half-extents (0.5 radius * scale = diameter scale)
        wireMesh.scale.setScalar(0.5);
      }
      root.add(wireMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
      });
      const ringMesh = new THREE.Mesh(unitRingGeo, ringMat);
      ringMesh.renderOrder = 996;
      ringMesh.visible = false;
      ringMesh.scale.copy(coreMesh.scale);
      root.add(ringMesh);

      group.add(root);
      this.gizmos.set(meta.id, { id: meta.id, root, coreMesh, wireMesh, ringMesh });
    };

    makeOne(FACE_ANCHOR_META[0], cfg.eyeL.position, [cfg.eyeL.radius, cfg.eyeL.radius, cfg.eyeL.radius]);
    makeOne(FACE_ANCHOR_META[1], cfg.eyeR.position, [cfg.eyeR.radius, cfg.eyeR.radius, cfg.eyeR.radius]);
    makeOne(FACE_ANCHOR_META[2], cfg.upperJawPivot.position, [
      cfg.upperJawPivot.radius,
      cfg.upperJawPivot.radius,
      cfg.upperJawPivot.radius,
    ]);
    makeOne(FACE_ANCHOR_META[3], cfg.lowerJawPivot.position, [
      cfg.lowerJawPivot.radius,
      cfg.lowerJawPivot.radius,
      cfg.lowerJawPivot.radius,
    ]);
    makeOne(FACE_ANCHOR_META[4], cfg.mouthCavity.position, cfg.mouthCavity.scale);
  }

  public setGuidesVisible(visible: boolean, selectedId: FaceAnchorId | null) {
    this.guidesVisible = visible;
    this.selectedGizmoId = selectedId;
    if (this.gizmosGroup) {
      this.gizmosGroup.visible = visible;
    }
    this.gizmos.forEach((h, id) => {
      const isSel = id === selectedId;
      const wireMat = h.wireMesh.material as THREE.MeshBasicMaterial;
      wireMat.opacity = isSel ? 0.62 : 0.24;
      h.ringMesh.visible = visible && isSel;
    });
  }

  public getGizmoObject(id: FaceAnchorId): THREE.Object3D | null {
    return this.gizmos.get(id)?.root ?? null;
  }

  public getPickableGizmoMeshes(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.gizmos.forEach((h) => out.push(h.coreMesh));
    return out;
  }

  /**
   * Reads back the dragged/scaled gizmo root transform into a new ProceduralFaceRigSettings,
   * automatically applying X-axis mirroring when symmetryX is enabled.
   */
  public readSettingsFromGizmoDrag(
    id: FaceAnchorId,
    symmetryX: boolean
  ): ProceduralFaceRigSettings | null {
    if (!this.settings) return null;
    const handle = this.gizmos.get(id);
    if (!handle) return null;

    const next = cloneProceduralFaceRigSettings(this.settings)!;
    const p = handle.root.position;
    const s = handle.root.scale;
    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const pos: [number, number, number] = [
      round3(THREE.MathUtils.clamp(p.x, -0.6, 0.6)),
      round3(THREE.MathUtils.clamp(p.y, -0.6, 0.6)),
      round3(THREE.MathUtils.clamp(p.z, -0.6, 0.6)),
    ];

    if (id === 'eyeL' || id === 'eyeR') {
      const avgR = round3(
        THREE.MathUtils.clamp((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, 0.008, 0.16)
      );
      if (id === 'eyeL') {
        if (symmetryX && pos[0] < 0.004) pos[0] = 0.004;
        next.eyeL = { position: pos, radius: avgR };
        if (symmetryX) {
          next.eyeR = { position: [-pos[0], pos[1], pos[2]], radius: avgR };
        }
      } else {
        if (symmetryX && pos[0] > -0.004) pos[0] = -0.004;
        next.eyeR = { position: pos, radius: avgR };
        if (symmetryX) {
          next.eyeL = { position: [-pos[0], pos[1], pos[2]], radius: avgR };
        }
      }
    } else if (id === 'upperJawPivot') {
      const avgR = round3(
        THREE.MathUtils.clamp((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, 0.02, 0.45)
      );
      if (symmetryX) pos[0] = 0;
      next.upperJawPivot = { position: pos, radius: avgR };
    } else if (id === 'lowerJawPivot') {
      const avgR = round3(
        THREE.MathUtils.clamp((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, 0.02, 0.5)
      );
      if (symmetryX) pos[0] = 0;
      next.lowerJawPivot = { position: pos, radius: avgR };
    } else if (id === 'mouthCavity') {
      if (symmetryX) pos[0] = 0;
      next.mouthCavity = {
        position: pos,
        scale: [
          round3(THREE.MathUtils.clamp(Math.abs(s.x), 0.015, 0.35)),
          round3(THREE.MathUtils.clamp(Math.abs(s.y), 0.012, 0.28)),
          round3(THREE.MathUtils.clamp(Math.abs(s.z), 0.015, 0.35)),
        ],
      };
    }

    // Keep handle visual core spheres proportional while dragging before full re-skin
    this.syncGizmoVisualsOnly(next);
    return next;
  }

  /**
   * Lightweight live visual sync while dragging (moves eyes/mouth cavity immediately without
   * rebuilding SkinnedMesh buffers on every pixel of pointer drag).
   */
  public syncGizmoVisualsOnly(cfg: ProceduralFaceRigSettings) {
    const syncOne = (
      id: FaceAnchorId,
      pos: [number, number, number],
      sc: [number, number, number]
    ) => {
      const h = this.gizmos.get(id);
      if (!h) return;
      h.root.position.set(pos[0], pos[1], pos[2]);
      h.root.scale.set(sc[0], sc[1], sc[2]);
      h.coreMesh.scale.set(
        1 / Math.max(0.004, sc[0]),
        1 / Math.max(0.004, sc[1]),
        1 / Math.max(0.004, sc[2])
      );
      h.ringMesh.scale.copy(h.coreMesh.scale);
    };
    syncOne('eyeL', cfg.eyeL.position, [cfg.eyeL.radius, cfg.eyeL.radius, cfg.eyeL.radius]);
    syncOne('eyeR', cfg.eyeR.position, [cfg.eyeR.radius, cfg.eyeR.radius, cfg.eyeR.radius]);
    syncOne('upperJawPivot', cfg.upperJawPivot.position, [
      cfg.upperJawPivot.radius,
      cfg.upperJawPivot.radius,
      cfg.upperJawPivot.radius,
    ]);
    syncOne('lowerJawPivot', cfg.lowerJawPivot.position, [
      cfg.lowerJawPivot.radius,
      cfg.lowerJawPivot.radius,
      cfg.lowerJawPivot.radius,
    ]);
    syncOne('mouthCavity', cfg.mouthCavity.position, cfg.mouthCavity.scale);

    for (const eye of this.eyeAssemblies) {
      const src = eye.side === 'L' ? cfg.eyeL : cfg.eyeR;
      eye.anchorGroup.position.set(src.position[0], src.position[1], src.position[2]);
      eye.anchorGroup.scale.setScalar(Math.max(0.005, src.radius));
    }
    if (this.mouthCavityGroup) {
      this.mouthCavityGroup.position.set(
        cfg.mouthCavity.position[0],
        cfg.mouthCavity.position[1],
        cfg.mouthCavity.position[2]
      );
    }
  }

  /**
   * Runtime per-frame update:
   * - Drives Lower_Jaw (primary open/close) & Upper_Jaw (subtle emphatic lift)
   * - Drives procedural Eye_L/Eye_R gaze tracking (camera/target/manual with clamped yaw/pitch)
   * - Drives automatic periodic 2–5s blinking & eyelid squint/wide
   * - Drives lightweight vertex-wave tongue deformation synced to phonemes/visemes
   */
  public update(
    dt: number,
    viseme: SpeechVisemeFrame | null,
    face: FaceParams | null,
    extra?: {
      lookYaw?: number;
      lookPitch?: number;
      externalBlinkT?: number;
      autoBlinkOverride?: boolean;
      cameraWorldPos?: THREE.Vector3 | null;
    }
  ) {
    if (!this.settings || !this.settings.enabled || !this.anchorRoot) return;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.elapsed += safeDt;

    if (extra?.cameraWorldPos) {
      this.cameraWorldPos.copy(extra.cameraWorldPos);
      this.hasCameraWorldPos = true;
    }

    // Billboard selected gizmo halo ring toward camera
    if (this.guidesVisible && this.selectedGizmoId) {
      const sel = this.gizmos.get(this.selectedGizmoId);
      if (sel && this.hasCameraWorldPos) {
        sel.ringMesh.lookAt(this.cameraWorldPos);
      }
    }

    const cfg = this.settings;
    const tp = this.testPose;
    const useTestPose = Boolean(tp && (tp.active || tp.talkWave));

    // 1. Periodic 2–5s Blink Controller
    let blinkClose = 0;
    const autoBlinkEnabled =
      extra?.autoBlinkOverride !== undefined ? extra.autoBlinkOverride : cfg.autoBlink;
    if (autoBlinkEnabled) {
      if (this.blinkTimer < 0 && this.elapsed >= this.nextBlinkAt) {
        this.blinkTimer = 0;
        // Randomized natural interval between 2.0 and 5.0 seconds
        const pseudoRand = Math.abs(Math.sin(this.elapsed * 12.9898 + 4.1414) * 43758.5453) % 1;
        this.nextBlinkAt = this.elapsed + 2.0 + pseudoRand * 3.0;
      }
    }
    if (this.blinkTimer >= 0) {
      this.blinkTimer += safeDt;
      const closeDur = 0.068;
      const holdDur = 0.024;
      const openDur = 0.11;
      if (this.blinkTimer < closeDur) {
        blinkClose = smoothstep(0, closeDur, this.blinkTimer);
      } else if (this.blinkTimer < closeDur + holdDur) {
        blinkClose = 1;
      } else if (this.blinkTimer < closeDur + holdDur + openDur) {
        blinkClose = 1 - smoothstep(0, openDur, this.blinkTimer - closeDur - holdDur);
      } else {
        this.blinkTimer = -1;
        blinkClose = 0;
      }
    }
    if (extra?.externalBlinkT && extra.externalBlinkT > blinkClose) {
      blinkClose = THREE.MathUtils.clamp(extra.externalBlinkT, 0, 1);
    }

    // 2. Resolve Jaw Open, Upper Jaw Lift, Tongue Targets, Eye Open & Gaze
    const maxLowerRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(cfg.lowerJawMaxDeg ?? 28, 6, 55));
    const maxUpperRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(cfg.upperJawMaxDeg ?? 8, 0, 24));

    let targetLowerNorm = 0;
    let targetUpperNorm = 0;
    let targetEyeOpen = face ? face.eyeOpen : 1;
    let targetSquint = face ? THREE.MathUtils.clamp(face.smile * 0.4 + Math.max(0, face.browAngle) * 0.25, 0, 0.8) : 0;
    let targetTongueTip = 0;
    let targetTongueLift = 0;
    let targetTongueOut = 0;
    let targetTongueFlatten = 0;
    let speechEnergy = 0;

    let manualYaw = THREE.MathUtils.clamp((extra?.lookYaw ?? 0) + (face?.eyeYaw ?? 0), -1, 1);
    let manualPitch = THREE.MathUtils.clamp((extra?.lookPitch ?? 0) + (face?.eyePitch ?? 0), -1, 1);
    let forceManualGaze = false;

    if (useTestPose && tp) {
      if (tp.talkWave) {
        const t = this.elapsed;
        const syll = Math.max(0, Math.sin(t * 7.2) * 0.55 + Math.sin(t * 11.4 + 0.9) * 0.45);
        targetLowerNorm = THREE.MathUtils.clamp(0.12 + syll * 0.88, 0, 1);
        targetUpperNorm = THREE.MathUtils.clamp(Math.max(0, syll - 0.35) * 1.1, 0, 1);
        targetTongueTip = Math.sin(t * 5.2) > 0.35 ? 0.85 : 0;
        targetTongueOut = Math.sin(t * 3.1) * 0.45;
        targetTongueFlatten = targetLowerNorm * 0.65;
        speechEnergy = targetLowerNorm;
        targetEyeOpen = tp.eyeOpen;
      } else {
        targetLowerNorm = THREE.MathUtils.clamp(tp.lowerJawOpen, 0, 1.3);
        targetUpperNorm = THREE.MathUtils.clamp(tp.upperJawLift, 0, 1.3);
        targetEyeOpen = THREE.MathUtils.clamp(tp.eyeOpen, 0, 1.5);
        targetTongueTip = THREE.MathUtils.clamp(tp.tongueTip, -1, 1);
        targetTongueLift = THREE.MathUtils.clamp(tp.tongueLift, -1, 1);
        targetTongueOut = THREE.MathUtils.clamp(tp.tongueOut, -1, 1);
        targetTongueFlatten = Math.max(0, -targetTongueLift) * 0.8;
        manualYaw = THREE.MathUtils.clamp(tp.eyeYaw, -1, 1);
        manualPitch = THREE.MathUtils.clamp(tp.eyePitch, -1, 1);
        forceManualGaze = Math.abs(manualYaw) > 0.02 || Math.abs(manualPitch) > 0.02;
      }
    } else if (viseme) {
      const intensity = THREE.MathUtils.clamp(viseme.mouthIntensity ?? 1, 0.15, 1.5);
      const closeFade = 1 - THREE.MathUtils.clamp(viseme.close ?? 0, 0, 1) * 0.92;
      const openAh = THREE.MathUtils.clamp(viseme.openAh ?? 0, 0, 1.4);
      const roundOo = THREE.MathUtils.clamp(viseme.roundOo ?? 0, 0, 1.4);
      const wideEe = THREE.MathUtils.clamp(viseme.wideEe ?? 0, 0, 1.4);
      const smile = THREE.MathUtils.clamp(viseme.smile ?? 0, 0, 1.4);
      const snarl = THREE.MathUtils.clamp(viseme.snarl ?? 0, -1, 1);
      const teeth = THREE.MathUtils.clamp(viseme.teeth ?? 0, 0, 1.4);
      const upperCurve = THREE.MathUtils.clamp(viseme.upperMouthCurve ?? 0, -1, 1.3);
      const energy = THREE.MathUtils.clamp(viseme.energy ?? 0, 0, 1);

      const directJaw =
        typeof viseme.jawBoneAmount === 'number' && viseme.useDirectMorphs
          ? viseme.jawBoneAmount
          : null;

      targetLowerNorm =
        directJaw !== null
          ? THREE.MathUtils.clamp(directJaw, 0, 1.25)
          : THREE.MathUtils.clamp(
              (openAh * 0.9 + roundOo * 0.42 + wideEe * 0.25 + teeth * 0.24 + energy * 0.12) *
                closeFade *
                intensity,
              0,
              1.25
            );

      // Subtle upper jaw lift for emphatic open vowels, upper arch, snarl, or energetic peaks
      targetUpperNorm = THREE.MathUtils.clamp(
        (Math.max(0, openAh - 0.35) * 0.72 +
          Math.max(0, upperCurve) * 0.48 +
          Math.max(0, snarl) * 0.55 +
          smile * 0.22 +
          Math.max(0, energy - 0.55) * 0.3) *
          closeFade *
          intensity,
        0,
        1.15
      );

      // Phoneme-driven procedural tongue motion blended with explicit tongue sliders:
      // - L/T/D/N/TH-like mid-open + teeth/wide -> lift tongue tip toward upper ridge
      // - O/U/R rounded vowels -> pull tongue back (-tongueOut) and lift back slightly
      // - AA/AH wide open vowels -> flatten tongue down into lower jaw
      const autoTip = THREE.MathUtils.clamp(
        teeth * 0.75 + (openAh > 0.2 && openAh < 0.55 && wideEe > 0.15 && roundOo < 0.2 ? 0.65 : 0),
        0,
        1
      );
      const autoPullBack = THREE.MathUtils.clamp(roundOo * 0.85, 0, 1);
      const autoFlatten = THREE.MathUtils.clamp(Math.max(0, openAh - 0.45) * 1.15, 0, 1);

      targetTongueTip = THREE.MathUtils.clamp((viseme.tongueTip ?? 0) + autoTip * 0.85, -1, 1);
      targetTongueOut = THREE.MathUtils.clamp((viseme.tongueOut ?? 0) - autoPullBack * 0.75, -1, 1);
      targetTongueLift = THREE.MathUtils.clamp(
        (viseme.tongueLift ?? 0) + autoPullBack * 0.22 - autoFlatten * 0.45,
        -1,
        1
      );
      targetTongueFlatten = autoFlatten;
      speechEnergy = viseme.isSpeaking ? Math.max(energy, targetLowerNorm) : 0;
    }

    // Smooth exponential damping on jaws
    this.smoothLowerJawRad = THREE.MathUtils.damp(
      this.smoothLowerJawRad,
      targetLowerNorm * maxLowerRad,
      18,
      safeDt
    );
    this.smoothUpperJawRad = THREE.MathUtils.damp(
      this.smoothUpperJawRad,
      -targetUpperNorm * maxUpperRad, // negative X rotation lifts upper jaw/muzzle upward
      14,
      safeDt
    );

    if (this.lowerJawBone) {
      _qTmp.setFromAxisAngle(_axisX, this.smoothLowerJawRad);
      this.lowerJawBone.quaternion.copy(this.lowerJawRestQuat).multiply(_qTmp);
    }
    if (this.upperJawBone) {
      _qTmp.setFromAxisAngle(_axisX, this.smoothUpperJawRad);
      this.upperJawBone.quaternion.copy(this.upperJawRestQuat).multiply(_qTmp);
    }

    // 3. Eye Gaze Tracking (camera / explicit target / manual) with clamped yaw & pitch
    const maxEyeYawRad = THREE.MathUtils.degToRad(28);
    const maxEyePitchRad = THREE.MathUtils.degToRad(18);
    let targetYawRad = manualYaw * maxEyeYawRad;
    let targetPitchRad = -manualPitch * maxEyePitchRad;

    const effectiveGazeMode = forceManualGaze ? 'manual' : cfg.gazeMode;
    if (
      (effectiveGazeMode === 'camera' && this.hasCameraWorldPos) ||
      (effectiveGazeMode === 'target' && (this.explicitGazeTargetWorld || this.hasCameraWorldPos))
    ) {
      const worldTarget =
        effectiveGazeMode === 'target' && this.explicitGazeTargetWorld
          ? this.explicitGazeTargetWorld
          : this.cameraWorldPos;

      // Transform world target into anchorRoot local space (character-aligned Head frame)
      this.anchorRoot.updateWorldMatrix(true, false);
      _mAnchorWorldInv.copy(this.anchorRoot.matrixWorld).invert();
      _vB.copy(worldTarget).applyMatrix4(_mAnchorWorldInv);

      // Compute direction from midpoint between the two eyes to target
      const midX = (cfg.eyeL.position[0] + cfg.eyeR.position[0]) * 0.5;
      const midY = (cfg.eyeL.position[1] + cfg.eyeR.position[1]) * 0.5;
      const midZ = (cfg.eyeL.position[2] + cfg.eyeR.position[2]) * 0.5;
      _vC.set(_vB.x - midX, _vB.y - midY, _vB.z - midZ);
      const horiz = Math.hypot(_vC.x, _vC.z);
      if (horiz > 1e-4 && _vC.z > -0.15) {
        const rawYaw = Math.atan2(_vC.x, Math.max(0.05, _vC.z));
        const rawPitch = -Math.atan2(_vC.y, Math.max(0.05, horiz));
        // Add subtle manual offset on top of tracked gaze so editor sliders still nudge gaze
        targetYawRad = THREE.MathUtils.clamp(
          rawYaw + manualYaw * maxEyeYawRad * 0.5,
          -maxEyeYawRad,
          maxEyeYawRad
        );
        targetPitchRad = THREE.MathUtils.clamp(
          rawPitch - manualPitch * maxEyePitchRad * 0.5,
          -maxEyePitchRad,
          maxEyePitchRad
        );
      }
    }

    this.smoothEyeYaw = THREE.MathUtils.damp(this.smoothEyeYaw, targetYawRad, 12, safeDt);
    this.smoothEyePitch = THREE.MathUtils.damp(this.smoothEyePitch, targetPitchRad, 12, safeDt);

    // Eyelid angles: open -> upper ~ -0.92, lower ~ +0.72; wide (eyeOpen=1.4) -> -1.24 / +0.92; closed/blink -> 0.05 / -0.04
    const effectiveOpen =
      targetEyeOpen > 0.2
        ? targetEyeOpen * (1 - blinkClose * 0.98)
        : targetEyeOpen * (1 - blinkClose);
    const openClamped = THREE.MathUtils.clamp(effectiveOpen, 0, 1.5);
    const targetUpperLid =
      openClamped <= 1
        ? THREE.MathUtils.lerp(0.06, -0.92 + targetSquint * 0.24, openClamped)
        : THREE.MathUtils.lerp(-0.92, -1.26, (openClamped - 1) * 2);
    const targetLowerLid =
      openClamped <= 1
        ? THREE.MathUtils.lerp(-0.05, 0.74 - targetSquint * 0.34, openClamped)
        : THREE.MathUtils.lerp(0.74, 0.92, (openClamped - 1) * 2);

    this.smoothUpperLidRad = THREE.MathUtils.damp(this.smoothUpperLidRad, targetUpperLid, 26, safeDt);
    this.smoothLowerLidRad = THREE.MathUtils.damp(this.smoothLowerLidRad, targetLowerLid, 24, safeDt);

    for (let i = 0; i < this.eyeAssemblies.length; i++) {
      const eye = this.eyeAssemblies[i];
      _qTmp.setFromAxisAngle(_axisY, this.smoothEyeYaw);
      _qAnchorWorld.setFromAxisAngle(_axisX, this.smoothEyePitch);
      eye.eyeball.quaternion.copy(_qTmp).multiply(_qAnchorWorld);
      eye.upperLid.rotation.x = this.smoothUpperLidRad;
      eye.lowerLid.rotation.x = this.smoothLowerLidRad;
    }

    // 4. Procedural Tongue Vertex-Wave Deformation
    this.smoothTongueTip = THREE.MathUtils.damp(this.smoothTongueTip, targetTongueTip, 16, safeDt);
    this.smoothTongueLift = THREE.MathUtils.damp(this.smoothTongueLift, targetTongueLift, 14, safeDt);
    this.smoothTongueOut = THREE.MathUtils.damp(this.smoothTongueOut, targetTongueOut, 14, safeDt);
    this.smoothTongueFlatten = THREE.MathUtils.damp(
      this.smoothTongueFlatten,
      targetTongueFlatten,
      14,
      safeDt
    );
    this.smoothSpeechEnergy = THREE.MathUtils.damp(this.smoothSpeechEnergy, speechEnergy, 12, safeDt);

    if (this.tongueHandle) {
      this.updateTongueVertices(this.tongueHandle);
    }
  }

  private updateTongueVertices(handle: TongueMeshHandle) {
    const wavePhase = this.smoothSpeechEnergy > 0.04 ? Math.round(this.elapsed * 30) : 0;
    const sig = `${Math.round(this.smoothTongueTip * 100)}|${Math.round(this.smoothTongueLift * 100)}|${Math.round(this.smoothTongueOut * 100)}|${Math.round(this.smoothTongueFlatten * 100)}|${wavePhase}`;
    if (sig === handle.lastSig) return;
    handle.lastSig = sig;

    const posAttr = handle.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const rest = handle.restPositions;
    const uArr = handle.uCoords;
    const vArr = handle.vCoords;
    const len = handle.lengthSpan;
    const wid = handle.widthSpan;
    const hgt = handle.heightSpan;

    const tip = this.smoothTongueTip;
    const lift = this.smoothTongueLift;
    const out = this.smoothTongueOut;
    const flat = this.smoothTongueFlatten;
    const waveAmp = this.smoothSpeechEnergy * hgt * 0.28;
    const t = this.elapsed;

    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const rx = rest[i3];
      const ry = rest[i3 + 1];
      const rz = rest[i3 + 2];
      const u = uArr[i];
      const v = vArr[i];

      // Tip curl (L / T / D / N / TH): lifts front half sharply upward toward alveolar ridge
      const tipMask = smoothstep(0.32, 1.0, u);
      const tipDy = tip * tipMask * tipMask * hgt * 1.85;
      const tipDz = -Math.max(0, tip) * tipMask * tipMask * len * 0.14;

      // Body lift / flatten (AA flattens down & widens slightly)
      const bodyMask = Math.sin(u * Math.PI);
      const liftDy = lift * bodyMask * hgt * 0.85 - flat * bodyMask * hgt * 0.65;
      const flatDx = v * flat * bodyMask * wid * 0.12;

      // Protrude / pull back (O / U pulls back along -Z and bunches back upward)
      const outDz = out * u * len * 0.36;
      const backBunchDy = Math.max(0, -out) * Math.sin(Math.min(1, u * 1.4) * Math.PI) * hgt * 0.65;

      // Organic subtle traveling speech wave
      const waveDy = waveAmp > 1e-5 ? Math.sin(t * 11.5 - u * 4.4) * waveAmp * u : 0;

      arr[i3] = rx + flatDx;
      arr[i3 + 1] = ry + tipDy + liftDy + backBunchDy + waveDy;
      arr[i3 + 2] = rz + outDz + tipDz;
    }

    posAttr.needsUpdate = true;
    handle.geometry.computeVertexNormals();
  }

  public teardown() {
    // Restore original SkinnedMesh geometries & skeletons cleanly
    this.modifiedMeshes.forEach((sm) => {
      const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup | undefined;
      if (orig) {
        if (sm.geometry && sm.geometry !== orig.geometry) {
          sm.geometry.dispose();
        }
        sm.geometry = orig.geometry;
        if (sm.skeleton && sm.skeleton !== orig.skeleton) {
          sm.skeleton.dispose();
        }
        sm.bind(orig.skeleton, orig.bindMatrix.clone());
      }
    });
    this.modifiedMeshes.clear();

    const disposeGroup = (group: THREE.Object3D | null) => {
      if (!group) return;
      group.parent?.remove(group);
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh) {
          if (m.geometry) geos.add(m.geometry);
          if (Array.isArray(m.material)) m.material.forEach((mm) => mats.add(mm));
          else if (m.material) mats.add(m.material);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    };

    disposeGroup(this.upperTeethGroup);
    disposeGroup(this.lowerTeethGroup);
    if (this.tongueHandle) {
      this.tongueHandle.mesh.parent?.remove(this.tongueHandle.mesh);
      this.tongueHandle.geometry.dispose();
      this.tongueHandle = null;
    }
    disposeGroup(this.mouthCavityGroup);
    disposeGroup(this.eyesGroup);
    disposeGroup(this.gizmosGroup);

    if (this.upperJawBone) {
      this.upperJawBone.parent?.remove(this.upperJawBone);
      this.upperJawBone = null;
    }
    if (this.lowerJawBone) {
      this.lowerJawBone.parent?.remove(this.lowerJawBone);
      this.lowerJawBone = null;
    }
    if (this.anchorRoot) {
      this.anchorRoot.parent?.remove(this.anchorRoot);
      this.anchorRoot = null;
    }

    this.eyeTexture?.dispose();
    this.eyeTexture = null;
    this.eyeMaterial?.dispose();
    this.eyeMaterial = null;
    this.eyelidMaterial?.dispose();
    this.eyelidMaterial = null;
    this.mouthMaterials.forEach((m) => m.dispose());
    this.mouthMaterials = [];

    this.eyesGroup = null;
    this.eyeAssemblies = [];
    this.mouthCavityGroup = null;
    this.upperTeethGroup = null;
    this.lowerTeethGroup = null;
    this.gizmosGroup = null;
    this.gizmos.clear();
    this.headBone = null;

    this.stats = {
      headBoneName: null,
      upperJawBoneInjected: false,
      lowerJawBoneInjected: false,
      upperJawVertexCount: 0,
      lowerJawVertexCount: 0,
      totalHeadVertexCount: 0,
      skinnedMeshCount: 0,
      eyesSpawned: false,
      mouthInternalsSpawned: false,
    };
  }

  public dispose() {
    this.teardown();
  }
}

export function getUnusedVectorRef(): THREE.Vector3 {
  // Keeps lint clean for shared scratch helpers if extended later
  return _vD.set(0, 0, 0);
}
export function getUnusedMatrixRef(): THREE.Matrix4 {
  return _mHeadWorldInv.identity();
}
export function getUnusedQuatRef(): THREE.Quaternion {
  return _qAnchorWorldInv.identity();
}
