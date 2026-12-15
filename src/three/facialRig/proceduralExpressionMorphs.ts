import * as THREE from 'three';
import type {
  FaceAnchorPoint,
  FaceExpressionLandmarkId,
  FaceExpressionLandmarks,
  ProceduralFaceRigSettings,
} from '../../types/motion';
import { normalizeFaceParams, type FaceParams } from '../animation/voiceDirector';

export const PROC_MORPH_NAMES = [
  'proc_browInnerUp',
  'proc_browInnerDown',
  'proc_browMidUp',
  'proc_browMidDown',
  'proc_browOuterUp',
  'proc_browOuterDown',
  'proc_mouthSmile',
  'proc_mouthFrown',
  'proc_mouthWide',
  'proc_mouthPucker',
  'proc_upperLipLift',
  'proc_lowerLipDrop',
  'proc_cheekPuff',
  'proc_nostrilFlare',
] as const;

export type ProcMorphName = (typeof PROC_MORPH_NAMES)[number];

export interface ExpressionLandmarkVisualMeta {
  id: FaceExpressionLandmarkId;
  label: string;
  shortLabel: string;
  group: 'brow' | 'mouth' | 'noseCheek';
  colorHex: string;
  mirrorPair?: FaceExpressionLandmarkId;
  midline?: boolean;
}

export const EXPRESSION_LANDMARK_META: ExpressionLandmarkVisualMeta[] = [
  {
    id: 'browInnerL',
    label: 'Brow Inner L',
    shortLabel: 'Brow In L',
    group: 'brow',
    colorHex: '#A78BFA',
    mirrorPair: 'browInnerR',
  },
  {
    id: 'browMidL',
    label: 'Brow Arch L',
    shortLabel: 'Brow Mid L',
    group: 'brow',
    colorHex: '#C084FC',
    mirrorPair: 'browMidR',
  },
  {
    id: 'browOuterL',
    label: 'Brow Outer L',
    shortLabel: 'Brow Out L',
    group: 'brow',
    colorHex: '#E879F9',
    mirrorPair: 'browOuterR',
  },
  {
    id: 'browInnerR',
    label: 'Brow Inner R',
    shortLabel: 'Brow In R',
    group: 'brow',
    colorHex: '#818CF8',
    mirrorPair: 'browInnerL',
  },
  {
    id: 'browMidR',
    label: 'Brow Arch R',
    shortLabel: 'Brow Mid R',
    group: 'brow',
    colorHex: '#93C5FD',
    mirrorPair: 'browMidL',
  },
  {
    id: 'browOuterR',
    label: 'Brow Outer R',
    shortLabel: 'Brow Out R',
    group: 'brow',
    colorHex: '#60A5FA',
    mirrorPair: 'browOuterL',
  },
  {
    id: 'mouthCornerL',
    label: 'Mouth Corner L',
    shortLabel: 'Corner L',
    group: 'mouth',
    colorHex: '#FB7185',
    mirrorPair: 'mouthCornerR',
  },
  {
    id: 'mouthCornerR',
    label: 'Mouth Corner R',
    shortLabel: 'Corner R',
    group: 'mouth',
    colorHex: '#F472B6',
    mirrorPair: 'mouthCornerL',
  },
  {
    id: 'upperLipMid',
    label: 'Upper Lip Mid',
    shortLabel: 'Upper Lip',
    group: 'mouth',
    colorHex: '#FBBF24',
    midline: true,
  },
  {
    id: 'lowerLipMid',
    label: 'Lower Lip Mid',
    shortLabel: 'Lower Lip',
    group: 'mouth',
    colorHex: '#F97316',
    midline: true,
  },
  {
    id: 'nostrilL',
    label: 'Nostril L',
    shortLabel: 'Nostril L',
    group: 'noseCheek',
    colorHex: '#2DD4BF',
    mirrorPair: 'nostrilR',
  },
  {
    id: 'nostrilR',
    label: 'Nostril R',
    shortLabel: 'Nostril R',
    group: 'noseCheek',
    colorHex: '#34D399',
    mirrorPair: 'nostrilL',
  },
  {
    id: 'cheekL',
    label: 'Cheek L',
    shortLabel: 'Cheek L',
    group: 'noseCheek',
    colorHex: '#FDBA74',
    mirrorPair: 'cheekR',
  },
  {
    id: 'cheekR',
    label: 'Cheek R',
    shortLabel: 'Cheek R',
    group: 'noseCheek',
    colorHex: '#FDE047',
    mirrorPair: 'cheekL',
  },
];

export const EXPRESSION_LANDMARK_IDS: FaceExpressionLandmarkId[] = EXPRESSION_LANDMARK_META.map(
  (m) => m.id
);

const round4 = (n: number) => Math.round(n * 10000) / 10000;

function cloneAnchor(a: FaceAnchorPoint): FaceAnchorPoint {
  return {
    position: [a.position[0], a.position[1], a.position[2]],
    radius: a.radius,
  };
}

