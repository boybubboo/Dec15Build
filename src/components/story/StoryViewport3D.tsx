import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { attachCursorMagnify } from '../../three/cursorMagnify';
import {
  buildIslandMesh,
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
  setupSceneEnvironment,
  type IslandSceneHandles,
} from '../../three/islandScene';
import {
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
} from '../../three/rendering/gltfAssetManager';
import {
  getRendererMaxTextureArrayLayers,
  isWebGPUFallbackAdapter,
  sanitizeObjectMorphTargets,
} from '../../three/rendering/webglUtils';
import {
  instantiateStudioActor,
  type StudioActorRuntime,
} from '../../three/animation/universalMotionAdapter';
import {
  DEFAULT_FACE,
  getPhoneme,
  MOOD_PRESETS,
  NEUTRAL_MOUTH,
  type MouthShape,
  type VoiceOverrideFrame,
} from '../../three/animation/voiceDirector';
import { buildEntityMesh } from '../../three/proceduralModels';
import { getEntitySpawnGroundY, levelBoardToWorld } from '../../utils/terrain';
import type {
  BonePoseAngles,
  CustomAssetMeta,
  GameLevel,
  GameProject,
  RigBoneRole,
  StoryCameraItem,
  StoryLightItem,
  StoryMaterialFinish,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StoryRenderStyle,
  StorySceneItem,
  StorySceneState,
  StoryTransformTool,
  StoryViewAngle,
} from '../../types/maker';
import {
  evaluateCharacterMotionAndFaceAtTime,
  evaluateItemTransformAtTime,
  makeStoryPreviewLevelEntity,
  STORY_ATTACH_JOINTS,
  STORY_BACKDROPS,
  STORY_EXPRESSION_PRESETS,
  STORY_PUPPET_PARTS,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryCameraFramingPreset,
} from './storyHelpers';

export interface StoryViewportActions {
  snapViewAngle: (angle: StoryViewAngle) => void;
  focusSelected: () => void;
  focusTarget: (targetId: string) => void;
  frameCameraPreset: (preset: StoryCameraFramingPreset, fov?: number) => void;
  setActiveFov: (fov: number) => void;
  zoomBy: (factor: number) => void;
  getCameraPose: () => {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
  } | null;
}

interface StoryViewport3DProps {
  project: GameProject | null;
  currentLevel: GameLevel | null;
  customAssets: CustomAssetMeta[];
  sceneState: StorySceneState;
  selectedIds: string[];
  transformTool: StoryTransformTool;
  panMode: boolean;
  isPlaying: boolean;
  isPreviewMode?: boolean;
  playhead: number;
  speakingTargetId: string | null;
  speakingMouth: Partial<MouthShape> | null;
  draggingAssetRef: React.MutableRefObject<StoryAssetPreviewTarget | null>;
  viewportActionsRef: React.MutableRefObject<StoryViewportActions | null>;
  onSelectIds: (ids: string[]) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onUpdateLight: (id: string, patch: Partial<StoryLightItem>) => void;
  onUpdateCamera: (id: string, patch: Partial<StoryCameraItem>) => void;
  selectedPuppetPart?: StoryPuppetPartId | null;
  onSelectPuppetPart?: (part: StoryPuppetPartId | null) => void;
  onUpdatePuppetJoint?: (
    charId: string,
    partId: StoryPuppetPartId,
    pose: Partial<StoryPuppetJointPose>,
    mirrorOpposite?: boolean
  ) => void;
  onDropAssetAt: (asset: StoryAssetPreviewTarget, position: [number, number, number]) => void;
  onCollisionTriggered?: (sourceItemId: string, ruleId: string) => void;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _groundHit = new THREE.Vector3();
const _arcDir = new THREE.Vector3();
const _box = new THREE.Box3();
const _boxCenter = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _camTargetVec = new THREE.Vector3();
const _jointWorldPos = new THREE.Vector3();
const _jointWorldQuat = new THREE.Quaternion();
const _localPos = new THREE.Vector3();
const _localEuler = new THREE.Euler();
const _localQuat = new THREE.Quaternion();

function buildStudioCameraMesh(name: string): THREE.Group {
  const group = new THREE.Group();
  group.name = `StoryCamera_${name}`;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#1A2D22',
    roughness: 0.45,
    metalness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#F3C454',
    roughness: 0.35,
    metalness: 0.25,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.56), bodyMat);
  group.add(body);

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 16), bodyMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0, -0.38);
  group.add(lens);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 20), accentMat);
  ring.position.set(0, 0, -0.49);
  group.add(ring);

  const reelA = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 16), accentMat);
  reelA.rotation.z = Math.PI / 2;
  reelA.position.set(0, 0.22, -0.06);
  group.add(reelA);

  const reelB = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 16), accentMat);
  reelB.rotation.z = Math.PI / 2;
  reelB.position.set(0, 0.22, 0.19);
  group.add(reelB);

  const frustumGeo = new THREE.ConeGeometry(0.62, 1.35, 4, 1, true);
  frustumGeo.rotateX(-Math.PI / 2);
  frustumGeo.rotateZ(Math.PI / 4);
  const frustumMat = new THREE.MeshBasicMaterial({
    color: '#F3C454',
    wireframe: true,
    transparent: true,
    opacity: 0.32,
  });
  const frustum = new THREE.Mesh(frustumGeo, frustumMat);
  frustum.position.set(0, 0, -1.16);
  group.add(frustum);

  return group;
}

function buildLightFixtureMesh(lightDef: StoryLightItem): {
  group: THREE.Group;
  light: THREE.DirectionalLight | THREE.PointLight;
  bulbMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  fixtureVisuals: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = `StoryLight_${lightDef.name}`;
  const fixtureVisuals = new THREE.Group();
  group.add(fixtureVisuals);

  const bulbMat = new THREE.MeshBasicMaterial({ color: lightDef.color });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), bulbMat);
  fixtureVisuals.add(bulb);

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#F3C454',
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.27, 24), ringMat);
  halo.rotation.x = Math.PI / 2;
  fixtureVisuals.add(halo);

  let light: THREE.DirectionalLight | THREE.PointLight;
  if (lightDef.kind === 'directional') {
    const dirLight = new THREE.DirectionalLight(lightDef.color, lightDef.intensity);
    dirLight.castShadow = lightDef.castShadow;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.radius = 1 + lightDef.softness * 5;
    dirLight.target.position.set(lightDef.target[0], lightDef.target[1], lightDef.target[2]);
    group.add(dirLight);
    group.add(dirLight.target);
    // Directional ray stem
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.55, 8),
      ringMat
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.z = 0.35;
    fixtureVisuals.add(stem);
    light = dirLight;
  } else {
    const ptLight = new THREE.PointLight(lightDef.color, lightDef.intensity * 3.2, 28, 1.4);
    ptLight.castShadow = lightDef.castShadow;
    ptLight.shadow.radius = 1 + lightDef.softness * 4;
    group.add(ptLight);
    light = ptLight;
  }

  return { group, light, bulbMat, ringMat, fixtureVisuals };
}

function applyMaterialLookOverrides(
  root: THREE.Object3D,
  item: StorySceneItem,
  renderStyle: StoryRenderStyle
) {
  const finish: StoryMaterialFinish = item.textureStyle ?? 'default';
  const hasExplicitTint = Boolean(item.styleTint);
  const explicitColor = hasExplicitTint ? new THREE.Color(item.styleTint!) : null;
  const woodColor = new THREE.Color('#B7793F');

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((rawMat) => {
      const mat = rawMat as THREE.MeshStandardMaterial;
      if (!mat || typeof mat !== 'object') return;
      if (!mat.userData.__storyOrig) {
        mat.userData.__storyOrig = {
          color: mat.color ? mat.color.clone() : null,
          roughness: typeof mat.roughness === 'number' ? mat.roughness : 0.65,
          metalness: typeof mat.metalness === 'number' ? mat.metalness : 0.08,
          envMapIntensity: typeof mat.envMapIntensity === 'number' ? mat.envMapIntensity : 1,
        };
      }
      const orig = mat.userData.__storyOrig as {
        color: THREE.Color | null;
        roughness: number;
        metalness: number;
        envMapIntensity: number;
      };

      if (mat.color && orig.color) {
        if (explicitColor) {
          mat.color.copy(orig.color).lerp(explicitColor, 0.72);
        } else if (finish === 'warmWood') {
          mat.color.copy(orig.color).lerp(woodColor, 0.45);
        } else {
          mat.color.copy(orig.color);
        }
      }

      if (typeof mat.roughness === 'number') {
        let targetRough = item.roughness ?? orig.roughness;
        let targetMetal = orig.metalness;
        if (finish === 'matteClay') {
          targetRough = Math.max(targetRough, 0.88);
          targetMetal = 0.03;
        } else if (finish === 'brushedMetal') {
          targetRough = Math.min(targetRough, 0.28);
          targetMetal = 0.82;
        } else if (finish === 'warmWood') {
          targetRough = Math.max(targetRough, 0.72);
          targetMetal = 0.04;
        } else if (finish === 'stone') {
          targetRough = Math.max(targetRough, 0.92);
          targetMetal = 0.02;
        }
        if (renderStyle === 'matte') {
          targetRough = Math.min(1, targetRough + 0.18);
          targetMetal *= 0.4;
        } else if (renderStyle === 'stylized') {
          targetRough = 0.86;
          targetMetal = 0.02;
        }
        mat.roughness = THREE.MathUtils.clamp(targetRough, 0.04, 1);
        if (typeof mat.metalness === 'number') {
          mat.metalness = THREE.MathUtils.clamp(targetMetal, 0, 1);
        }
      }

      if (typeof mat.envMapIntensity === 'number') {
        mat.envMapIntensity =
          renderStyle === 'stylized'
            ? 0.22
            : renderStyle === 'matte'
            ? 0.45
            : orig.envMapIntensity;
      }
      mat.needsUpdate = true;
    });
  });
}

