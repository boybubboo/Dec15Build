import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalize,
  normalView,
  positionView,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { StoryCinemaRenderSettings } from '../../types/maker';

interface BeamDef {
  offsetX: number;
  offsetZ: number;
  topRadius: number;
  bottomRadius: number;
  height: number;
  phase: number;
  opacityScale: number;
}

const BEAM_DEFS: BeamDef[] = [
  { offsetX: 0.0, offsetZ: -0.4, topRadius: 0.55, bottomRadius: 1.65, height: 11.5, phase: 0.2, opacityScale: 1.0 },
  { offsetX: -2.1, offsetZ: -1.6, topRadius: 0.45, bottomRadius: 1.45, height: 11.0, phase: 1.7, opacityScale: 0.78 },
  { offsetX: 2.2, offsetZ: -1.1, topRadius: 0.48, bottomRadius: 1.5, height: 11.2, phase: 3.1, opacityScale: 0.82 },
  { offsetX: -1.2, offsetZ: 1.7, topRadius: 0.4, bottomRadius: 1.25, height: 10.5, phase: 4.4, opacityScale: 0.65 },
  { offsetX: 1.6, offsetZ: 1.8, topRadius: 0.42, bottomRadius: 1.35, height: 10.8, phase: 5.5, opacityScale: 0.68 },
  { offsetX: -3.5, offsetZ: 0.3, topRadius: 0.52, bottomRadius: 1.6, height: 11.8, phase: 2.5, opacityScale: 0.55 },
  { offsetX: 3.4, offsetZ: -2.4, topRadius: 0.5, bottomRadius: 1.55, height: 11.6, phase: 0.9, opacityScale: 0.58 },
];

const MOTE_COUNT = 140;

interface MoteSeed {
  baseX: number;
  baseY: number;
  baseZ: number;
  size: number;
  speed: number;
  phase: number;
  driftRadius: number;
  bobAmp: number;
  brightness: number;
}

function hash01(seed: number): number {
  let x = (seed | 0) * 374761393;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 4294967295;
}

const _upAxis = new THREE.Vector3(0, 1, 0);
const _lightAxis = new THREE.Vector3();
const _beamQuat = new THREE.Quaternion();
const _motePos = new THREE.Vector3();
const _moteScale = new THREE.Vector3();
const _moteMatrix = new THREE.Matrix4();
const _warmMoteTint = new THREE.Color('#FFF8E4');

/**
 * Phase 2 3D Volumetric Sunbeams & Sunlit Woodland Dust Motes for Story Stage.
 * - Soft edge-free TSL Fresnel-attenuated canopy light shafts aligned to the key light
 *   (visible even when the sun is off-camera).
 * - Single-draw-call InstancedMesh billboarded dust motes with circular bokeh discs
 *   (renders cleanly on both WebGPU and WebGL2 without 1px point-size limits).
 */
export class StoryVolumetricLightRig {
  public readonly group = new THREE.Group();
  private readonly beamsGroup = new THREE.Group();
  private readonly beamMeshes: THREE.Mesh[] = [];
  private readonly beamGeos: THREE.BufferGeometry[] = [];
  private readonly beamMats: MeshBasicNodeMaterial[] = [];

  private readonly motesMesh: THREE.InstancedMesh;
  private readonly moteGeo: THREE.PlaneGeometry;
  private readonly moteMat: MeshBasicNodeMaterial;
  private readonly moteSeeds: MoteSeed[] = [];

  private readonly uTime = uniform(0);
  private readonly uBeamColor = uniform(new THREE.Color('#FFE6A8'));
  private readonly uBeamIntensity = uniform(0.55);
  private readonly uLightDir = uniform(new THREE.Vector3(0.45, 0.72, 0.52).normalize());
  private readonly uMoteColor = uniform(new THREE.Color('#FFF0C2'));
  private readonly uMoteOpacity = uniform(0.65);