export function cloneExpressionLandmarks(
  src?: FaceExpressionLandmarks
): FaceExpressionLandmarks | undefined {
  if (!src) return undefined;
  return {
    browInnerL: cloneAnchor(src.browInnerL),
    browMidL: cloneAnchor(src.browMidL),
    browOuterL: cloneAnchor(src.browOuterL),
    browInnerR: cloneAnchor(src.browInnerR),
    browMidR: cloneAnchor(src.browMidR),
    browOuterR: cloneAnchor(src.browOuterR),
    mouthCornerL: cloneAnchor(src.mouthCornerL),
    mouthCornerR: cloneAnchor(src.mouthCornerR),
    upperLipMid: cloneAnchor(src.upperLipMid),
    lowerLipMid: cloneAnchor(src.lowerLipMid),
    nostrilL: cloneAnchor(src.nostrilL),
    nostrilR: cloneAnchor(src.nostrilR),
    cheekL: cloneAnchor(src.cheekL),
    cheekR: cloneAnchor(src.cheekR),
  };
}

/**
 * Derive well-proportioned default expression landmarks from the 5 core rig anchors
 * (Eye_L, Eye_R, Upper/Lower Jaw Pivots, Mouth Cavity).
 */
export function deriveLandmarksFromCoreAnchors(
  cfg: Pick<ProceduralFaceRigSettings, 'eyeL' | 'eyeR' | 'mouthCavity'>
): FaceExpressionLandmarks {
  const eyeX = Math.max(0.02, Math.abs(cfg.eyeL.position[0]));
  const eyeY = cfg.eyeL.position[1];
  const eyeZ = cfg.eyeL.position[2];
  const eyeR = Math.max(0.012, cfg.eyeL.radius);

  const mX = cfg.mouthCavity.position[0];
  const mY = cfg.mouthCavity.position[1];
  const mZ = cfg.mouthCavity.position[2];
  const mW = Math.max(0.025, cfg.mouthCavity.scale[0]);
  const mH = Math.max(0.015, cfg.mouthCavity.scale[1]);
  const mD = Math.max(0.025, cfg.mouthCavity.scale[2]);

  const browY = eyeY + eyeR * 1.38;
  const browZ = eyeZ + eyeR * 0.45;
  const browRad = round4(Math.max(0.028, eyeR * 1.65));

  const cornerX = round4(Math.max(eyeX * 0.85, mW * 0.92));
  const cornerY = round4(mY + mH * 0.04);
  const cornerZ = round4(mZ + mD * 0.34);
  const lipFrontZ = round4(mZ + mD * 0.62);
  const lipRad = round4(Math.max(0.028, mW * 0.72));

  // Nostril sits between eyes and upper lip (forward on snout if snouted)
  const noseX = round4(Math.max(0.014, eyeX * 0.38));
  const noseY = round4(mY + (eyeY - mY) * 0.36);
  const noseZ = round4(Math.max(eyeZ, lipFrontZ) + eyeR * 0.18);
  const noseRad = round4(Math.max(0.022, eyeR * 1.15));

  // Cheeks sit below/outside the eyes and beside the mouth corners
  const cheekX = round4(Math.max(eyeX * 1.28, cornerX * 1.18));
  const cheekY = round4(mY + (eyeY - mY) * 0.46);
  const cheekZ = round4((eyeZ + cornerZ) * 0.52);
  const cheekRad = round4(Math.max(0.045, eyeR * 2.4));

  const makeL = (x: number, y: number, z: number, radius: number): FaceAnchorPoint => ({
    position: [round4(x), round4(y), round4(z)],
    radius,
  });
  const makeR = (a: FaceAnchorPoint): FaceAnchorPoint => ({
    position: [round4(-a.position[0]), a.position[1], a.position[2]],
    radius: a.radius,
  });

  const browInnerL = makeL(eyeX * 0.42, browY - eyeR * 0.08, browZ + eyeR * 0.14, browRad);
  const browMidL = makeL(eyeX * 1.0, browY + eyeR * 0.16, browZ + eyeR * 0.06, browRad);
  const browOuterL = makeL(eyeX * 1.52, browY - eyeR * 0.06, browZ - eyeR * 0.22, browRad);

  const mouthCornerL = makeL(cornerX, cornerY, cornerZ, lipRad);
  const upperLipMid = makeL(mX, mY + mH * 0.48, lipFrontZ, lipRad);
  const lowerLipMid = makeL(mX, mY - mH * 0.48, lipFrontZ - mD * 0.06, lipRad);
  const nostrilL = makeL(noseX, noseY, noseZ, noseRad);
  const cheekL = makeL(cheekX, cheekY, cheekZ, cheekRad);

  return {
    browInnerL,
    browMidL,
    browOuterL,
    browInnerR: makeR(browInnerL),
    browMidR: makeR(browMidL),
    browOuterR: makeR(browOuterL),
    mouthCornerL,
    mouthCornerR: makeR(mouthCornerL),
    upperLipMid,
    lowerLipMid,
    nostrilL,
    nostrilR: makeR(nostrilL),
    cheekL,
    cheekR: makeR(cheekL),
  };
}

