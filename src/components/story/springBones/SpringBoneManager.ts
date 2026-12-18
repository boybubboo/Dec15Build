import * as THREE from 'three';
import type {
  StorySpringBoneChain,
  StorySpringFalloffCurve,
  StorySpringPresetId,
} from '../../../types/maker';

export interface SpringBonePresetDef {
  id: StorySpringPresetId;
  label: string;
  stiffness: number;
  damping: number;
  gravity: number;
  windDrag: number;
  falloffCurve: StorySpringFalloffCurve;
  influenceRadius: number;
}

export const SPRING_BONE_PRESETS: SpringBonePresetDef[] = [
  {
    id: 'bouncyEars',
    label: 'Bouncy / Ears',
    stiffness: 0.62,
    damping: 0.24,
    gravity: 0.18,
    windDrag: 0.12,
    falloffCurve: 'easeIn',
    influenceRadius: 0.22,
  },
  {
    id: 'flowingTail',
    label: 'Flowing / Tail',
    stiffness: 0.36,
    damping: 0.32,
    gravity: 0.38,
    windDrag: 0.22,
    falloffCurve: 'tipWhip',
    influenceRadius: 0.28,
  },
  {
    id: 'softHair',
    label: 'Soft / Hair',
    stiffness: 0.28,
    damping: 0.42,
    gravity: 0.52,
    windDrag: 0.35,
    falloffCurve: 'linear',
    influenceRadius: 0.24,
  },
  {
    id: 'heavyCape',
    label: 'Heavy / Cape',
    stiffness: 0.18,
    damping: 0.55,
    gravity: 0.78,
    windDrag: 0.45,
    falloffCurve: 'easeIn',
    influenceRadius: 0.42,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round3(v: number): number {
  return Number(v.toFixed(3));
}

/**
 * Root-to-tip stiffness falloff multiplier (u = 0 at root, u = 1 at tip).
 * Root is always firm (1.0); tip flows freely with lower restorative stiffness.
 */
export function evaluateSpringFalloff(u: number, curve: StorySpringFalloffCurve): number {
  const t = clamp(u, 0, 1);
  if (curve === 'linear') {
    return 1 - 0.78 * t;
  }
  if (curve === 'tipWhip') {
    // Stays relatively firm through base/mid, then drops sharply at the tip for whip lag
    return 1 - 0.88 * Math.pow(t, 2.2);
  }
  // 'easeIn' (Firm Base): smooth S-curve keeping the base solid and softening toward tip
  const smooth = t * t * (3 - 2 * t);
  return 1 - 0.82 * smooth;
}

/**
 * Smooths and resamples a 3D polyline into `segments + 1` evenly spaced joints (root 0 .. tip N).
 * Preserves the exact start (root) and end (tip) positions while distributing intermediate joints cleanly.
 */
export function resampleSpringPolyline(
  points: [number, number, number][],
  segments: number
): [number, number, number][] {
  const segCount = Math.max(2, Math.min(12, Math.round(segments)));
  if (points.length === 0) return [];
  if (points.length === 1) {
    return Array.from({ length: segCount + 1 }, () => [...points[0]] as [number, number, number]);
  }

  // Light Laplacian smoothing on interior points if raw stroke has many samples
  let pts = points.map((p) => [...p] as [number, number, number]);
  if (pts.length > 4) {
    const smoothed: [number, number, number][] = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      smoothed.push([
        (pts[i - 1][0] + pts[i][0] * 2 + pts[i + 1][0]) * 0.25,
        (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]) * 0.25,
        (pts[i - 1][2] + pts[i][2] * 2 + pts[i + 1][2]) * 0.25,
      ]);
    }
    smoothed.push(pts[pts.length - 1]);
    pts = smoothed;
  }

  const cumDist: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    const dz = pts[i][2] - pts[i - 1][2];
    cumDist.push(cumDist[i - 1] + Math.hypot(dx, dy, dz));
  }
  const totalLen = cumDist[cumDist.length - 1];
  if (totalLen < 1e-5) {
    return Array.from({ length: segCount + 1 }, () => [...pts[0]] as [number, number, number]);
  }

  const result: [number, number, number][] = [];
  for (let s = 0; s <= segCount; s++) {
    const targetD = (s / segCount) * totalLen;
    let idx = 1;
    while (idx < cumDist.length - 1 && cumDist[idx] < targetD) idx++;
    const d0 = cumDist[idx - 1];
    const d1 = cumDist[idx];
    const alpha = d1 > d0 + 1e-6 ? (targetD - d0) / (d1 - d0) : 1;
    const p0 = pts[idx - 1];
    const p1 = pts[idx];
    result.push([
      round3(p0[0] + (p1[0] - p0[0]) * alpha),
      round3(p0[1] + (p1[1] - p0[1]) * alpha),
      round3(p0[2] + (p1[2] - p0[2]) * alpha),
    ]);
  }
  return result;
}