  constructor() {
    this.group.name = 'StoryVolumetricLightRig';
    this.beamsGroup.name = 'StoryVolumetricBeams';
    this.group.add(this.beamsGroup);

    // 1. Build 7 staggered edge-free volumetric light shafts
    for (let i = 0; i < BEAM_DEFS.length; i++) {
      const def = BEAM_DEFS[i];
      const geo = new THREE.CylinderGeometry(
        def.topRadius,
        def.bottomRadius,
        def.height,
        24,
        1,
        true
      );
      const mat = this.createBeamMaterial(def.phase, def.opacityScale);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(def.offsetX, def.height * 0.44, def.offsetZ);
      mesh.frustumCulled = false;
      mesh.renderOrder = 14;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.beamsGroup.add(mesh);
      this.beamMeshes.push(mesh);
      this.beamGeos.push(geo);
      this.beamMats.push(mat);
    }

    // 2. Build 140 camera-billboarded circular-bokeh sunlit dust motes
    this.moteGeo = new THREE.PlaneGeometry(1, 1);
    this.moteMat = this.createMoteMaterial();
    this.motesMesh = new THREE.InstancedMesh(this.moteGeo, this.moteMat, MOTE_COUNT);
    this.motesMesh.name = 'StorySunlitDustMotes';
    this.motesMesh.frustumCulled = false;
    this.motesMesh.renderOrder = 15;
    this.motesMesh.castShadow = false;
    this.motesMesh.receiveShadow = false;

    for (let i = 0; i < MOTE_COUNT; i++) {
      const angle = hash01(i * 17 + 3) * Math.PI * 2;
      const radius = 0.55 + Math.pow(hash01(i * 31 + 11), 0.72) * 6.8;
      this.moteSeeds.push({
        baseX: Math.cos(angle) * radius,
        baseY: 0.25 + hash01(i * 47 + 19) * 4.4,
        baseZ: Math.sin(angle) * radius,
        size: 0.018 + hash01(i * 61 + 29) * 0.042,
        speed: 0.22 + hash01(i * 73 + 37) * 0.45,
        phase: hash01(i * 89 + 43) * Math.PI * 2,
        driftRadius: 0.14 + hash01(i * 101 + 53) * 0.36,
        bobAmp: 0.08 + hash01(i * 113 + 59) * 0.26,
        brightness: 0.55 + hash01(i * 127 + 67) * 0.65,
      });
    }

    this.group.add(this.motesMesh);
    this.beamsGroup.visible = false;
    this.motesMesh.visible = false;
  }

  private createBeamMaterial(phaseOffset: number, opacityScale: number): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.depthTest = true;
    mat.side = THREE.DoubleSide;
    mat.blending = THREE.AdditiveBlending;

    const uTime = this.uTime;
    const uBeamColor = this.uBeamColor;
    const uBeamIntensity = this.uBeamIntensity;
    const uLightDir = this.uLightDir;

    const uvCoord = uv();
    const viewDir = normalize(positionView.negate());
    const nV = normalize(normalView);

    // Smooth grazing fade eliminates hard cylinder silhouette edges completely
    const edgeSoft = pow(clamp(abs(dot(nV, viewDir)), 0.0, 1.0), 1.9);

    // Longitudinal falloff: dissolves smoothly into canopy at top and softly pools near ground
    const bottomFade = smoothstep(0.0, 0.22, uvCoord.y);
    const topFade = smoothstep(1.0, 0.28, uvCoord.y);
    const verticalGrad = bottomFade.mul(topFade).mul(mix(float(1.15), float(0.42), uvCoord.y));

    // Animated procedural dappled canopy streaks & drifting volumetric dust wisps
    const streakAngle = uvCoord.x.mul(Math.PI * 2.0);
    const gobo1 = sin(streakAngle.mul(3.0).add(phaseOffset).add(uTime.mul(0.22))).mul(0.5).add(0.5);
    const gobo2 = cos(
      streakAngle.mul(5.0).sub(uvCoord.y.mul(3.2)).add(phaseOffset * 1.7).sub(uTime.mul(0.16))
    )
      .mul(0.5)
      .add(0.5);
    const wisp = sin(positionWorld.y.mul(0.95).sub(uTime.mul(0.35)).add(positionWorld.x.mul(0.55)))
      .mul(0.5)
      .add(0.5);
    const canopyDapple = float(0.42).add(gobo1.mul(0.34)).add(gobo2.mul(0.16)).add(wisp.mul(0.08));

    // Henyey-Greenstein-inspired forward Mie scatter boost when camera views across/into the light
    const camToFrag = normalize(positionWorld.sub(cameraPosition).add(vec3(0.0001)));
    const cosTheta = dot(camToFrag, uLightDir);
    const miePhase = float(0.68).add(pow(max(0.0, cosTheta.mul(0.5).add(0.5)), 3.2).mul(0.62));

    // Near-camera safety fade so beams never clip harshly into the lens
    const camDist = length(positionWorld.sub(cameraPosition));
    const nearFade = smoothstep(1.1, 3.2, camDist);

    const alpha = clamp(
      edgeSoft
        .mul(verticalGrad)
        .mul(canopyDapple)
        .mul(miePhase)
        .mul(nearFade)
        .mul(uBeamIntensity)
        .mul(opacityScale * 0.14),
      0.0,
      0.42
    );