export function ensureExpressionLandmarks(
  cfg: Pick<ProceduralFaceRigSettings, 'eyeL' | 'eyeR' | 'mouthCavity' | 'landmarks'>
): FaceExpressionLandmarks {
  const fallback = deriveLandmarksFromCoreAnchors(cfg);
  if (!cfg.landmarks) return fallback;
  return {
    browInnerL: cfg.landmarks.browInnerL ? cloneAnchor(cfg.landmarks.browInnerL) : fallback.browInnerL,
    browMidL: cfg.landmarks.browMidL ? cloneAnchor(cfg.landmarks.browMidL) : fallback.browMidL,
    browOuterL: cfg.landmarks.browOuterL ? cloneAnchor(cfg.landmarks.browOuterL) : fallback.browOuterL,
    browInnerR: cfg.landmarks.browInnerR ? cloneAnchor(cfg.landmarks.browInnerR) : fallback.browInnerR,
    browMidR: cfg.landmarks.browMidR ? cloneAnchor(cfg.landmarks.browMidR) : fallback.browMidR,
    browOuterR: cfg.landmarks.browOuterR ? cloneAnchor(cfg.landmarks.browOuterR) : fallback.browOuterR,
    mouthCornerL: cfg.landmarks.mouthCornerL
      ? cloneAnchor(cfg.landmarks.mouthCornerL)
      : fallback.mouthCornerL,
    mouthCornerR: cfg.landmarks.mouthCornerR
      ? cloneAnchor(cfg.landmarks.mouthCornerR)
      : fallback.mouthCornerR,
    upperLipMid: cfg.landmarks.upperLipMid
      ? cloneAnchor(cfg.landmarks.upperLipMid)
      : fallback.upperLipMid,
    lowerLipMid: cfg.landmarks.lowerLipMid
      ? cloneAnchor(cfg.landmarks.lowerLipMid)
      : fallback.lowerLipMid,
    nostrilL: cfg.landmarks.nostrilL ? cloneAnchor(cfg.landmarks.nostrilL) : fallback.nostrilL,
    nostrilR: cfg.landmarks.nostrilR ? cloneAnchor(cfg.landmarks.nostrilR) : fallback.nostrilR,
    cheekL: cfg.landmarks.cheekL ? cloneAnchor(cfg.landmarks.cheekL) : fallback.cheekL,
    cheekR: cfg.landmarks.cheekR ? cloneAnchor(cfg.landmarks.cheekR) : fallback.cheekR,
  };
}

/**
 * Snap derived landmarks onto the actual front head vertex cloud (in character-aligned Head-origin space)
 * so every auto-fitted brow, lip, nostril, and cheek marker rests right on the character's skin surface.
 */
export function snapLandmarksToHeadVertices(
  landmarks: FaceExpressionLandmarks,
  headVertsAnchorSpace: THREE.Vector3[]
): FaceExpressionLandmarks {
  if (headVertsAnchorSpace.length < 16) return landmarks;

  const snapSingle = (pt: FaceAnchorPoint, preferFrontZ = true): FaceAnchorPoint => {
    const [tx, ty, tz] = pt.position;
    const searchRad = Math.max(0.03, pt.radius * 1.15);
    let bestV: THREE.Vector3 | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < headVertsAnchorSpace.length; i++) {
      const v = headVertsAnchorSpace[i];
      const dx = v.x - tx;
      const dy = v.y - ty;
      const dz = v.z - tz;
      const xyDistSq = dx * dx + dy * dy;
      if (xyDistSq > searchRad * searchRad * 2.2) continue;
      // Prefer points close in X/Y and near or on the frontmost Z surface
      const zBias = preferFrontZ ? (v.z < tz - searchRad ? 3.5 : 0.45) : 0.9;
      const score = xyDistSq + dz * dz * zBias - (preferFrontZ ? v.z * 0.008 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestV = v;
      }
    }

    if (!bestV) return pt;
    // Blend Z strongly to surface while keeping clean symmetrical X/Y alignment
    return {
      position: [
        round4(tx * 0.65 + bestV.x * 0.35),
        round4(ty * 0.65 + bestV.y * 0.35),
        round4(bestV.z),
      ],
      radius: pt.radius,
    };
  };

  const mirrorR = (a: FaceAnchorPoint): FaceAnchorPoint => ({
    position: [round4(-a.position[0]), a.position[1], a.position[2]],
    radius: a.radius,
  });

  const browInnerL = snapSingle(landmarks.browInnerL);
  const browMidL = snapSingle(landmarks.browMidL);
  const browOuterL = snapSingle(landmarks.browOuterL);
  const mouthCornerL = snapSingle(landmarks.mouthCornerL);
  const upperLipMid = snapSingle(landmarks.upperLipMid);
  upperLipMid.position[0] = 0;
  const lowerLipMid = snapSingle(landmarks.lowerLipMid);
  lowerLipMid.position[0] = 0;
  const nostrilL = snapSingle(landmarks.nostrilL);
  const cheekL = snapSingle(landmarks.cheekL);

  return {
    browInnerL,
    browMidL,
    browOuterL,
    browInnerR: mirrorR(browInnerL),
    browMidR: mirrorR(browMidL),
    browOuterR: mirrorR(browOuterL),
    mouthCornerL,
    mouthCornerR: mirrorR(mouthCornerL),
    upperLipMid,
    lowerLipMid,
    nostrilL,
    nostrilR: mirrorR(nostrilL),
    cheekL,
    cheekR: mirrorR(cheekL),
  };
}