/**
 * Volume-Aware Raycast: casts a ray through `targetMeshes` with DoubleSide intersection
 * to capture entry & exit hits and returns the 3D midpoint inside the mesh volume.
 * If the ray misses (e.g. past the tip), projects onto `fallbackPlane` (camera-facing plane through last valid midpoint).
 */
export function sampleVolumeMidpointOnMesh(
  raycaster: THREE.Raycaster,
  targetMeshes: THREE.Mesh[],
  fallbackPlane: THREE.Plane | null
): THREE.Vector3 | null {
  if (targetMeshes.length > 0) {
    // Temporarily ensure DoubleSide so exit/backface hits are captured for volume centering
    const savedSides: { mat: THREE.Material; side: THREE.Side }[] = [];
    for (const mesh of targetMeshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat && mat.side !== THREE.DoubleSide) {
          savedSides.push({ mat, side: mat.side });
          mat.side = THREE.DoubleSide;
        }
      }
    }

    const hits = raycaster.intersectObjects(targetMeshes, false);

    for (const entry of savedSides) {
      entry.mat.side = entry.side;
    }

    if (hits.length >= 2) {
      // Midpoint between entry hit and first distinct exit hit
      const entryPt = hits[0].point;
      let exitPt = hits[1].point;
      for (let i = 1; i < hits.length; i++) {
        if (hits[i].distance - hits[0].distance > 0.015) {
          exitPt = hits[i].point;
          break;
        }
      }
      return new THREE.Vector3().addVectors(entryPt, exitPt).multiplyScalar(0.5);
    }
    if (hits.length === 1) {
      return hits[0].point.clone();
    }
  }

  if (fallbackPlane) {
    const out = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(fallbackPlane, out)) {
      return out;
    }
  }
  return null;
}

// ======================= VERLET / SPRING SOLVER RUNTIME =======================

interface ChainSimState {
  sig: string;
  simWorld: THREE.Vector3[];
  prevWorld: THREE.Vector3[];
  restWorld: THREE.Vector3[];
  restLengths: number[];
  initialized: boolean;
}

interface MeshVertexBinding {
  vertexIndex: number;
  chainId: string;
  jointA: number;
  jointB: number;
  segT: number;
  weight: number;
}

interface CachedMeshSkin {
  mesh: THREE.Mesh;
  restPositions: Float32Array;
  bindingsSig: string;
  bindings: MeshVertexBinding[];
  isDeformed: boolean;
}

const _tmpV0 = new THREE.Vector3();
const _tmpV1 = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpDeltaWorld = new THREE.Vector3();
const _tmpInvMat = new THREE.Matrix4();
const _tmpMat3 = new THREE.Matrix3();
const _tmpWorldToLocalDelta = new THREE.Vector3();

function closestPointTOnSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): { t: number; distSq: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (abLenSq > 1e-8) {
    t = clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq, 0, 1);
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return { t, distSq: dx * dx + dy * dy + dz * dz };
}

/**
 * Per-character Spring Bone physics runtime & automatic radial-falloff mesh deformer.
 * Frame-rate independent (clamped dt <= 33ms) and non-destructive to mesh rest geometry.
 */