    mat.colorNode = uBeamColor.mul(float(0.92).add(wisp.mul(0.22)));
    mat.opacityNode = alpha;
    return mat;
  }

  private createMoteMaterial(): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.depthTest = true;
    mat.side = THREE.DoubleSide;
    mat.blending = THREE.AdditiveBlending;

    const uvCoord = uv();
    const centered = uvCoord.sub(vec2(0.5, 0.5)).mul(2.0);
    const r2 = dot(centered, centered);
    // Creamy optical circular bokeh disc with luminous warm core
    const disc = exp(r2.mul(-4.8)).mul(smoothstep(1.0, 0.35, r2));
    const core = exp(r2.mul(-14.0)).mul(0.55);

    const twinkle = sin(
      this.uTime.mul(1.8).add(positionWorld.x.mul(3.1)).add(positionWorld.z.mul(2.7))
    )
      .mul(0.28)
      .add(0.72);

    const camDist = length(positionWorld.sub(cameraPosition));
    const nearFade = smoothstep(0.45, 1.35, camDist);
    const farFade = float(1.0).sub(smoothstep(9.0, 18.0, camDist));

    mat.colorNode = mix(this.uMoteColor, vec3(1.0, 0.98, 0.92), core);
    mat.opacityNode = clamp(
      disc.add(core.mul(0.4)).mul(twinkle).mul(nearFade).mul(farFade).mul(this.uMoteOpacity).mul(0.72),
      0.0,
      0.88
    );
    return mat;
  }

  public update(
    cinema: StoryCinemaRenderSettings,
    camera: THREE.Camera,
    focusCenter: THREE.Vector3,
    keyLightDir: THREE.Vector3,
    elapsedSec: number
  ): void {
    const beamsOn = Boolean(cinema.volumetricBeamsEnabled && cinema.volumetricBeamIntensity > 0.01);
    const motesOn = Boolean(cinema.dustMotesEnabled && cinema.dustMotesDensity > 0.02);

    this.beamsGroup.visible = beamsOn;
    this.motesMesh.visible = motesOn;
    if (!beamsOn && !motesOn) return;

    this.uTime.value = elapsedSec;
    this.uLightDir.value.copy(keyLightDir).normalize();

    if (beamsOn) {
      this.uBeamColor.value.set(cinema.volumetricBeamColor || '#FFE6A8');
      this.uBeamIntensity.value = THREE.MathUtils.clamp(cinema.volumetricBeamIntensity ?? 0.55, 0, 1.5);

      // Anchor shaft cluster around the focal subject and tilt along the key directional light vector
      this.beamsGroup.position.set(focusCenter.x, Math.max(-0.4, focusCenter.y - 0.8), focusCenter.z);
      _lightAxis.copy(keyLightDir);
      if (_lightAxis.y < 0.22) _lightAxis.y = 0.22;
      _lightAxis.normalize();
      _beamQuat.setFromUnitVectors(_upAxis, _lightAxis);
      this.beamsGroup.quaternion.copy(_beamQuat);
    }

    if (motesOn) {
      const density = THREE.MathUtils.clamp(cinema.dustMotesDensity ?? 0.65, 0.1, 1.5);
      this.uMoteColor.value
        .set(cinema.volumetricBeamColor || '#FFE6A8')
        .lerp(_warmMoteTint, 0.35);
      this.uMoteOpacity.value = THREE.MathUtils.clamp(0.45 + density * 0.42, 0.2, 1.0);

      const activeCount = Math.min(MOTE_COUNT, Math.max(18, Math.round(MOTE_COUNT * Math.min(1, density / 1.15))));
      this.motesMesh.count = activeCount;
      const camQuat = camera.quaternion;

      for (let i = 0; i < activeCount; i++) {
        const s = this.moteSeeds[i];
        const t = elapsedSec * s.speed + s.phase;
        const x = focusCenter.x + s.baseX + Math.cos(t * 0.72) * s.driftRadius;
        const y =
          Math.max(0.12, focusCenter.y - 0.6) +
          s.baseY +
          Math.sin(t * 0.55) * s.bobAmp +
          ((elapsedSec * 0.06 * s.speed + s.phase) % 1.2) * 0.35;
        const z = focusCenter.z + s.baseZ + Math.sin(t * 0.64) * s.driftRadius;

        const pulse = s.size * (0.85 + 0.25 * Math.sin(t * 1.4));
        _motePos.set(x, y, z);
        _moteScale.set(pulse, pulse, pulse);
        _moteMatrix.compose(_motePos, camQuat, _moteScale);
        this.motesMesh.setMatrixAt(i, _moteMatrix);
      }
      this.motesMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const geo of this.beamGeos) geo.dispose();
    for (const mat of this.beamMats) mat.dispose();
    this.moteGeo.dispose();
    this.moteMat.dispose();
  }
}