/** Smooth C2 quintic falloff: 1 at d=0, smoothly 0 at d>=1 with zero first/second derivative at edges */
function smoothFalloff(dNorm: number): number {
  if (dNorm <= 0) return 1;
  if (dNorm >= 1) return 0;
  const t = 1 - dNorm;
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Quadratic Bezier interpolation across 3 control points: p0 (u=0), p1 (u=0.5), p2 (u=1). */
function evalQuadCurveThroughMid(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  u: number,
  out: [number, number, number]
) {
  // Control point C chosen so Bezier passes strictly through p1 at u=0.5: C = 2*p1 - 0.5*(p0 + p2)
  const cx = 2 * p1[0] - 0.5 * (p0[0] + p2[0]);
  const cy = 2 * p1[1] - 0.5 * (p0[1] + p2[1]);
  const cz = 2 * p1[2] - 0.5 * (p0[2] + p2[2]);
  const inv = 1 - u;
  out[0] = inv * inv * p0[0] + 2 * inv * u * cx + u * u * p2[0];
  out[1] = inv * inv * p0[1] + 2 * inv * u * cy + u * u * p2[1];
  out[2] = inv * inv * p0[2] + 2 * inv * u * cz + u * u * p2[2];
}

interface CurveSample {
  x: number;
  y: number;
  z: number;
  u: number;
  r: number;
}

function sampleCurve3(
  a: FaceAnchorPoint,
  b: FaceAnchorPoint,
  c: FaceAnchorPoint,
  steps = 12
): CurveSample[] {
  const out: CurveSample[] = [];
  const tmp: [number, number, number] = [0, 0, 0];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    evalQuadCurveThroughMid(a.position, b.position, c.position, u, tmp);
    const r =
      u < 0.5
        ? a.radius + (b.radius - a.radius) * (u * 2)
        : b.radius + (c.radius - b.radius) * ((u - 0.5) * 2);
    out.push({ x: tmp[0], y: tmp[1], z: tmp[2], u, r: Math.max(0.015, r) });
  }
  return out;
}

function closestOnCurve(
  vx: number,
  vy: number,
  vz: number,
  samples: CurveSample[]
): { dist: number; u: number; r: number } {
  let bestDistSq = Infinity;
  let bestU = 0;
  let bestR = samples[0].r;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dx = vx - s.x;
    const dy = vy - s.y;
    const dz = vz - s.z;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestU = s.u;
      bestR = s.r;
    }
  }
  return { dist: Math.sqrt(bestDistSq), u: bestU, r: bestR };
}

export interface BakedExpressionMorphBinding {
  mesh: THREE.SkinnedMesh;
  indices: Partial<Record<ProcMorphName, number>>;
}

/**
 * Bakes 14 smooth, curve-coupled procedural expression blendshapes onto a head SkinnedMesh's cloned geometry.
 * Every eyebrow knot blends smoothly along its 3-point quadratic brow curve, and mouth corners couple
 * smoothly along both lip arches and into the lower cheeks so expressions never pinch or mangle vertices.
 */