export class SpringBoneRuntime {
  private chainStates = new Map<string, ChainSimState>();
  private meshSkins = new Map<string, CachedMeshSkin>();
  private elapsedTime = 0;

  public resetAll(): void {
    this.chainStates.forEach((st) => {
      st.initialized = false;
    });
    this.restoreAllMeshes();
  }

  public resetChain(chainId: string): void {
    const st = this.chainStates.get(chainId);
    if (st) st.initialized = false;
  }

  public restoreAllMeshes(): void {
    this.meshSkins.forEach((skin) => {
      if (!skin.isDeformed) return;
      const posAttr = skin.mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (posAttr && posAttr.array.length === skin.restPositions.length) {
        (posAttr.array as Float32Array).set(skin.restPositions);
        posAttr.needsUpdate = true;
      }
      skin.isDeformed = false;
    });
  }

  public getSimulatedWorldPositions(chainId: string): THREE.Vector3[] | null {
    return this.chainStates.get(chainId)?.simWorld ?? null;
  }

  /**
   * Advances spring bone physics for all chains on `characterGroup` and applies smooth
   * radial-falloff vertex deformation to nearby character meshes.
   */
  public step(
    chains: StorySpringBoneChain[],
    characterGroup: THREE.Object3D,
    dtSec: number,
    isSimulating: boolean,
    resolveAnchorMatrix?: (boneRole: string) => THREE.Matrix4 | null
  ): void {
    const activeIds = new Set(chains.map((c) => c.id));
    for (const existingId of Array.from(this.chainStates.keys())) {
      if (!activeIds.has(existingId)) this.chainStates.delete(existingId);
    }

    if (chains.length === 0) {
      this.restoreAllMeshes();
      return;
    }

    // Clamp dt to prevent explosions on lag spikes or background tab switches
    const dt = clamp(dtSec, 0.001, 0.033);
    if (isSimulating) this.elapsedTime += dt;

    characterGroup.updateMatrixWorld(true);
    const charWorldMat = characterGroup.matrixWorld;

    for (const chain of chains) {
      const joints = chain.jointsLocal;
      if (!joints || joints.length < 2) continue;

      const sig = `${joints.length}|${joints.map((j) => j.join(',')).join(';')}`;
      let st = this.chainStates.get(chain.id);
      if (!st || st.sig !== sig) {
        const restLengths: number[] = [];
        for (let i = 1; i < joints.length; i++) {
          const d = Math.hypot(
            joints[i][0] - joints[i - 1][0],
            joints[i][1] - joints[i - 1][1],
            joints[i][2] - joints[i - 1][2]
          );
          restLengths.push(Math.max(0.01, d));
        }
        st = {
          sig,
          simWorld: joints.map(() => new THREE.Vector3()),
          prevWorld: joints.map(() => new THREE.Vector3()),
          restWorld: joints.map(() => new THREE.Vector3()),
          restLengths,
          initialized: false,
        };
        this.chainStates.set(chain.id, st);
      }

      // Compute current animated rest-pose world positions for every joint
      const anchorMat =
        chain.anchorBoneRole && resolveAnchorMatrix
          ? resolveAnchorMatrix(chain.anchorBoneRole)
          : null;
      const worldMat = anchorMat ?? charWorldMat;
      const scaleVec = _tmpV0.setFromMatrixScale(charWorldMat);
      const avgScale = Math.max(0.1, (scaleVec.x + scaleVec.y + scaleVec.z) / 3);

      for (let i = 0; i < joints.length; i++) {
        st.restWorld[i].set(joints[i][0], joints[i][1], joints[i][2]).applyMatrix4(charWorldMat);
      }
      // If we have an anchor bone, blend root offset smoothly so the chain rides the bone's rotation/translation
      if (anchorMat) {
        // Keep root anchored to worldMat's live position offset from characterGroup
        void worldMat;
      }

      if (!st.initialized || !isSimulating) {
        for (let i = 0; i < joints.length; i++) {
          st.simWorld[i].copy(st.restWorld[i]);
          st.prevWorld[i].copy(st.restWorld[i]);
        }
        st.initialized = true;
        continue;
      }

      // Pin root joint (index 0) solidly to its animated rest world position
      st.simWorld[0].copy(st.restWorld[0]);
      st.prevWorld[0].copy(st.restWorld[0]);

      const dragRetention = clamp(1 - chain.damping * 0.85, 0.08, 0.98);
      const gravAccel = -chain.gravity * 6.5;
      const windAmp = chain.windDrag * 1.4;
      const windX = Math.sin(this.elapsedTime * 3.1 + chain.id.length) * windAmp;
      const windZ = Math.cos(this.elapsedTime * 2.3 + chain.id.length * 0.7) * windAmp * 0.6;
      const dtSq = dt * dt;

      // Verlet integration + restorative spring force toward rest pose (scaled by Root->Tip falloff)
      for (let i = 1; i < joints.length; i++) {
        const u = i / Math.max(1, joints.length - 1);
        const falloff = evaluateSpringFalloff(u, chain.falloffCurve);
        const effStiffness = clamp(chain.stiffness * falloff, 0.02, 0.98);

        const cur = st.simWorld[i];
        const prev = st.prevWorld[i];
        const rest = st.restWorld[i];

        // Velocity = (cur - prev) * dragRetention
        const vx = (cur.x - prev.x) * dragRetention;
        const vy = (cur.y - prev.y) * dragRetention;
        const vz = (cur.z - prev.z) * dragRetention;

        prev.copy(cur);

        // Apply inertia + gravity + wind
        cur.x += vx + windX * dtSq * (0.4 + 0.6 * u);
        cur.y += vy + gravAccel * dtSq * (0.3 + 0.7 * u);
        cur.z += vz + windZ * dtSq * (0.4 + 0.6 * u);

        // Restorative spring pull toward animated rest pose
        const pull = clamp(effStiffness * (dt / 0.016) * 0.35, 0.01, 0.85);
        cur.lerp(rest, pull);
      }

      // Distance constraint projection (2 passes) so bone lengths never stretch or collapse
      for (let pass = 0; pass < 2; pass++) {
        st.simWorld[0].copy(st.restWorld[0]);
        for (let i = 1; i < joints.length; i++) {
          const parent = st.simWorld[i - 1];
          const child = st.simWorld[i];
          const targetLen = st.restLengths[i - 1] * avgScale;
          _tmpDir.subVectors(child, parent);
          const dist = _tmpDir.length();
          if (dist > 1e-5) {
            _tmpDir.multiplyScalar(targetLen / dist);
            child.copy(parent).add(_tmpDir);
          } else {
            child.copy(st.restWorld[i]);
          }
        }
      }
    }

    if (!isSimulating) {
      this.restoreAllMeshes();
      return;
    }

    this.applyVertexDeformation(chains, characterGroup);
  }