function resolveCharacterBoneNode(
  entry: { group: THREE.Group; runtime?: StudioActorRuntime },
  role: RigBoneRole
): THREE.Object3D | null {
  const viaRig = entry.runtime?.instance.proceduralRig?.getRoleBoneNode(role);
  if (viaRig) return viaRig;
  const roleLower = role.toLowerCase();
  let found: THREE.Object3D | null = null;
  entry.group.traverse((obj) => {
    if (found) return;
    if (obj.name && obj.name.toLowerCase() === roleLower) {
      found = obj;
    }
  });
  return found;
}

export const StoryViewport3D: React.FC<StoryViewport3DProps> = ({
  project,
  currentLevel,
  customAssets,
  sceneState,
  selectedIds,
  transformTool,
  panMode,
  isPlaying,
  isPreviewMode = false,
  playhead,
  speakingTargetId,
  speakingMouth,
  draggingAssetRef,
  viewportActionsRef,
  onSelectIds,
  onUpdateSceneItem,
  onUpdateLight,
  onUpdateCamera,
  selectedPuppetPart,
  onSelectPuppetPart,
  onUpdatePuppetJoint,
  onDropAssetAt,
  onCollisionTriggered,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    project,
    currentLevel,
    customAssets,
    sceneState,
    selectedIds,
    transformTool,
    panMode,
    isPlaying,
    isPreviewMode,
    playhead,
    speakingTargetId,
    speakingMouth,
    selectedPuppetPart,
    onSelectPuppetPart,
    onUpdatePuppetJoint,
    onSelectIds,
    onUpdateSceneItem,
    onUpdateLight,
    onUpdateCamera,
    onCollisionTriggered,
  });

  stateRef.current = {
    project,
    currentLevel,
    customAssets,
    sceneState,
    selectedIds,
    transformTool,
    panMode,
    isPlaying,
    isPreviewMode,
    playhead,
    speakingTargetId,
    speakingMouth,
    selectedPuppetPart,
    onSelectPuppetPart,
    onUpdatePuppetJoint,
    onSelectIds,
    onUpdateSceneItem,
    onUpdateLight,
    onUpdateCamera,
    onCollisionTriggered,
  };

  const stageRef = useRef<{
    renderer: WebGPURenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    transformControls: TransformControls;
    gizmoDragging: boolean;
    lastGizmoDragEndMs: number;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    groundMesh: THREE.Mesh;
    groundMat: THREE.MeshStandardMaterial;
    gridHelper: THREE.GridHelper;
    originMarker: THREE.Group;
    itemsContainer: THREE.Group;
    lightsContainer: THREE.Group;
    camerasContainer: THREE.Group;
    worldContainer: THREE.Group;
    worldEntitiesContainer: THREE.Group;
    worldHandles: IslandSceneHandles | null;
    itemGroups: Map<
      string,
      {
        group: THREE.Group;
        kind: 'character' | 'object' | 'audio';
        runtime?: StudioActorRuntime;
        sig: string;
        restBonePositions: Map<string, THREE.Vector3>;
        lastMatSig: string;
      }
    >;
    secondaryStates: Map<
      string,
      {
        prevPos: THREE.Vector3;
        vel: THREE.Vector3;
        springEuler: THREE.Vector3;
        initialized: boolean;
      }
    >;
    collisionCooldowns: Map<string, number>;
    lightGroups: Map<
      string,
      {
        group: THREE.Group;
        light: THREE.DirectionalLight | THREE.PointLight;
        bulbMat: THREE.MeshBasicMaterial;
        ringMat: THREE.MeshBasicMaterial;
        fixtureVisuals: THREE.Group;
        kind: 'directional' | 'point';
      }
    >;
    cameraGroups: Map<string, THREE.Group>;
    selectionBox: THREE.BoxHelper;
    jointIndicator: THREE.Group;
    boneProxy: THREE.Object3D;
    camGoalPos: THREE.Vector3 | null;
    camGoalTarget: THREE.Vector3 | null;
    camGoalDist: number | null;
    isSoftwareGl: boolean;
    rendererReady: boolean;
    syncModKeys: (ctrlHeld: boolean) => void;
    activeCameraIdApplied: string;
  } | null>(null);

  const focusObjectOrId = (targetId?: string) => {
    const refs = stageRef.current;
    if (!refs) return;
    const id = targetId ?? stateRef.current.selectedIds[0];
    let targetPos = new THREE.Vector3(0, 0.85, 0);
    let focusDist = 5.4;

    if (id) {
      const itemEntry = refs.itemGroups.get(id);
      const lightEntry = refs.lightGroups.get(id);
      const camGroup = refs.cameraGroups.get(id);
      const targetObj = itemEntry?.group ?? lightEntry?.group ?? camGroup;
      if (targetObj) {
        targetObj.updateMatrixWorld(true);
        _box.setFromObject(targetObj);
        if (!_box.isEmpty()) {
          _box.getCenter(_boxCenter);
          _box.getSize(_boxSize);
          targetPos.copy(_boxCenter);
          focusDist = THREE.MathUtils.clamp(
            Math.max(_boxSize.x, _boxSize.y, _boxSize.z) * 2.4,
            2.2,
            16
          );
        } else {
          targetPos.copy(targetObj.position);
        }
      }
    }

    _arcDir.subVectors(refs.camera.position, refs.controls.target);
    if (_arcDir.lengthSq() < 1e-4) _arcDir.set(0.55, 0.42, 0.85);
    _arcDir.normalize().multiplyScalar(focusDist);
    refs.camGoalTarget = targetPos;
    refs.camGoalPos = targetPos.clone().add(_arcDir);
    refs.camGoalDist = focusDist;
  };

  // Sync imperative viewport actions
  useEffect(() => {
    viewportActionsRef.current = {
      snapViewAngle: (angle: StoryViewAngle) => {
        const refs = stageRef.current;
        if (!refs) return;
        const target = refs.controls.target.clone();
        const dist = Math.max(1.4, refs.camera.position.distanceTo(target));
        let gx = 0;
        let gy = 0;
        let gz = 0;
        if (angle === 'F') {
          gz = dist;
        } else if (angle === 'B') {
          gz = -dist;
        } else if (angle === 'L') {
          gx = -dist;
        } else if (angle === 'R') {
          gx = dist;
        } else {
          const tiltZ = dist * 0.02;
          gy = Math.sqrt(Math.max(1e-4, dist * dist - tiltZ * tiltZ));
          gz = tiltZ;
        }
        refs.camGoalTarget = target;
        refs.camGoalPos = new THREE.Vector3(target.x + gx, target.y + gy, target.z + gz);
        refs.camGoalDist = dist;
      },
      focusSelected: () => focusObjectOrId(),
      focusTarget: (targetId: string) => focusObjectOrId(targetId),
      frameCameraPreset: (preset: StoryCameraFramingPreset, fov?: number) => {
        const refs = stageRef.current;
        if (!refs) return;
        const cur = stateRef.current;
        const selectedItemId = cur.selectedIds.find((id) => refs.itemGroups.has(id));
        const fallbackChar = cur.sceneState.items.find((i) => i.kind === 'character');
        const anchorEntry =
          (selectedItemId ? refs.itemGroups.get(selectedItemId) : undefined) ??
          (fallbackChar ? refs.itemGroups.get(fallbackChar.id) : undefined);

        const basePos = anchorEntry ? anchorEntry.group.position.clone() : new THREE.Vector3(0, 0, 0);
        const target = basePos.clone();
        let offset: THREE.Vector3;

        if (preset === 'wide') {
          target.y += 0.9;
          offset = new THREE.Vector3(3.2, 2.1, 6.2);
        } else if (preset === 'medium') {
          target.y += 1.05;
          offset = new THREE.Vector3(1.1, 0.45, 3.2);
        } else if (preset === 'closeup') {
          target.y += 1.48;
          offset = new THREE.Vector3(0.28, 0.08, 1.38);
        } else {
          // lowAngle
          target.y += 1.15;
          offset = new THREE.Vector3(1.25, -0.78, 2.95);
        }

        if (typeof fov === 'number') {
          refs.camera.fov = fov;
          refs.camera.updateProjectionMatrix();
        }
        refs.camGoalTarget = target;
        refs.camGoalPos = target.clone().add(offset);
        refs.camGoalDist = offset.length();
      },
      setActiveFov: (fov: number) => {
        const refs = stageRef.current;
        if (!refs) return;
        refs.camera.fov = fov;
        refs.camera.updateProjectionMatrix();
      },
      zoomBy: (factor: number) => {
        const refs = stageRef.current;
        if (!refs) return;
        const target = refs.controls.target.clone();
        _arcDir.subVectors(refs.camera.position, target);
        const curDist = Math.max(0.8, _arcDir.length());
        const nextDist = THREE.MathUtils.clamp(curDist * factor, 1.0, 90);
        _arcDir.normalize().multiplyScalar(nextDist);
        refs.camGoalTarget = target;
        refs.camGoalPos = target.clone().add(_arcDir);
        refs.camGoalDist = nextDist;
      },
      getCameraPose: () => {
        const refs = stageRef.current;
        if (!refs) return null;
        return {
          position: [
            Number(refs.camera.position.x.toFixed(2)),
            Number(refs.camera.position.y.toFixed(2)),
            Number(refs.camera.position.z.toFixed(2)),
          ],
          target: [
            Number(refs.controls.target.x.toFixed(2)),
            Number(refs.controls.target.y.toFixed(2)),
            Number(refs.controls.target.z.toFixed(2)),
          ],
          fov: Math.round(refs.camera.fov),
        };
      },
    };
    return () => {
      viewportActionsRef.current = null;
    };
  }, [viewportActionsRef]);

  // Mount Three.js Viewfinder Stage
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0A1F13');
    let envTex: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 520),
      0.1,
      450
    );
    camera.position.set(4.8, 3.2, 6.2);

    const hemiLight = new THREE.HemisphereLight('#E3F7E9', '#0B1E13', 0.95);
    const rimLight = new THREE.DirectionalLight('#F3C454', 0.45);
    rimLight.position.set(-6, 4.5, -5.5);
    scene.add(hemiLight, rimLight);

    const groundGeo = new THREE.CircleGeometry(65, 64);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#0E2819',
      roughness: 0.94,
      metalness: 0.04,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = -0.01;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const gridHelper = new THREE.GridHelper(60, 60, '#E7D26A', '#E7D26A');
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m, idx) => {
      m.transparent = true;
      m.opacity = idx === 0 ? 0.24 : 0.11;
    });
    gridHelper.position.y = 0.004;
    scene.add(gridHelper);

    const originMarker = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.14, 0.18, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#F3C454',
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
      })
    );
    ringMesh.position.y = 0.008;
    originMarker.add(ringMesh);
    scene.add(originMarker);

    const worldContainer = new THREE.Group();
    const worldEntitiesContainer = new THREE.Group();
    const itemsContainer = new THREE.Group();
    const lightsContainer = new THREE.Group();
    const camerasContainer = new THREE.Group();
    scene.add(
      worldContainer,
      worldEntitiesContainer,
      itemsContainer,
      lightsContainer,
      camerasContainer
    );

    const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), '#F3C454');
    selectionBox.visible = false;
    scene.add(selectionBox);

    const jointIndicator = new THREE.Group();
    jointIndicator.name = 'StoryPuppetJointIndicator';

    // Outer gold ring matching mannequin selected state
    const jointRingMat = new THREE.MeshBasicMaterial({
      color: '#F3C454',
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const jointRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.095, 32), jointRingMat);
    jointRingMesh.renderOrder = 999;
    jointIndicator.add(jointRingMesh);

    // Solid glowing center dot matching mannequin hotspot center
    const jointCoreMat = new THREE.MeshBasicMaterial({
      color: '#F3C454',
      depthTest: false,
    });
    const jointCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 16), jointCoreMat);
    jointCoreMesh.renderOrder = 999;
    jointIndicator.add(jointCoreMesh);

    // Secondary accent wire sphere (emerald / green accent)
    const jointSphereMat = new THREE.MeshBasicMaterial({
      color: '#2BB673',
      wireframe: true,
      transparent: true,
      opacity: 0.8,
      depthTest: false,
    });
    const jointSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 12, 10),
      jointSphereMat
    );
    jointSphereMesh.renderOrder = 999;
    jointIndicator.add(jointSphereMesh);

    // Outer glow halo torus
    const jointTorusMat = new THREE.MeshBasicMaterial({
      color: '#FFF5C8',
      transparent: true,
      opacity: 0.65,
      depthTest: false,
    });
    const jointTorusMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.009, 8, 24),
      jointTorusMat
    );
    jointTorusMesh.renderOrder = 999;
    jointIndicator.add(jointTorusMesh);

    jointIndicator.visible = false;
    scene.add(jointIndicator);

    const boneProxy = new THREE.Object3D();
    boneProxy.name = 'StoryPuppetBoneProxy';
    boneProxy.userData.isBoneProxy = true;
    scene.add(boneProxy);

    let transformControls!: TransformControls;
    let controls!: OrbitControls;

    const refs = {
      renderer,
      scene,
      camera,
      controls,
      transformControls,
      jointIndicator,
      boneProxy,
      gizmoDragging: false,
      lastGizmoDragEndMs: 0,
      hemiLight,
      rimLight,
      groundMesh,
      groundMat,
      gridHelper,
      originMarker,
      itemsContainer,
      lightsContainer,
      camerasContainer,
      worldContainer,
      worldEntitiesContainer,
      worldHandles: null as IslandSceneHandles | null,
      itemGroups: new Map<
        string,
        {
          group: THREE.Group;
          kind: 'character' | 'object' | 'audio';
          runtime?: StudioActorRuntime;
          sig: string;
          restBonePositions: Map<string, THREE.Vector3>;
          lastMatSig: string;
        }
      >(),
      secondaryStates: new Map<
        string,
        {
          prevPos: THREE.Vector3;
          vel: THREE.Vector3;
          springEuler: THREE.Vector3;
          initialized: boolean;
        }
      >(),
      collisionCooldowns: new Map<string, number>(),
      lightGroups: new Map<
        string,
        {
          group: THREE.Group;
          light: THREE.DirectionalLight | THREE.PointLight;
          bulbMat: THREE.MeshBasicMaterial;
          ringMat: THREE.MeshBasicMaterial;
          fixtureVisuals: THREE.Group;
          kind: 'directional' | 'point';
        }
      >(),
      cameraGroups: new Map<string, THREE.Group>(),
      selectionBox,
      camGoalPos: null as THREE.Vector3 | null,
      camGoalTarget: null as THREE.Vector3 | null,
      camGoalDist: null as number | null,
      isSoftwareGl,
      rendererReady: false,
      syncModKeys: (_ctrlHeld: boolean) => {},
      activeCameraIdApplied: 'studio',
    };
    stageRef.current = refs;

    let ctrlHeld = false;
    let downX = 0;
    let downY = 0;
    let wasGizmoDown = false;

    const cancelCamGoal = () => {
      refs.camGoalPos = null;
      refs.camGoalTarget = null;
      refs.camGoalDist = null;
    };

    const syncCursor = (dragging = false) => {
      const domEl = refs.renderer?.domElement;
      if (!domEl) return;
      const activePan = stateRef.current.panMode || ctrlHeld;
      domEl.style.cursor = activePan ? (dragging ? 'grabbing' : 'grab') : 'default';
    };

    const syncModKeys = (ctrlIsHeld: boolean) => {
      ctrlHeld = ctrlIsHeld;
      if (refs.controls) {
        refs.controls.mouseButtons.LEFT = stateRef.current.panMode
          ? THREE.MOUSE.PAN
          : THREE.MOUSE.ROTATE;
      }
      syncCursor(false);
    };
    refs.syncModKeys = syncModKeys;

    const onKeyDown = (ev: KeyboardEvent) => syncModKeys(ev.ctrlKey);
    const onKeyUp = (ev: KeyboardEvent) => syncModKeys(ev.ctrlKey);
    const onBlur = () => syncModKeys(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const onGizmoDraggingChanged = (e: { value: unknown }) => {
      const dragging = Boolean(e.value);
      refs.gizmoDragging = dragging;
      if (!dragging) refs.lastGizmoDragEndMs = performance.now();
      if (refs.controls) refs.controls.enabled = !dragging;
    };

    const onGizmoObjectChange = () => {
      const obj = refs.transformControls.object;
      if (!obj) return;
      const cur = stateRef.current;
      const itemId = obj.userData.storyItemId as string | undefined;
      const lightId = obj.userData.storyLightId as string | undefined;
      const camId = obj.userData.storyCameraId as string | undefined;
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const round1 = (n: number) => Math.round(n * 10) / 10;

      if (obj.userData.isBoneProxy && cur.selectedPuppetPart) {
        const primaryId = cur.selectedIds[0];
        if (!primaryId) return;
        const sceneItem = cur.sceneState.items.find((i) => i.id === primaryId);
        if (!sceneItem || sceneItem.locked) return;
        const partDef = STORY_PUPPET_PARTS.find((p) => p.id === cur.selectedPuppetPart);
        if (!partDef) return;

        if (refs.transformControls.mode === 'rotate') {
          const rotEuler = new THREE.Euler().setFromQuaternion(obj.quaternion, 'XYZ');
          const rxDeg = round1(THREE.MathUtils.radToDeg(rotEuler.x));
          const ryDeg = round1(THREE.MathUtils.radToDeg(rotEuler.y));
          const rzDeg = round1(THREE.MathUtils.radToDeg(rotEuler.z));
          if (cur.onUpdatePuppetJoint) {
            cur.onUpdatePuppetJoint(primaryId, partDef.id, { rxDeg, ryDeg, rzDeg });
          }
        } else if (refs.transformControls.mode === 'translate') {
          const entry = refs.itemGroups.get(primaryId);
          const restPos = entry?.restBonePositions.get(partDef.role) ?? new THREE.Vector3(0, 0, 0);
          const offsetX = round2(obj.position.x - restPos.x);
          const offsetY = round2(obj.position.y - restPos.y);
          const offsetZ = round2(obj.position.z - restPos.z);
          if (cur.onUpdatePuppetJoint) {
            cur.onUpdatePuppetJoint(primaryId, partDef.id, { offsetX, offsetY, offsetZ });
          }
        }
        return;
      }

      if (itemId) {
        const sceneItem = cur.sceneState.items.find((i) => i.id === itemId);
        if (sceneItem?.locked) return;
        cur.onUpdateSceneItem(itemId, {
          position: [round2(obj.position.x), round2(obj.position.y), round2(obj.position.z)],
          rotationDeg: [
            round1(THREE.MathUtils.radToDeg(obj.rotation.x)),
            round1(THREE.MathUtils.radToDeg(obj.rotation.y)),
            round1(THREE.MathUtils.radToDeg(obj.rotation.z)),
          ],
          scale: [
            Math.max(0.05, round2(obj.scale.x)),
            Math.max(0.05, round2(obj.scale.y)),
            Math.max(0.05, round2(obj.scale.z)),
          ],
        });
      } else if (lightId) {
        const sceneLight = cur.sceneState.lights.find((l) => l.id === lightId);
        if (sceneLight?.locked) return;
        cur.onUpdateLight(lightId, {
          position: [round2(obj.position.x), round2(obj.position.y), round2(obj.position.z)],
        });
      } else if (camId) {
        const sceneCam = cur.sceneState.cameras.find((c) => c.id === camId);
        if (sceneCam?.locked) return;
        cur.onUpdateCamera(camId, {
          position: [round2(obj.position.x), round2(obj.position.y), round2(obj.position.z)],
        });
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
      wasGizmoDown = refs.gizmoDragging;
      ctrlHeld = ev.ctrlKey;
      const hasOrbitMod = ev.ctrlKey || ev.metaKey || ev.shiftKey;
      const wantsPan = stateRef.current.panMode || ev.ctrlKey;
      if (refs.controls) {
        refs.controls.mouseButtons.LEFT = wantsPan
          ? hasOrbitMod
            ? THREE.MOUSE.ROTATE
            : THREE.MOUSE.PAN
          : hasOrbitMod
          ? THREE.MOUSE.PAN
          : THREE.MOUSE.ROTATE;
      }
      syncCursor(wantsPan && ev.button === 0);
    };

    const onPointerUp = (ev: PointerEvent) => {
      syncModKeys(ev.ctrlKey);
      if (wasGizmoDown || performance.now() - refs.lastGizmoDragEndMs < 120) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      if (ev.button !== 0) return;

      const rect = refs.renderer.domElement.getBoundingClientRect();
      _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);

      const pickTargets: THREE.Object3D[] = [];
      refs.itemGroups.forEach((entry) => {
        if (entry.group.visible) pickTargets.push(entry.group);
      });
      refs.lightGroups.forEach((entry) => {
        if (entry.group.visible) pickTargets.push(entry.group);
      });
      refs.cameraGroups.forEach((grp) => {
        if (grp.visible) pickTargets.push(grp);
      });

      const hits = _raycaster.intersectObjects(pickTargets, true);
      let pickedId: string | null = null;
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj) {
          if (typeof obj.userData.storyItemId === 'string') {
            pickedId = obj.userData.storyItemId;
            break;
          }
          if (typeof obj.userData.storyLightId === 'string') {
            pickedId = obj.userData.storyLightId;
            break;
          }
          if (typeof obj.userData.storyCameraId === 'string') {
            pickedId = obj.userData.storyCameraId;
            break;
          }
          obj = obj.parent;
        }
      }

      const cur = stateRef.current;
      if (!pickedId) {
        if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
          cur.onSelectIds([]);
        }
        return;
      }

      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) {
        if (cur.selectedIds.includes(pickedId)) {
          cur.onSelectIds(cur.selectedIds.filter((x) => x !== pickedId));
        } else {
          cur.onSelectIds([...cur.selectedIds, pickedId]);
        }
      } else {
        cur.onSelectIds([pickedId]);
        if (cur.onSelectPuppetPart && hits.length > 0) {
          const charEntry = refs.itemGroups.get(pickedId);
          if (charEntry && charEntry.kind === 'character') {
            const hitPoint = hits[0].point;
            let closestPart: StoryPuppetPartId | null = null;
            let closestDistSq = 0.35 * 0.35;
            for (const part of STORY_PUPPET_PARTS) {
              const bNode = resolveCharacterBoneNode(charEntry, part.role);
              if (bNode) {
                bNode.getWorldPosition(_jointWorldPos);
                const distSq = _jointWorldPos.distanceToSquared(hitPoint);
                if (distSq < closestDistSq) {
                  closestDistSq = distSq;
                  closestPart = part.id;
                }
              }
            }
            if (closestPart) {
              cur.onSelectPuppetPart(closestPart);
            }
          }
        }
      }
    };

    const onControlsEnd = () => {
      const cur = stateRef.current;
      const activeCamId = cur.sceneState.activeCameraId;
      if (activeCamId !== 'studio') {
        const round2 = (n: number) => Math.round(n * 100) / 100;
        cur.onUpdateCamera(activeCamId, {
          position: [round2(camera.position.x), round2(camera.position.y), round2(camera.position.z)],
          target: [
            round2(refs.controls.target.x),
            round2(refs.controls.target.y),
            round2(refs.controls.target.z),
          ],
        });
      }
    };

    const bindDomControls = (domEl: HTMLElement, targetVec = new THREE.Vector3(0, 0.85, 0)) => {
      transformControls = new TransformControls(camera, domEl);
      transformControls.setSize(0.85);
      const gizmoHelper = transformControls.getHelper();
      gizmoHelper.renderOrder = 1000;
      scene.add(gizmoHelper);
      transformControls.addEventListener('dragging-changed', onGizmoDraggingChanged);
      transformControls.addEventListener('objectChange', onGizmoObjectChange);

      controls = new OrbitControls(camera, domEl);
      controls.target.copy(targetVec);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 0.8;
      controls.maxDistance = 120;
      controls.screenSpacePanning = true;
      attachCursorMagnify(controls, camera, domEl, { onMagnifyStart: cancelCamGoal });
      controls.update();
      controls.addEventListener('start', cancelCamGoal);
      controls.addEventListener('end', onControlsEnd);

      domEl.addEventListener('pointerdown', onPointerDown, { capture: true });
      domEl.addEventListener('pointerup', onPointerUp);

      refs.transformControls = transformControls;
      refs.controls = controls;
      syncModKeys(ctrlHeld);
    };

    const unbindDomControls = () => {
      const domEl = refs.renderer.domElement;
      domEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
      domEl.removeEventListener('pointerup', onPointerUp);
      if (refs.transformControls) {
        refs.transformControls.removeEventListener('dragging-changed', onGizmoDraggingChanged);
        refs.transformControls.removeEventListener('objectChange', onGizmoObjectChange);
        scene.remove(refs.transformControls.getHelper());
        refs.transformControls.detach();
        refs.transformControls.dispose();
      }
      if (refs.controls) {
        refs.controls.removeEventListener('start', cancelCamGoal);
        refs.controls.removeEventListener('end', onControlsEnd);
        refs.controls.dispose();
      }
    };

    bindDomControls(renderer.domElement);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      refs.renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let active = true;
    let frameId = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const activeRenderer = refs.renderer;
      const gl =
        typeof activeRenderer.getContext === 'function'
          ? (activeRenderer.getContext() as Partial<WebGL2RenderingContext> | null)
          : null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 65);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE ?? 0x9117, 0);
      gl.flush?.();
      const poll = () => {
        if (!active) {
          if (sync) gl.deleteSync?.(sync);
          return;
        }
        const status = sync ? gl.clientWaitSync?.(sync, 0, 0) : gl.ALREADY_SIGNALED;
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
          if (sync) gl.deleteSync?.(sync);
          cb();
        } else {
          frameId = window.setTimeout(poll, 14);
        }
      };
      frameId = window.setTimeout(poll, 14);
    }

    const tick = () => {
      if (!active) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      try {
        const cur = stateRef.current;
        const look = cur.sceneState.look;

        // Environment / Atmosphere / Backdrop / Exposure
        const backdropDef =
          STORY_BACKDROPS.find((b) => b.id === look.backdropId) ?? STORY_BACKDROPS[0];
        if (!cur.sceneState.worldImported) {
          const desiredBg = look.skyColor || backdropDef.skyColor;
          if ((refs.scene.background as THREE.Color | null)?.getHexString) {
            refs.scene.background = new THREE.Color(desiredBg);
          }
          refs.groundMat.color.set(backdropDef.groundColor);
        }

        if (look.fogDensity > 0.005) {
          const fogHex = look.fogColor || backdropDef.skyColor;
          if (!refs.scene.fog || !(refs.scene.fog instanceof THREE.FogExp2)) {
            refs.scene.fog = new THREE.FogExp2(fogHex, look.fogDensity * 0.06);
          } else {
            refs.scene.fog.color.set(fogHex);
            refs.scene.fog.density = look.fogDensity * 0.06;
          }
        } else {
          refs.scene.fog = null;
        }

        refs.renderer.toneMappingExposure = THREE.MathUtils.clamp(look.exposure, 0.35, 2.2);
        refs.hemiLight.intensity = Math.max(0.05, look.ambientFill / Math.max(0.65, look.contrast));
        refs.rimLight.intensity = 0.35 * look.contrast;

        // Sync Lights
        for (const lDef of cur.sceneState.lights) {
          const lEntry = refs.lightGroups.get(lDef.id);
          if (!lEntry) continue;
          lEntry.group.visible = lDef.visible;
          lEntry.fixtureVisuals.visible = !cur.isPreviewMode;
          if (!refs.gizmoDragging || cur.selectedIds[0] !== lDef.id) {
            lEntry.group.position.set(lDef.position[0], lDef.position[1], lDef.position[2]);
          }
          lEntry.bulbMat.color.set(lDef.color);
          lEntry.light.color.set(lDef.color);
          const contrastScale = lDef.kind === 'directional' ? look.contrast : 1;
          lEntry.light.intensity =
            (lDef.kind === 'point' ? lDef.intensity * 3.2 : lDef.intensity) * contrastScale;
          lEntry.light.castShadow = lDef.castShadow;
          if (lEntry.light instanceof THREE.DirectionalLight) {
            lEntry.light.target.position.set(lDef.target[0], lDef.target[1], lDef.target[2]);
            lEntry.light.shadow.radius = 1 + lDef.softness * 5;
          }
        }

        // Grid visibility
        refs.gridHelper.visible = cur.sceneState.showGrid && !cur.isPreviewMode;
        refs.originMarker.visible = cur.sceneState.showGrid && !cur.isPreviewMode;
        refs.groundMesh.visible = !cur.sceneState.worldImported;

        // Pass 1: Update Characters & Unparented Props
        for (const item of cur.sceneState.items) {
          if (item.kind === 'audio') continue;
          const entry = refs.itemGroups.get(item.id);
          if (!entry) continue;
          entry.group.visible = item.visible;
          if (!item.visible) continue;

          // Update surface material overrides if needed
          if (item.kind === 'object') {
            const matSig = `${item.styleTint ?? ''}|${item.roughness ?? ''}|${item.textureStyle ?? ''}|${look.renderStyle}`;
            if (entry.lastMatSig !== matSig) {
              applyMaterialLookOverrides(entry.group, item, look.renderStyle);
              entry.lastMatSig = matSig;
            }
          }

          if (!item.parentItemId) {
            if (!refs.gizmoDragging || cur.selectedIds[0] !== item.id) {
              const evalTr = evaluateItemTransformAtTime(item, cur.playhead);
              const plantedY =
                item.kind === 'character' && item.keepFeetPlanted !== false
                  ? Math.max(0, evalTr.position[1])
                  : evalTr.position[1];
              entry.group.position.set(evalTr.position[0], plantedY, evalTr.position[2]);
              entry.group.rotation.set(
                THREE.MathUtils.degToRad(evalTr.rotationDeg[0]),
                THREE.MathUtils.degToRad(evalTr.rotationDeg[1]),
                THREE.MathUtils.degToRad(evalTr.rotationDeg[2])
              );
              entry.group.scale.set(evalTr.scale[0], evalTr.scale[1], evalTr.scale[2]);
            }
          }

          if (entry.runtime) {
            const inst = entry.runtime.instance;
            const rig = inst.proceduralRig;
            const evalMotion = evaluateCharacterMotionAndFaceAtTime(item, cur.playhead);

            // Facial expression + Viseme / Speech drive
            if (rig) {
              const expPreset = STORY_EXPRESSION_PRESETS.find(
                (e) => e.id === evalMotion.expressionId
              );
              const moodDef = MOOD_PRESETS.find(
                (m) => m.id === (expPreset?.moodId ?? 'neutral')
              );
              const faceParams = moodDef ? { ...DEFAULT_FACE, ...moodDef.face } : { ...DEFAULT_FACE };

              let mouthShape: MouthShape = { ...NEUTRAL_MOUTH };
              let isSpeaking = false;

              if (cur.speakingTargetId === item.id && cur.speakingMouth) {
                mouthShape = { ...NEUTRAL_MOUTH, ...cur.speakingMouth };
                isSpeaking = true;
              } else if (evalMotion.visemeId && evalMotion.visemeId !== 'rest') {
                const vDef = STORY_VISEME_CHART.find((v) => v.id === evalMotion.visemeId);
                const base = vDef ? getPhoneme(vDef.phonemeId).shape : NEUTRAL_MOUTH;
                const customOverride = cur.sceneState.customVisemeOverrides?.[evalMotion.visemeId] ?? {};
                mouthShape = { ...NEUTRAL_MOUTH, ...base, ...customOverride };
                isSpeaking = true;
              } else if (cur.sceneState.customVisemeOverrides?.rest) {
                mouthShape = {
                  ...NEUTRAL_MOUTH,
                  ...cur.sceneState.customVisemeOverrides.rest,
                };
              }

              const frame: VoiceOverrideFrame = {
                speaking: isSpeaking,
                mouth: mouthShape,
                face: faceParams,
                headPitch: moodDef?.head.lookPitch ?? 0,
                headYaw: moodDef?.head.lookYaw ?? 0,
                headRoll: moodDef?.head.lean ?? 0,
                autoBlink: true,
                mouthIntensity: cur.sceneState.visemeStrength ?? 1.0,
              };
              rig.setVoiceOverride(frame);
            }

            // Check if character has manual or keyframed Puppet Pose edits
            const activePuppetPose = evalMotion.puppetPose;
            const puppetEntries = Object.entries(activePuppetPose ?? {});
            const hasPuppetEdits = puppetEntries.some(([, pose]) => {
              if (!pose) return false;
              return (
                Math.abs(pose.rxDeg) > 0.01 ||
                Math.abs(pose.ryDeg) > 0.01 ||
                Math.abs(pose.rzDeg) > 0.01 ||
                Math.abs(pose.offsetX) > 0.001 ||
                Math.abs(pose.offsetY) > 0.001 ||
                Math.abs(pose.offsetZ) > 0.001
              );
            });

            if (hasPuppetEdits) {
              const bones: Record<string, BonePoseAngles> = {};
              for (const partDef of STORY_PUPPET_PARTS) {
                const jPose = activePuppetPose?.[partDef.id];
                if (!jPose) continue;
                if (
                  Math.abs(jPose.rxDeg) > 0.01 ||
                  Math.abs(jPose.ryDeg) > 0.01 ||
                  Math.abs(jPose.rzDeg) > 0.01
                ) {
                  let rx = jPose.rxDeg;
                  let ry = jPose.ryDeg;
                  let rz = jPose.rzDeg;
                  // Auto-balance stabilizes extreme torso/spine tilt slightly
                  if (item.autoBalance !== false && partDef.id === 'torso') {
                    rx *= 0.82;
                    rz *= 0.72;
                  }
                  bones[partDef.role] = [rx, ry, rz];
                }
              }
              const hipsOffsetY =
                item.keepFeetPlanted !== false
                  ? Math.max(-0.08, activePuppetPose?.torso?.offsetY ?? 0)
                  : activePuppetPose?.torso?.offsetY ?? 0;
              inst.setTestOverride({
                kind: 'poseSnapshot',
                bones,
                hipsOffsetY,
              });
              inst.proceduralRig?.setHandTestOverride(evalMotion.handPoses ?? item.handPoses ?? null);
              inst.update(0, evalMotion.speed);

              // Apply local joint positional offsets after rig update
              for (const partDef of STORY_PUPPET_PARTS) {
                const jPose = activePuppetPose?.[partDef.id];
                if (!jPose) continue;
                const boneNode = resolveCharacterBoneNode(entry, partDef.role);
                if (!boneNode) continue;
                if (!entry.restBonePositions.has(partDef.role)) {
                  entry.restBonePositions.set(partDef.role, boneNode.position.clone());
                }
                const restPos = entry.restBonePositions.get(partDef.role)!;
                const extraY = partDef.id === 'torso' ? 0 : jPose.offsetY;
                boneNode.position.set(
                  restPos.x + jPose.offsetX,
                  restPos.y + extraY,
                  restPos.z + jPose.offsetZ
                );
              }
            } else {
              // Restore any cached bone positions before clip playback
              if (entry.restBonePositions.size > 0) {
                entry.restBonePositions.forEach((restPos, roleKey) => {
                  const boneNode = resolveCharacterBoneNode(entry, roleKey as RigBoneRole);
                  boneNode?.position.copy(restPos);
                });
              }

              if (inst.currentSlot !== evalMotion.slot) {
                inst.setAction(evalMotion.slot, evalMotion.activeStep?.blendIn ?? 0.18);
              }
              if (evalMotion.holdPose) {
                const preset = inst.proceduralRig?.getDefaultPresetForSlot(evalMotion.slot);
                if (preset) {
                  inst.setTestOverride({
                    kind: 'presetPreview',
                    preset,
                    timeNorm: 1,
                    playing: false,
                  });
                }
                inst.update(0, evalMotion.speed);
              } else if (cur.isPlaying) {
                inst.setTestOverride(null);
                const withinClip =
                  cur.playhead >= item.clipStart &&
                  cur.playhead <= item.clipStart + item.clipDuration;
                inst.update(withinClip ? dt * evalMotion.speed : 0, evalMotion.speed);
              } else {
                const preset = inst.proceduralRig?.getDefaultPresetForSlot(evalMotion.slot);
                if (preset) {
                  inst.setTestOverride({
                    kind: 'presetPreview',
                    preset,
                    timeNorm: cur.playhead,
                    playing: false,
                  });
                }
                inst.update(0, evalMotion.speed);
              }
            }

            // Secondary Follow-Through spring on character head & upper arms
            if (item.secondaryMotion?.enabled) {
              let secSt = refs.secondaryStates.get(item.id);
              if (!secSt) {
                secSt = {
                  prevPos: entry.group.position.clone(),
                  vel: new THREE.Vector3(),
                  springEuler: new THREE.Vector3(),
                  initialized: true,
                };
                refs.secondaryStates.set(item.id, secSt);
              } else {
                const instVx = (entry.group.position.x - secSt.prevPos.x) / Math.max(0.008, dt);
                const instVy = (entry.group.position.y - secSt.prevPos.y) / Math.max(0.008, dt);
                const instVz = (entry.group.position.z - secSt.prevPos.z) / Math.max(0.008, dt);
                secSt.prevPos.copy(entry.group.position);

                const sec = item.secondaryMotion;
                const dragScale = 0.05 + sec.drag * 0.22;
                const targetX = THREE.MathUtils.clamp(-instVz * dragScale + instVy * dragScale * 0.5, -0.32, 0.32);
                const targetZ = THREE.MathUtils.clamp(instVx * dragScale, -0.32, 0.32);
                const stiffness = 24 + sec.bounciness * 55;
                const dampCoeff = 3 + sec.damping * 14;

                secSt.vel.x += ((targetX - secSt.springEuler.x) * stiffness - secSt.vel.x * dampCoeff) * dt;
                secSt.vel.z += ((targetZ - secSt.springEuler.z) * stiffness - secSt.vel.z * dampCoeff) * dt;
                secSt.springEuler.x = THREE.MathUtils.clamp(secSt.springEuler.x + secSt.vel.x * dt, -0.32, 0.32);
                secSt.springEuler.z = THREE.MathUtils.clamp(secSt.springEuler.z + secSt.vel.z * dt, -0.32, 0.32);

                const headNode = resolveCharacterBoneNode(entry, 'head');
                const lArm = resolveCharacterBoneNode(entry, 'leftUpperArm');
                const rArm = resolveCharacterBoneNode(entry, 'rightUpperArm');
                if (headNode) {
                  headNode.rotation.x += secSt.springEuler.x * 0.65;
                  headNode.rotation.z += secSt.springEuler.z * 0.65;
                }
                if (lArm) {
                  lArm.rotation.x += secSt.springEuler.x * 0.9;
                  lArm.rotation.z += secSt.springEuler.z * 0.55;
                }
                if (rArm) {
                  rArm.rotation.x += secSt.springEuler.x * 0.9;
                  rArm.rotation.z += secSt.springEuler.z * 0.55;
                }
              }
            }
          }
        }

        // Pass 2: Parented Props ("Attach To" Bone/Joint or Character Root)
        for (const item of cur.sceneState.items) {
          if (!item.parentItemId || item.kind === 'audio') continue;
          const entry = refs.itemGroups.get(item.id);
          const parentEntry = refs.itemGroups.get(item.parentItemId);
          if (!entry || !parentEntry || !entry.group.visible) continue;

          parentEntry.group.updateMatrixWorld(true);
          const jointSpec = STORY_ATTACH_JOINTS.find((j) => j.id === item.attachJoint);
          const targetNode = jointSpec?.role
            ? resolveCharacterBoneNode(parentEntry, jointSpec.role) ?? parentEntry.group
            : parentEntry.group;

          targetNode.getWorldPosition(_jointWorldPos);
          targetNode.getWorldQuaternion(_jointWorldQuat);

          if (!refs.gizmoDragging || cur.selectedIds[0] !== item.id) {
            _localPos.set(item.position[0], item.position[1], item.position[2]);
            _localPos.applyQuaternion(_jointWorldQuat);
            entry.group.position.copy(_jointWorldPos).add(_localPos);

            _localEuler.set(
              THREE.MathUtils.degToRad(item.rotationDeg[0]),
              THREE.MathUtils.degToRad(item.rotationDeg[1]),
              THREE.MathUtils.degToRad(item.rotationDeg[2])
            );
            if (item.secondaryMotion?.enabled) {
              let secSt = refs.secondaryStates.get(item.id);
              if (!secSt) {
                secSt = {
                  prevPos: entry.group.position.clone(),
                  vel: new THREE.Vector3(),
                  springEuler: new THREE.Vector3(),
                  initialized: true,
                };
                refs.secondaryStates.set(item.id, secSt);
              } else {
                const vx = (entry.group.position.x - secSt.prevPos.x) / Math.max(0.008, dt);
                const vz = (entry.group.position.z - secSt.prevPos.z) / Math.max(0.008, dt);
                secSt.prevPos.copy(entry.group.position);
                const sec = item.secondaryMotion;
                const dScale = 0.08 + sec.drag * 0.25;
                const tx = THREE.MathUtils.clamp(-vz * dScale, -0.4, 0.4);
                const tz = THREE.MathUtils.clamp(vx * dScale, -0.4, 0.4);
                const stiff = 22 + sec.bounciness * 55;
                const damp = 3 + sec.damping * 14;
                secSt.vel.x += ((tx - secSt.springEuler.x) * stiff - secSt.vel.x * damp) * dt;
                secSt.vel.z += ((tz - secSt.springEuler.z) * stiff - secSt.vel.z * damp) * dt;
                secSt.springEuler.x = THREE.MathUtils.clamp(secSt.springEuler.x + secSt.vel.x * dt, -0.4, 0.4);
                secSt.springEuler.z = THREE.MathUtils.clamp(secSt.springEuler.z + secSt.vel.z * dt, -0.4, 0.4);
                _localEuler.x += secSt.springEuler.x;
                _localEuler.z += secSt.springEuler.z;
              }
            }
            _localQuat.setFromEuler(_localEuler);
            entry.group.quaternion.copy(_jointWorldQuat).multiply(_localQuat);
            entry.group.scale.set(item.scale[0], item.scale[1], item.scale[2]);
          }
        }

        // Pass 3: Lightweight Collision Trigger Evaluation
        if (cur.isPlaying || refs.gizmoDragging) {
          for (const item of cur.sceneState.items) {
            const rules = item.collisionRules;
            if (!rules || rules.length === 0) continue;
            const srcEntry = refs.itemGroups.get(item.id);
            if (!srcEntry || !srcEntry.group.visible) continue;

            for (const rule of rules) {
              const tgtEntry = refs.itemGroups.get(rule.targetItemId);
              if (!tgtEntry || !tgtEntry.group.visible) continue;
              const dist = srcEntry.group.position.distanceTo(tgtEntry.group.position);
              if (dist < 0.95) {
                const lastFired = refs.collisionCooldowns.get(rule.id) ?? 0;
                if (now - lastFired > 900) {
                  refs.collisionCooldowns.set(rule.id, now);
                  cur.onCollisionTriggered?.(item.id, rule.id);
                }
              }
            }
          }
        }

        // Update camera rig gizmos & active camera Look-At tracking
        for (const camItem of cur.sceneState.cameras) {
          const camGrp = refs.cameraGroups.get(camItem.id);
          let targetPosVec = _camTargetVec.set(
            camItem.target[0],
            camItem.target[1],
            camItem.target[2]
          );
          if (camItem.lookAtItemId) {
            const lookEntry = refs.itemGroups.get(camItem.lookAtItemId);
            if (lookEntry) {
              targetPosVec.copy(lookEntry.group.position);
              if (lookEntry.kind === 'character') targetPosVec.y += 1.0;
            }
          }
          if (camGrp) {
            camGrp.visible = !cur.isPreviewMode && cur.sceneState.activeCameraId !== camItem.id;
            if (!refs.gizmoDragging || cur.selectedIds[0] !== camItem.id) {
              camGrp.position.set(camItem.position[0], camItem.position[1], camItem.position[2]);
            }
            camGrp.lookAt(targetPosVec);
          }
          if (cur.sceneState.activeCameraId === camItem.id && camItem.lookAtItemId) {
            refs.controls.target.copy(targetPosVec);
          }
        }

        // Selection highlight & TransformControls (detaches automatically if locked or preview mode!)
        const primaryId = cur.selectedIds[0];
        const primaryObj =
          (primaryId ? refs.itemGroups.get(primaryId)?.group : undefined) ??
          (primaryId ? refs.lightGroups.get(primaryId)?.group : undefined) ??
          (primaryId ? refs.cameraGroups.get(primaryId) : undefined) ??
          null;

        const isLocked = Boolean(
          primaryId &&
            (cur.sceneState.items.find((i) => i.id === primaryId)?.locked ||
              cur.sceneState.lights.find((l) => l.id === primaryId)?.locked ||
              cur.sceneState.cameras.find((c) => c.id === primaryId)?.locked)
        );

        if (!cur.isPreviewMode && primaryObj && primaryObj.visible) {
          refs.selectionBox.setFromObject(primaryObj);
          refs.selectionBox.visible = true;
        } else {
          refs.selectionBox.visible = false;
        }

        if (
          cur.isPreviewMode ||
          cur.transformTool === 'select' ||
          !primaryObj ||
          !primaryObj.visible ||
          isLocked
        ) {
          if (refs.transformControls.object) {
            refs.transformControls.detach();
          }
        }

        // Puppet Joint Highlight & Bone Proxy Gizmo Attachment
        let activeBoneNode: THREE.Object3D | null = null;
        if (primaryId && cur.selectedPuppetPart) {
          const charEntry = refs.itemGroups.get(primaryId);
          if (charEntry && charEntry.kind === 'character') {
            const partDef = STORY_PUPPET_PARTS.find((p) => p.id === cur.selectedPuppetPart);
            if (partDef) {
              activeBoneNode = resolveCharacterBoneNode(charEntry, partDef.role);
            }
          }
        }

        if (activeBoneNode) {
          activeBoneNode.getWorldPosition(_jointWorldPos);
          refs.jointIndicator.position.copy(_jointWorldPos);
          refs.jointIndicator.visible = true;
          refs.boneProxy.position.copy(_jointWorldPos);
          refs.boneProxy.quaternion.copy(activeBoneNode.quaternion);

          if (!cur.isPreviewMode && cur.transformTool !== 'select' && !isLocked) {
            const desiredMode = cur.transformTool === 'move' ? 'translate' : 'rotate';
            if (refs.transformControls.mode !== desiredMode) {
              refs.transformControls.setMode(desiredMode);
            }
            if (refs.transformControls.object !== refs.boneProxy) {
              refs.transformControls.attach(refs.boneProxy);
            }
          } else {
            if (refs.transformControls.object) {
              refs.transformControls.detach();
            }
          }
        } else {
          refs.jointIndicator.visible = false;
          if (
            cur.isPreviewMode ||
            cur.transformTool === 'select' ||
            !primaryObj ||
            !primaryObj.visible ||
            isLocked
          ) {
            if (refs.transformControls.object) {
              refs.transformControls.detach();
            }
          } else {
            const isLightOrCam =
              Boolean(primaryId && refs.lightGroups.has(primaryId)) ||
              Boolean(primaryId && refs.cameraGroups.has(primaryId));
            const desiredMode = isLightOrCam
              ? 'translate'
              : cur.transformTool === 'move'
              ? 'translate'
              : cur.transformTool === 'rotate'
              ? 'rotate'
              : 'scale';
            if (refs.transformControls.mode !== desiredMode) {
              refs.transformControls.setMode(desiredMode);
            }
            if (refs.transformControls.object !== primaryObj) {
              refs.transformControls.attach(primaryObj);
            }
          }
        }

        // Smooth camera goal interpolation
        if (refs.camGoalPos && refs.camGoalTarget) {
          const lambda = 10;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, refs.camGoalPos.x, lambda, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, refs.camGoalPos.y, lambda, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, refs.camGoalPos.z, lambda, dt);
          refs.controls.target.x = THREE.MathUtils.damp(
            refs.controls.target.x,
            refs.camGoalTarget.x,
            lambda,
            dt
          );
          refs.controls.target.y = THREE.MathUtils.damp(
            refs.controls.target.y,
            refs.camGoalTarget.y,
            lambda,
            dt
          );
          refs.controls.target.z = THREE.MathUtils.damp(
            refs.controls.target.z,
            refs.camGoalTarget.z,
            lambda,
            dt
          );
          if (refs.camGoalDist !== null) {
            _arcDir.subVectors(camera.position, refs.controls.target);
            if (_arcDir.lengthSq() > 1e-8) {
              _arcDir.normalize().multiplyScalar(refs.camGoalDist);
              camera.position.copy(refs.controls.target).add(_arcDir);
            }
          }
          if (
            camera.position.distanceTo(refs.camGoalPos) < 0.02 &&
            refs.controls.target.distanceTo(refs.camGoalTarget) < 0.02
          ) {
            camera.position.copy(refs.camGoalPos);
            refs.controls.target.copy(refs.camGoalTarget);
            refs.camGoalPos = null;
            refs.camGoalTarget = null;
            refs.camGoalDist = null;
          }
        }

        refs.controls.update();
        refs.renderer.render(scene, camera);
      } catch {
        // keep animation loop alive
      } finally {
        if (active) {
          if (isSoftwareGl) afterDraw(tick);
          else frameId = requestAnimationFrame(tick);
        }
      }
    };

    const switchToWebGLFallback = async (): Promise<boolean> => {
      if (!active) return false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      const prevTarget = refs.controls ? refs.controls.target.clone() : new THREE.Vector3(0, 0.85, 0);
      unbindDomControls();
      envTex?.dispose();
      envTex = null;
      scene.environment = null;
      refs.rendererReady = false;
      try {
        refs.renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      refs.renderer = renderer;
      bindDomControls(renderer.domElement, prevTarget);
      try {
        await initMakerRenderer(renderer);
        if (!active) return false;
        refs.rendererReady = true;
        sanitizeObjectMorphTargets(scene, {
          maxLayers: getRendererMaxTextureArrayLayers(renderer),
          cloneSharedGeometries: true,
        });
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // ignore
        }
        return true;
      } catch {
        return false;
      }
    };

    void (async () => {
      let ok = false;
      try {
        await initMakerRenderer(renderer);
        if (!active) return;
        if (!isSoftwareGl && isWebGPUFallbackAdapter(renderer)) {
          ok = await switchToWebGLFallback();
        } else {
          ok = true;
        }
      } catch {
        ok = await switchToWebGLFallback();
      }
      if (!active || !ok) return;
      refs.rendererReady = true;
      sanitizeObjectMorphTargets(scene, {
        maxLayers: getRendererMaxTextureArrayLayers(renderer),
        cloneSharedGeometries: true,
      });
      if (!envTex) {
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // ignore
        }
      }
      tick();
    })();

    return () => {
      active = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      resizeObserver.disconnect();
      unbindDomControls();
      refs.worldHandles?.chunkedTerrain?.dispose();
      refs.worldHandles?.grassSystem?.dispose();
      refs.worldHandles?.volumetricAtmosphere?.dispose();
      disposeObject3D(worldContainer);
      disposeObject3D(worldEntitiesContainer);
      disposeObject3D(itemsContainer);
      disposeObject3D(lightsContainer);
      disposeObject3D(camerasContainer);
      disposeObject3D(groundMesh);
      disposeObject3D(gridHelper);
      disposeObject3D(originMarker);
      envTex?.dispose();
      scene.environment = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    stageRef.current?.syncModKeys(false);
  }, [panMode]);

  // Sync active camera switcher
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    if (sceneState.activeCameraId === 'studio') {
      if (refs.activeCameraIdApplied !== 'studio') {
        refs.activeCameraIdApplied = 'studio';
        refs.camera.fov = 45;
        refs.camera.updateProjectionMatrix();
        refs.camGoalTarget = new THREE.Vector3(0, 0.85, 0);
        refs.camGoalPos = new THREE.Vector3(4.8, 3.2, 6.2);
        refs.camGoalDist = null;
      }
      return;
    }
    const targetCam = sceneState.cameras.find((c) => c.id === sceneState.activeCameraId);
    if (targetCam) {
      refs.activeCameraIdApplied = targetCam.id;
      refs.camera.fov = targetCam.fov;
      refs.camera.updateProjectionMatrix();
      refs.camera.position.set(targetCam.position[0], targetCam.position[1], targetCam.position[2]);
      if (!targetCam.lookAtItemId) {
        refs.controls.target.set(targetCam.target[0], targetCam.target[1], targetCam.target[2]);
      }
      refs.camGoalPos = null;
      refs.camGoalTarget = null;
      refs.camGoalDist = null;
      refs.controls.update();
    }
  }, [sceneState.activeCameraId, sceneState.cameras]);

  // Sync Lights in Three.js scene
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    const desiredIds = new Set(sceneState.lights.map((l) => l.id));
    refs.lightGroups.forEach((entry, id) => {
      const def = sceneState.lights.find((l) => l.id === id);
      if (!desiredIds.has(id) || (def && def.kind !== entry.kind)) {
        if (refs.transformControls.object === entry.group) {
          refs.transformControls.detach();
        }
        refs.lightsContainer.remove(entry.group);
        disposeObject3D(entry.group);
        refs.lightGroups.delete(id);
      }
    });
    for (const lDef of sceneState.lights) {
      if (!refs.lightGroups.has(lDef.id)) {
        const built = buildLightFixtureMesh(lDef);
        built.group.userData.storyLightId = lDef.id;
        built.group.position.set(lDef.position[0], lDef.position[1], lDef.position[2]);
        refs.lightsContainer.add(built.group);
        refs.lightGroups.set(lDef.id, { ...built, kind: lDef.kind });
      }
    }
  }, [sceneState.lights]);

  // Sync scene items (characters, props)
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    let cancelled = false;

    const desiredIds = new Set(sceneState.items.map((i) => i.id));
    refs.itemGroups.forEach((entry, id) => {
      if (!desiredIds.has(id)) {
        if (refs.transformControls.object === entry.group) {
          refs.transformControls.detach();
        }
        refs.itemsContainer.remove(entry.group);
        disposeObject3D(entry.group);
        refs.itemGroups.delete(id);
      }
    });

    const syncItems = async () => {
      for (const item of sceneState.items) {
        if (item.kind === 'audio') continue;
        const sig = `${item.kind}|${JSON.stringify(item.actorTarget ?? null)}|${item.customAssetId ?? ''}|${item.entityKind ?? ''}`;
        const existing = refs.itemGroups.get(item.id);
        if (existing && existing.sig === sig) continue;

        if (existing) {
          refs.itemsContainer.remove(existing.group);
          disposeObject3D(existing.group);
          refs.itemGroups.delete(item.id);
        }

        const root = new THREE.Group();
        root.userData.storyItemId = item.id;
        root.position.set(item.position[0], item.position[1], item.position[2]);
        root.rotation.set(
          THREE.MathUtils.degToRad(item.rotationDeg[0]),
          THREE.MathUtils.degToRad(item.rotationDeg[1]),
          THREE.MathUtils.degToRad(item.rotationDeg[2])
        );
        root.scale.set(item.scale[0], item.scale[1], item.scale[2]);

        let runtime: StudioActorRuntime | undefined;
        if (item.kind === 'character' && item.actorTarget) {
          if (item.actorTarget.kind === 'customAsset') {
            const targetAssetId = item.actorTarget.assetId;
            const meta = customAssets.find((a) => a.id === targetAssetId);
            if (meta && !getCachedAssetSync(meta.id)) {
              await loadCustomAssetToCache(meta.id, meta.category).catch(() => null);
            }
          }
          if (cancelled) return;
          const built = instantiateStudioActor(
            {
              id: item.id,
              label: item.name,
              subtitle: item.subtitle ?? '',
              category: item.actorTarget.category,
              archetype: 'humanoid',
              target: item.actorTarget,
            },
            project,
            currentLevel,
            customAssets
          );
          if (built) {
            runtime = built;
            built.instance.setAction(item.animSlot, 0);
            root.add(built.instance.group);
          }
        } else if (item.kind === 'object') {
          let objMesh: THREE.Object3D | null = null;
          if (item.customAssetId) {
            const meta = customAssets.find((a) => a.id === item.customAssetId);
            if (meta && !getCachedAssetSync(meta.id)) {
              await loadCustomAssetToCache(meta.id, meta.category).catch(() => null);
            }
            if (cancelled) return;
            const inst = instantiateCustomModel(item.customAssetId, meta);
            if (inst) objMesh = inst.group;
          }
          if (!objMesh) {
            objMesh = buildEntityMesh(
              makeStoryPreviewLevelEntity(
                `story_${item.id}`,
                item.name,
                item.entityKind ?? 'treasure',
                item.styleTint
              )
            );
          }
          if (objMesh) root.add(objMesh);
        }

        if (cancelled) return;
        refs.itemsContainer.add(root);
        refs.itemGroups.set(item.id, {
          group: root,
          kind: item.kind,
          runtime,
          sig,
          restBonePositions: new Map(),
          lastMatSig: '',
        });
      }
      if (refs.rendererReady) {
        sanitizeObjectMorphTargets(refs.scene, {
          maxLayers: getRendererMaxTextureArrayLayers(refs.renderer),
          cloneSharedGeometries: true,
        });
      }
    };

    void syncItems();
    return () => {
      cancelled = true;
    };
  }, [sceneState.items, project?.id, currentLevel?.id, customAssets]);

  // Sync 3D Camera markers
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    const camIds = new Set(sceneState.cameras.map((c) => c.id));
    refs.cameraGroups.forEach((grp, id) => {
      if (!camIds.has(id)) {
        if (refs.transformControls.object === grp) {
          refs.transformControls.detach();
        }
        refs.camerasContainer.remove(grp);
        disposeObject3D(grp);
        refs.cameraGroups.delete(id);
      }
    });
    for (const cam of sceneState.cameras) {
      if (!refs.cameraGroups.has(cam.id)) {
        const mesh = buildStudioCameraMesh(cam.name);
        mesh.userData.storyCameraId = cam.id;
        mesh.position.set(cam.position[0], cam.position[1], cam.position[2]);
        refs.camerasContainer.add(mesh);
        refs.cameraGroups.set(cam.id, mesh);
      }
    }
  }, [sceneState.cameras]);

  // Globe World Import Toggle
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    const abortController = new AbortController();

    refs.worldHandles?.chunkedTerrain?.dispose();
    refs.worldHandles?.grassSystem?.dispose();
    refs.worldHandles?.volumetricAtmosphere?.dispose();
    refs.worldHandles = null;
    disposeObject3D(refs.worldContainer);
    refs.worldContainer.clear();
    disposeObject3D(refs.worldEntitiesContainer);
    refs.worldEntitiesContainer.clear();

    if (!sceneState.worldImported || !currentLevel) {
      refs.scene.background = new THREE.Color(sceneState.look.skyColor || '#0A1F13');
      return;
    }

    const handles = buildIslandMesh(currentLevel, customAssets, refs.isSoftwareGl, {
      deferFoliage: true,
      deferFoliageSignal: abortController.signal,
      terrainQuality: 'balanced',
    });
    refs.worldHandles = handles;
    refs.worldContainer.add(handles.group);

    for (const ent of currentLevel.entities) {
      const [wx, wz] = levelBoardToWorld(currentLevel, ent.position);
      const wy = getEntitySpawnGroundY(currentLevel, ent, wx, wz);
      const mesh = buildEntityMesh(ent);
      mesh.position.set(wx, wy + (ent.elevationY ?? 0), wz);
      refs.worldEntitiesContainer.add(mesh);
    }

    if (refs.rendererReady) {
      sanitizeObjectMorphTargets(refs.scene, {
        maxLayers: getRendererMaxTextureArrayLayers(refs.renderer),
        cloneSharedGeometries: true,
      });
    }

    return () => {
      abortController.abort();
    };
  }, [sceneState.worldImported, currentLevel, customAssets]);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (
      draggingAssetRef.current ||
      e.dataTransfer.types.includes('application/x-story-asset')
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    let asset = draggingAssetRef.current;
    if (!asset) {
      const raw = e.dataTransfer.getData('application/x-story-asset');
      if (raw) {
        try {
          asset = JSON.parse(raw) as StoryAssetPreviewTarget;
        } catch {
          asset = null;
        }
      }
    }
    draggingAssetRef.current = null;
    if (!asset) return;
    e.preventDefault();

    const refs = stageRef.current;
    if (!refs) {
      onDropAssetAt(asset, [0, 0, 0]);
      return;
    }

    const rect = refs.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, refs.camera);

    const hit = _raycaster.ray.intersectPlane(_groundPlane, _groundHit);
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const dropPos: [number, number, number] = hit
      ? [
          THREE.MathUtils.clamp(round2(hit.x), -25, 25),
          0,
          THREE.MathUtils.clamp(round2(hit.z), -25, 25),
        ]
      : [0, 0, 0];
    onDropAssetAt(asset, dropPos);
  };

  return (
    <div
      ref={mountRef}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      aria-label="Story 3D Viewfinder"
      className="relative flex-1 min-w-0 min-h-0 rounded-2xl border-[3px] border-[#365B43] bg-[#0A1F13] overflow-hidden select-none"
    />
  );
};