export function bakeProceduralExpressionMorphsOnMesh(
  sm: THREE.SkinnedMesh,
  clonedGeo: THREE.BufferGeometry,
  headRegionBoneIndices: Set<number>,
  anchorWorldMatrix: THREE.Matrix4,
  anchorWorldInv: THREE.Matrix4,
  cfg: ProceduralFaceRigSettings
): { binding: BakedExpressionMorphBinding | null; activeVertexCount: number } {
  const posAttr = clonedGeo.attributes.position;
  const idxAttr = clonedGeo.attributes.skinIndex;
  const wtAttr = clonedGeo.attributes.skinWeight;
  if (!posAttr || !idxAttr || !wtAttr) {
    return { binding: null, activeVertexCount: 0 };
  }

  // Ensure vertex normals exist for normal-aware cheek puff & nostril flare
  if (!clonedGeo.attributes.normal) {
    clonedGeo.computeVertexNormals();
  }
  const normAttr = clonedGeo.attributes.normal;

  const landmarks = ensureExpressionLandmarks(cfg);
  const vertCount = posAttr.count;

  // Matrices to move between mesh-local space and character-aligned Head-origin (anchor) space
  const meshToAnchor = anchorWorldInv.clone().multiply(sm.matrixWorld);
  const anchorToMesh = meshToAnchor.clone().invert();
  // Pure linear (rotation + scale, no translation) matrix for transforming displacement deltas back to mesh local space
  const deltaAnchorToMesh = new THREE.Matrix3().setFromMatrix4(anchorToMesh);
  const normalMeshToAnchor = new THREE.Matrix3().getNormalMatrix(meshToAnchor);

  // Sample smooth 3-point curves for both brows and upper/lower lips
  const browCurveL = sampleCurve3(landmarks.browInnerL, landmarks.browMidL, landmarks.browOuterL, 12);
  const browCurveR = sampleCurve3(landmarks.browInnerR, landmarks.browMidR, landmarks.browOuterR, 12);
  const upperLipCurve = sampleCurve3(
    landmarks.mouthCornerL,
    landmarks.upperLipMid,
    landmarks.mouthCornerR,
    14
  );
  const lowerLipCurve = sampleCurve3(
    landmarks.mouthCornerL,
    landmarks.lowerLipMid,
    landmarks.mouthCornerR,
    14
  );

  // Proportional displacement amplitudes derived from character head dimensions (scales automatically to any GLB!)
  const eyeScale = Math.max(0.015, (cfg.eyeL.radius + cfg.eyeR.radius) * 0.5);
  const mouthHalfW = Math.max(
    0.02,
    Math.abs(landmarks.mouthCornerL.position[0] - landmarks.mouthCornerR.position[0]) * 0.5
  );
  const browAmpY = eyeScale * 0.72;
  const browFurrowX = eyeScale * 0.28;
  const browBulgeZ = eyeScale * 0.16;
  const mouthCornerAmpY = mouthHalfW * 0.36;
  const mouthWideAmpX = mouthHalfW * 0.26;
  const mouthPuckerAmpZ = mouthHalfW * 0.28;
  const lipMidAmpY = mouthHalfW * 0.26;
  const cheekPuffAmp = eyeScale * 0.72;
  const nostrilFlareAmp = eyeScale * 0.38;

  // Eye protection guard so brow morphs never drag the lower eye socket or eyeball region
  const eyeMinY = Math.min(cfg.eyeL.position[1], cfg.eyeR.position[1]);
  const eyeCenterZ = Math.min(cfg.eyeL.position[2], cfg.eyeR.position[2]) - eyeScale * 1.4;
  const mouthCenterY = (landmarks.upperLipMid.position[1] + landmarks.lowerLipMid.position[1]) * 0.5;

  const isRelative =
    clonedGeo.morphAttributes.position && clonedGeo.morphAttributes.position.length > 0
      ? clonedGeo.morphTargetsRelative
      : true;
  if (!clonedGeo.morphAttributes.position || clonedGeo.morphAttributes.position.length === 0) {
    clonedGeo.morphTargetsRelative = true;
  }

  // Allocate 14 delta arrays in mesh-local space
  const deltaArrays: Record<ProcMorphName, Float32Array> = {} as Record<ProcMorphName, Float32Array>;
  for (const name of PROC_MORPH_NAMES) {
    const arr = new Float32Array(vertCount * 3);
    if (!isRelative) {
      for (let v = 0; v < vertCount; v++) {
        arr[v * 3] = posAttr.getX(v);
        arr[v * 3 + 1] = posAttr.getY(v);
        arr[v * 3 + 2] = posAttr.getZ(v);
      }
    }
    deltaArrays[name] = arr;
  }

  const vLocal = new THREE.Vector3();
  const vAnchor = new THREE.Vector3();
  const nAnchor = new THREE.Vector3();
  const dAnchor = new THREE.Vector3();
  const dLocal = new THREE.Vector3();

  const addDelta = (name: ProcMorphName, vIdx: number, dx: number, dy: number, dz: number) => {
    if (Math.abs(dx) < 1e-7 && Math.abs(dy) < 1e-7 && Math.abs(dz) < 1e-7) return;
    dAnchor.set(dx, dy, dz);
    dLocal.copy(dAnchor).applyMatrix3(deltaAnchorToMesh);
    const arr = deltaArrays[name];
    arr[vIdx * 3] += dLocal.x;
    arr[vIdx * 3 + 1] += dLocal.y;
    arr[vIdx * 3 + 2] += dLocal.z;
  };

  let activeVertexCount = 0;

  const cheekLPos = landmarks.cheekL.position;
  const cheekRPos = landmarks.cheekR.position;
  const cheekRad = Math.max(0.03, (landmarks.cheekL.radius + landmarks.cheekR.radius) * 0.5);

  const nostrilLPos = landmarks.nostrilL.position;
  const nostrilRPos = landmarks.nostrilR.position;
  const nostrilRad = Math.max(0.018, (landmarks.nostrilL.radius + landmarks.nostrilR.radius) * 0.5);

  for (let v = 0; v < vertCount; v++) {
    // Only deform vertices weighted to the Head region (never torso/neck/arms!)
    let headWeight = 0;
    const i0 = idxAttr.getX(v);
    const i1 = idxAttr.getY(v);
    const i2 = idxAttr.getZ(v);
    const i3 = idxAttr.getW(v);
    if (headRegionBoneIndices.has(i0)) headWeight += wtAttr.getX(v);
    if (headRegionBoneIndices.has(i1)) headWeight += wtAttr.getY(v);
    if (headRegionBoneIndices.has(i2)) headWeight += wtAttr.getZ(v);
    if (headRegionBoneIndices.has(i3)) headWeight += wtAttr.getW(v);
    if (headWeight < 0.25) continue;

    vLocal.set(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v));
    vAnchor.copy(vLocal).applyMatrix4(meshToAnchor);
    const vx = vAnchor.x;
    const vy = vAnchor.y;
    const vz = vAnchor.z;

    if (normAttr) {
      nAnchor
        .set(normAttr.getX(v), normAttr.getY(v), normAttr.getZ(v))
        .applyMatrix3(normalMeshToAnchor)
        .normalize();
    } else {
      nAnchor.set(0, 0, 1);
    }

    let touched = false;
    const hw = Math.min(1, headWeight);

    // ---------------------------------------------------------
    // 1. CONNECTED 3-POINT EYEBROW CURVES (Inner / Mid / Outer)
    // ---------------------------------------------------------
    if (vy > eyeMinY - eyeScale * 0.15 && vz > eyeCenterZ) {
      const sideSign = vx >= 0 ? 1 : -1;
      const curve = vx >= 0 ? browCurveL : browCurveR;
      const hit = closestOnCurve(vx, vy, vz, curve);
      // Soft radial envelope + guard against pulling below eye center
      const eyeGuard = THREE.MathUtils.smoothstep(vy, eyeMinY - eyeScale * 0.1, eyeMinY + eyeScale * 0.65);
      const env = smoothFalloff(hit.dist / (hit.r * 1.35)) * eyeGuard * hw;

      if (env > 1e-4) {
        touched = true;
        const u = hit.u; // 0 = inner, 0.5 = mid arch, 1 = outer tail
        // Smooth overlapping curve basis so neighboring brow points cooperate naturally:
        const wInner = Math.pow(Math.max(0, 1 - u), 1.35);
        const wMid = Math.pow(Math.sin(u * Math.PI), 1.15);
        const wOuter = Math.pow(Math.max(0, u), 1.35);

        // Inner brow up (sad/worried lift) & down (mad furrow + slight glabella pinch inward)
        addDelta(
          'proc_browInnerUp',
          v,
          -sideSign * browFurrowX * 0.22 * env * wInner,
          browAmpY * env * wInner,
          browBulgeZ * 0.35 * env * wInner
        );
        addDelta(
          'proc_browInnerDown',
          v,
          -sideSign * browFurrowX * 0.85 * env * wInner,
          -browAmpY * 0.88 * env * wInner,
          browBulgeZ * 0.7 * env * wInner
        );

        // Mid brow arch up & down (carries inner & outer smoothly via sin-bell)
        addDelta(
          'proc_browMidUp',
          v,
          0,
          browAmpY * 1.05 * env * wMid,
          browBulgeZ * 0.45 * env * wMid
        );
        addDelta(
          'proc_browMidDown',
          v,
          0,
          -browAmpY * 0.82 * env * wMid,
          browBulgeZ * 0.4 * env * wMid
        );

        // Outer brow lift & droop
        addDelta(
          'proc_browOuterUp',
          v,
          sideSign * browFurrowX * 0.2 * env * wOuter,
          browAmpY * 0.96 * env * wOuter,
          browBulgeZ * 0.25 * env * wOuter
        );
        addDelta(
          'proc_browOuterDown',
          v,
          -sideSign * browFurrowX * 0.15 * env * wOuter,
          -browAmpY * 0.8 * env * wOuter,
          0
        );
      }
    }

    // ---------------------------------------------------------
    // 2. CONNECTED MOUTH ARCH CURVES + CHEEK COUPLING
    // ---------------------------------------------------------
    const hitUp = closestOnCurve(vx, vy, vz, upperLipCurve);
    const hitLo = closestOnCurve(vx, vy, vz, lowerLipCurve);
    const bestLip = hitUp.dist <= hitLo.dist ? hitUp : hitLo;
    const lipEnv = smoothFalloff(bestLip.dist / (bestLip.r * 1.45)) * hw;

    // Normalized distance from midline (0 at center lip, 1 at left/right corner)
    const cornerT = Math.abs(bestLip.u * 2 - 1);
    const sideSign = vx >= 0 ? 1 : -1;

    // Cheek distance for Duchenne smile coupling + Cheek Puff
    const dCheekL = Math.hypot(vx - cheekLPos[0], vy - cheekLPos[1], vz - cheekLPos[2]);
    const dCheekR = Math.hypot(vx - cheekRPos[0], vy - cheekRPos[1], vz - cheekRPos[2]);
    const cheekDist = Math.min(dCheekL, dCheekR);
    const cheekSide = dCheekL <= dCheekR ? 1 : -1;
    const cheekEnv = smoothFalloff(cheekDist / (cheekRad * 1.25)) * hw;

    if (lipEnv > 1e-4) {
      touched = true;
      // Smooth curve coupling: corners lead (100%) while neighboring lip segments curve smoothly along (~24% at mid)
      const cornerCurveW = 0.22 + 0.78 * Math.pow(cornerT, 1.25);
      // Mid-lip bell: peaks at center (100%), cleanly drops to 0 at corners
      const midBellW = Math.pow(Math.max(0, 1 - cornerT), 1.35);

      // Smile: curved upward corner lift + subtle outward stretch + wrap back along cheek contour
      addDelta(
        'proc_mouthSmile',
        v,
        sideSign * mouthWideAmpX * 0.52 * lipEnv * cornerCurveW,
        mouthCornerAmpY * 1.05 * lipEnv * cornerCurveW,
        -mouthPuckerAmpZ * 0.32 * lipEnv * Math.pow(cornerT, 1.4)
      );

      // Frown: curved downward corner pull + slight inward contraction
      addDelta(
        'proc_mouthFrown',
        v,
        -sideSign * mouthWideAmpX * 0.25 * lipEnv * cornerCurveW,
        -mouthCornerAmpY * 0.95 * lipEnv * cornerCurveW,
        -mouthPuckerAmpZ * 0.12 * lipEnv * cornerCurveW
      );

      // Wide stretch: lateral grin stretch along mouth curve
      addDelta(
        'proc_mouthWide',
        v,
        sideSign * mouthWideAmpX * 1.05 * lipEnv * (0.15 + 0.85 * cornerT),
        mouthCornerAmpY * 0.14 * lipEnv * cornerT,
        -mouthPuckerAmpZ * 0.22 * lipEnv * cornerT
      );

      // Pucker / Narrow: draw corners toward midline X=0 and project mid-lips gently forward
      addDelta(
        'proc_mouthPucker',
        v,
        -vx * 0.34 * lipEnv * (0.35 + 0.65 * cornerT),
        0,
        mouthPuckerAmpZ * 0.95 * lipEnv * (0.45 + 0.55 * midBellW)
      );

      // Upper lip lift (sneer/arch) — isolated smoothly to upper lip region
      const upRegion = THREE.MathUtils.smoothstep(
        vy,
        mouthCenterY - bestLip.r * 0.22,
        mouthCenterY + bestLip.r * 0.32
      );
      const upEnv = smoothFalloff(hitUp.dist / (hitUp.r * 1.35)) * upRegion * hw;
      if (upEnv > 1e-4) {
        const upMidBell = Math.pow(Math.max(0, 1 - Math.abs(hitUp.u * 2 - 1)), 1.2);
        addDelta(
          'proc_upperLipLift',
          v,
          0,
          lipMidAmpY * 1.05 * upEnv * (0.2 + 0.8 * upMidBell),
          mouthPuckerAmpZ * 0.28 * upEnv * upMidBell
        );
      }

      // Lower lip drop / pout — isolated smoothly to lower lip region
      const loRegion =
        1 -
        THREE.MathUtils.smoothstep(
          vy,
          mouthCenterY - bestLip.r * 0.32,
          mouthCenterY + bestLip.r * 0.22
        );
      const loEnv = smoothFalloff(hitLo.dist / (hitLo.r * 1.35)) * loRegion * hw;
      if (loEnv > 1e-4) {
        const loMidBell = Math.pow(Math.max(0, 1 - Math.abs(hitLo.u * 2 - 1)), 1.2);
        addDelta(
          'proc_lowerLipDrop',
          v,
          0,
          -lipMidAmpY * 1.15 * loEnv * (0.18 + 0.82 * loMidBell),
          mouthPuckerAmpZ * 0.22 * loEnv * loMidBell
        );
      }
    }

    // ---------------------------------------------------------
    // 3. CHEEK PUFF & SMILE CHEEK-APPLE COUPLING
    // ---------------------------------------------------------
    if (cheekEnv > 1e-4) {
      touched = true;
      // Soft outward normal + lateral/forward balloon inflation
      const outX = nAnchor.x * 0.55 + cheekSide * 0.45;
      const outY = nAnchor.y * 0.3;
      const outZ = Math.max(0.2, nAnchor.z) * 0.65;
      addDelta(
        'proc_cheekPuff',
        v,
        outX * cheekPuffAmp * cheekEnv,
        outY * cheekPuffAmp * 0.4 * cheekEnv,
        outZ * cheekPuffAmp * 0.85 * cheekEnv
      );

      // Coupled zygomatic cheek raise during smiles so smiling looks genuinely alive
      addDelta(
        'proc_mouthSmile',
        v,
        cheekSide * cheekPuffAmp * 0.14 * cheekEnv,
        cheekPuffAmp * 0.42 * cheekEnv,
        cheekPuffAmp * 0.22 * cheekEnv
      );
    }

    // ---------------------------------------------------------
    // 4. NOSTRIL FLARE
    // ---------------------------------------------------------
    const dNosL = Math.hypot(vx - nostrilLPos[0], vy - nostrilLPos[1], vz - nostrilLPos[2]);
    const dNosR = Math.hypot(vx - nostrilRPos[0], vy - nostrilRPos[1], vz - nostrilRPos[2]);
    const nosDist = Math.min(dNosL, dNosR);
    const nosSide = dNosL <= dNosR ? 1 : -1;
    const nosEnv = smoothFalloff(nosDist / (nostrilRad * 1.35)) * hw;
    if (nosEnv > 1e-4) {
      touched = true;
      addDelta(
        'proc_nostrilFlare',
        v,
        nosSide * nostrilFlareAmp * 1.0 * nosEnv,
        nostrilFlareAmp * 0.45 * nosEnv,
        nostrilFlareAmp * 0.35 * nosEnv
      );
    }

    if (touched) activeVertexCount++;
  }

  // Attach baked morph buffers onto clonedGeo (preserving any existing native morphs!)
  if (!clonedGeo.morphAttributes.position) {
    clonedGeo.morphAttributes.position = [];
  }
  // Remove any stale proc_ attributes before appending
  clonedGeo.morphAttributes.position = clonedGeo.morphAttributes.position.filter(
    (attr) => !attr.name || !attr.name.startsWith('proc_')
  );

  const indices: Partial<Record<ProcMorphName, number>> = {};
  for (const name of PROC_MORPH_NAMES) {
    const attr = new THREE.Float32BufferAttribute(deltaArrays[name], 3);
    attr.name = name;
    const morphIdx = clonedGeo.morphAttributes.position.length;
    clonedGeo.morphAttributes.position.push(attr);
    indices[name] = morphIdx;
  }

  // Refresh mesh morphTargetDictionary & morphTargetInfluences cleanly for WebGPU SkinningNode/MorphTargetNode
  sm.updateMorphTargets();
  if (sm.morphTargetDictionary) {
    for (const name of PROC_MORPH_NAMES) {
      const idx = indices[name];
      if (idx !== undefined) {
        sm.morphTargetDictionary[name] = idx;
      }
    }
  }

  return {
    binding: { mesh: sm, indices },
    activeVertexCount,
  };
}