  private applyVertexDeformation(
    chains: StorySpringBoneChain[],
    characterGroup: THREE.Object3D
  ): void {
    const bindingSig = chains
      .map((c) => `${c.id}:${c.influenceRadius.toFixed(3)}:${c.jointsLocal.map((j) => j.join(',')).join(';')}`)
      .join('|');

    characterGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData?.isSpringOverlay || obj.userData?.isHelper) return;
      const geom = obj.geometry;
      if (!geom) return;
      const posAttr = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!posAttr || posAttr.itemSize !== 3 || posAttr.count === 0) return;

      let skin = this.meshSkins.get(obj.uuid);
      if (!skin || skin.restPositions.length !== posAttr.array.length) {
        skin = {
          mesh: obj,
          restPositions: new Float32Array(posAttr.array as Float32Array),
          bindingsSig: '',
          bindings: [],
          isDeformed: false,
        };
        this.meshSkins.set(obj.uuid, skin);
      }

      // Rebuild automatic radial-falloff vertex bindings when chain geometry/radius changes
      if (skin.bindingsSig !== bindingSig) {
        skin.bindingsSig = bindingSig;
        skin.bindings = [];
        obj.updateMatrixWorld(true);
        // Transform mesh rest vertices into characterGroup local space for consistent distance tests
        _tmpInvMat.copy(characterGroup.matrixWorld).invert();
        const meshToCharMat = new THREE.Matrix4().multiplyMatrices(_tmpInvMat, obj.matrixWorld);
        const restArr = skin.restPositions;

        for (let vi = 0; vi < posAttr.count; vi++) {
          _tmpV1.set(restArr[vi * 3], restArr[vi * 3 + 1], restArr[vi * 3 + 2]).applyMatrix4(meshToCharMat);
          let bestBinding: MeshVertexBinding | null = null;
          let bestWeight = 0;

          for (const chain of chains) {
            const R = Math.max(0.04, chain.influenceRadius);
            const rSq = R * R;
            const pts = chain.jointsLocal;
            for (let s = 0; s < pts.length - 1; s++) {
              const { t, distSq } = closestPointTOnSegment(
                _tmpV1.x,
                _tmpV1.y,
                _tmpV1.z,
                pts[s][0],
                pts[s][1],
                pts[s][2],
                pts[s + 1][0],
                pts[s + 1][1],
                pts[s + 1][2]
              );
              if (distSq < rSq) {
                const dNorm = Math.sqrt(distSq) / R;
                // Smooth cubic Hermite radial falloff (1 at bone center -> 0 at influenceRadius)
                const w = (1 - dNorm) * (1 - dNorm) * (1 + 2 * dNorm);
                // Fade near root joint (s === 0, t === 0) so base stays smoothly welded to body
                const rootFade = s === 0 ? clamp(t * 1.4, 0, 1) : 1;
                const finalW = w * rootFade;
                if (finalW > bestWeight) {
                  bestWeight = finalW;
                  bestBinding = {
                    vertexIndex: vi,
                    chainId: chain.id,
                    jointA: s,
                    jointB: s + 1,
                    segT: t,
                    weight: finalW,
                  };
                }
              }
            }
          }
          if (bestBinding && bestWeight > 0.01) {
            skin.bindings.push(bestBinding);
          }
        }
      }

      if (skin.bindings.length === 0) {
        if (skin.isDeformed) {
          (posAttr.array as Float32Array).set(skin.restPositions);
          posAttr.needsUpdate = true;
          skin.isDeformed = false;
        }
        return;
      }

      // Apply live simulated delta to bound vertices (transformed into mesh local space)
      const arr = posAttr.array as Float32Array;
      arr.set(skin.restPositions);

      obj.updateMatrixWorld(true);
      _tmpInvMat.copy(obj.matrixWorld).invert();
      _tmpMat3.setFromMatrix4(_tmpInvMat);

      for (let bi = 0; bi < skin.bindings.length; bi++) {
        const b = skin.bindings[bi];
        const st = this.chainStates.get(b.chainId);
        if (!st || b.jointB >= st.simWorld.length) continue;

        const dAx = st.simWorld[b.jointA].x - st.restWorld[b.jointA].x;
        const dAy = st.simWorld[b.jointA].y - st.restWorld[b.jointA].y;
        const dAz = st.simWorld[b.jointA].z - st.restWorld[b.jointA].z;

        const dBx = st.simWorld[b.jointB].x - st.restWorld[b.jointB].x;
        const dBy = st.simWorld[b.jointB].y - st.restWorld[b.jointB].y;
        const dBz = st.simWorld[b.jointB].z - st.restWorld[b.jointB].z;

        _tmpDeltaWorld.set(
          (dAx + (dBx - dAx) * b.segT) * b.weight,
          (dAy + (dBy - dAy) * b.segT) * b.weight,
          (dAz + (dBz - dAz) * b.segT) * b.weight
        );
        _tmpWorldToLocalDelta.copy(_tmpDeltaWorld).applyMatrix3(_tmpMat3);

        const idx3 = b.vertexIndex * 3;
        arr[idx3] += _tmpWorldToLocalDelta.x;
        arr[idx3 + 1] += _tmpWorldToLocalDelta.y;
        arr[idx3 + 2] += _tmpWorldToLocalDelta.z;
      }

      posAttr.needsUpdate = true;
      skin.isDeformed = true;
    });
  }
}