/**
 * Evaluates target weights for all 14 procedural expression blendshapes from FaceParams,
 * respecting the `attachMouth` toggle and gracefully attenuating mouth expression during active speech.
 */
export function resolveExpressionMorphTargets(
  rawFace: FaceParams | null | undefined,
  options?: {
    strength?: number;
    speechOpenEnergy?: number;
  }
): Record<ProcMorphName, number> {
  const out: Record<ProcMorphName, number> = {
    proc_browInnerUp: 0,
    proc_browInnerDown: 0,
    proc_browMidUp: 0,
    proc_browMidDown: 0,
    proc_browOuterUp: 0,
    proc_browOuterDown: 0,
    proc_mouthSmile: 0,
    proc_mouthFrown: 0,
    proc_mouthWide: 0,
    proc_mouthPucker: 0,
    proc_upperLipLift: 0,
    proc_lowerLipDrop: 0,
    proc_cheekPuff: 0,
    proc_nostrilFlare: 0,
  };
  if (!rawFace) return out;

  const f = normalizeFaceParams(rawFace);
  const strength = THREE.MathUtils.clamp(options?.strength ?? 1.0, 0.35, 1.85);
  const attachMouth = f.attachMouth !== false;
  // Slightly soften static expression mouth morphs while the character is actively articulating wide vowels
  const speechFade = 1 - THREE.MathUtils.clamp(options?.speechOpenEnergy ?? 0, 0, 1) * 0.42;
  const mouthScale = attachMouth ? strength * speechFade : 0;

  const bIn = THREE.MathUtils.clamp(f.browInner ?? 0, -1, 1);
  const bMid = THREE.MathUtils.clamp(f.browMid ?? 0, -1, 1);
  const bOut = THREE.MathUtils.clamp(f.browOuter ?? 0, -1, 1);

  out.proc_browInnerUp = Math.max(0, bIn) * strength;
  out.proc_browInnerDown = Math.max(0, -bIn) * strength;
  out.proc_browMidUp = Math.max(0, bMid) * strength;
  out.proc_browMidDown = Math.max(0, -bMid) * strength;
  out.proc_browOuterUp = Math.max(0, bOut) * strength;
  out.proc_browOuterDown = Math.max(0, -bOut) * strength;

  const mCorner = THREE.MathUtils.clamp(f.mouthCornerY ?? f.smile ?? 0, -1, 1);
  const mWidth = THREE.MathUtils.clamp(f.mouthWidth ?? 0, -1, 1);
  const uLip = THREE.MathUtils.clamp(f.upperLipLift ?? 0, -1, 1);
  const lLip = THREE.MathUtils.clamp(f.lowerLipDrop ?? 0, -1, 1);

  out.proc_mouthSmile = Math.max(0, mCorner) * mouthScale;
  out.proc_mouthFrown = Math.max(0, -mCorner) * mouthScale;
  out.proc_mouthWide = Math.max(0, mWidth) * mouthScale;
  out.proc_mouthPucker = Math.max(0, -mWidth) * mouthScale;
  out.proc_upperLipLift = THREE.MathUtils.clamp(uLip, -0.5, 1) * mouthScale;
  out.proc_lowerLipDrop = THREE.MathUtils.clamp(lLip, -0.5, 1) * mouthScale;

  out.proc_cheekPuff = THREE.MathUtils.clamp(f.cheekPuff ?? 0, -0.5, 1) * strength;
  out.proc_nostrilFlare = THREE.MathUtils.clamp(f.nostrilFlare ?? 0, 0, 1) * strength;

  return out;
}
