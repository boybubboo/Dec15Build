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
import { buildEntityMesh } from '../../three/proceduralModels';
import { getEntitySpawnGroundY, levelBoardToWorld } from '../../utils/terrain';
import type {
  CustomAssetMeta,
  GameLevel,
  GameProject,
  StoryCameraItem,
  StorySceneItem,
  StorySceneState,
  StoryTransformTool,
  StoryViewAngle,
} from '../../types/maker';
import {
  evaluateItemTransformAtTime,
  makeStoryPreviewLevelEntity,
} from './storyHelpers';

export interface StoryViewportActions {
  snapViewAngle: (angle: StoryViewAngle) => void;
  focusSelected: () => void;
  zoomBy: (factor: number) => void;
  getCameraPose: () => {
    position: [number, number, number];
    target: [number, number, number];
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
  playhead: number; // 0..1
  studioLightIntensity: number;
  studioAmbientWarmth: number;
  viewportActionsRef: React.MutableRefObject<StoryViewportActions | null>;
  onSelectIds: (ids: string[]) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onUpdateCamera: (id: string, patch: Partial<StoryCameraItem>) => void;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _arcDir = new THREE.Vector3();
const _box = new THREE.Box3();
const _boxCenter = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _camTargetVec = new THREE.Vector3();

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

export const StoryViewport3D: React.FC<StoryViewport3DProps> = ({
  project,
  currentLevel,
  customAssets,
  sceneState,
  selectedIds,
  transformTool,
  panMode,
  isPlaying,
  playhead,
  studioLightIntensity,
  studioAmbientWarmth,
  viewportActionsRef,
  onSelectIds,
  onUpdateSceneItem,
  onUpdateCamera,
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
    playhead,
    studioLightIntensity,
    studioAmbientWarmth,
    onSelectIds,
    onUpdateSceneItem,
    onUpdateCamera,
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
    playhead,
    studioLightIntensity,
    studioAmbientWarmth,
    onSelectIds,
    onUpdateSceneItem,
    onUpdateCamera,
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
    keyLight: THREE.DirectionalLight;
    groundMesh: THREE.Mesh;
    gridHelper: THREE.GridHelper;
    originMarker: THREE.Group;
    itemsContainer: THREE.Group;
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
      }
    >;
    cameraGroups: Map<string, THREE.Group>;
    selectionBox: THREE.BoxHelper;
    camGoalPos: THREE.Vector3 | null;
    camGoalTarget: THREE.Vector3 | null;
    camGoalDist: number | null;
    isSoftwareGl: boolean;
    rendererReady: boolean;
    syncModKeys: (ctrlOrShift: boolean) => void;
    activeCameraIdApplied: string;
  } | null>(null);

  // Sync imperative toolbar actions (F/B/T/L/R, Focus, Zoom In/Out, Read Camera Pose)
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
          // Top view with slight +Z offset to prevent gimbal flip
          const tiltZ = dist * 0.02;
          gy = Math.sqrt(Math.max(1e-4, dist * dist - tiltZ * tiltZ));
          gz = tiltZ;
        }
        refs.camGoalTarget = target;
        refs.camGoalPos = new THREE.Vector3(target.x + gx, target.y + gy, target.z + gz);
        refs.camGoalDist = dist;
      },
      focusSelected: () => {
        const refs = stageRef.current;
        if (!refs) return;
        const primaryId = stateRef.current.selectedIds[0];
        let targetPos = new THREE.Vector3(0, 0.85, 0);
        let focusDist = 5.4;

        if (primaryId) {
          const itemEntry = refs.itemGroups.get(primaryId);
          const camGroup = refs.cameraGroups.get(primaryId);
          const targetObj = itemEntry?.group ?? camGroup;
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
    const keyLight = new THREE.DirectionalLight('#FFF6E3', 1.75);
    keyLight.position.set(6, 10, 7);
    const rimLight = new THREE.DirectionalLight('#F3C454', 0.55);
    rimLight.position.set(-6, 4.5, -5.5);
    scene.add(hemiLight, keyLight, rimLight);

    // 3D Dark Green Ground Surface centered at world (0,0,0)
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

    // Subtle Yellow 3D Ground Grid centered at (0, 0, 0)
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

    // Subtle Center Origin Crosshair Marker at (0, 0, 0)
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
    const camerasContainer = new THREE.Group();
    scene.add(worldContainer, worldEntitiesContainer, itemsContainer, camerasContainer);

    const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), '#F3C454');
    selectionBox.visible = false;
    scene.add(selectionBox);

    let transformControls!: TransformControls;
    let controls!: OrbitControls;

    const refs = {
      renderer,
      scene,
      camera,
      controls,
      transformControls,
      gizmoDragging: false,
      lastGizmoDragEndMs: 0,
      hemiLight,
      keyLight,
      groundMesh,
      gridHelper,
      originMarker,
      itemsContainer,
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
        }
      >(),
      cameraGroups: new Map<string, THREE.Group>(),
      selectionBox,
      camGoalPos: null as THREE.Vector3 | null,
      camGoalTarget: null as THREE.Vector3 | null,
      camGoalDist: null as number | null,
      isSoftwareGl,
      rendererReady: false,
      syncModKeys: (_ctrlOrShift: boolean) => {},
      activeCameraIdApplied: 'studio',
    };
    stageRef.current = refs;

    let ctrlOrShiftHeld = false;
    let downX = 0;
    let downY = 0;
    let wasGizmoDown = false;

    const cancelCamGoal = () => {
      refs.camGoalPos = null;
      refs.camGoalTarget = null;
      refs.camGoalDist = null;
    };

    const syncModKeys = (modHeld: boolean) => {
      ctrlOrShiftHeld = modHeld;
      if (!refs.controls) return;
      const shouldPan = stateRef.current.panMode || ctrlOrShiftHeld;
      refs.controls.mouseButtons.LEFT = shouldPan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    };
    refs.syncModKeys = syncModKeys;

    const onKeyDown = (ev: KeyboardEvent) => {
      syncModKeys(ev.ctrlKey || ev.metaKey || ev.shiftKey);
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      syncModKeys(ev.ctrlKey || ev.metaKey || ev.shiftKey);
    };
    const onBlur = () => {
      syncModKeys(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const onGizmoDraggingChanged = (e: { value: unknown }) => {
      const dragging = Boolean(e.value);
      refs.gizmoDragging = dragging;
      if (!dragging) {
        refs.lastGizmoDragEndMs = performance.now();
      }
      if (refs.controls) {
        refs.controls.enabled = !dragging;
      }
    };

    const onGizmoObjectChange = () => {
      const obj = refs.transformControls.object;
      if (!obj) return;
      const cur = stateRef.current;
      const itemId = obj.userData.storyItemId as string | undefined;
      const camId = obj.userData.storyCameraId as string | undefined;
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const round1 = (n: number) => Math.round(n * 10) / 10;

      if (itemId) {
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
      } else if (camId) {
        cur.onUpdateCamera(camId, {
          position: [round2(obj.position.x), round2(obj.position.y), round2(obj.position.z)],
        });
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
      wasGizmoDown = refs.gizmoDragging;
      syncModKeys(ev.ctrlKey || ev.metaKey || ev.shiftKey);
    };

    const onPointerUp = (ev: PointerEvent) => {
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

      domEl.addEventListener('pointerdown', onPointerDown);
      domEl.addEventListener('pointerup', onPointerUp);

      refs.transformControls = transformControls;
      refs.controls = controls;
      syncModKeys(ctrlOrShiftHeld);
    };

    const unbindDomControls = () => {
      const domEl = refs.renderer.domElement;
      domEl.removeEventListener('pointerdown', onPointerDown);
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

        // Update Look studio lighting
        refs.keyLight.intensity = 1.75 * cur.studioLightIntensity;
        refs.hemiLight.intensity = 0.95 * cur.studioAmbientWarmth;

        // Grid visibility
        refs.gridHelper.visible = cur.sceneState.showGrid;
        refs.originMarker.visible = cur.sceneState.showGrid;
        refs.groundMesh.visible = !cur.sceneState.worldImported;

        // Update animated characters + interpolated keyframe transforms
        for (const item of cur.sceneState.items) {
          const entry = refs.itemGroups.get(item.id);
          if (!entry) continue;
          entry.group.visible = item.visible;
          if (!item.visible) continue;

          if (!refs.gizmoDragging || cur.selectedIds[0] !== item.id) {
            const evalTr = evaluateItemTransformAtTime(item, cur.playhead);
            entry.group.position.set(evalTr.position[0], evalTr.position[1], evalTr.position[2]);
            entry.group.rotation.set(
              THREE.MathUtils.degToRad(evalTr.rotationDeg[0]),
              THREE.MathUtils.degToRad(evalTr.rotationDeg[1]),
              THREE.MathUtils.degToRad(evalTr.rotationDeg[2])
            );
            entry.group.scale.set(evalTr.scale[0], evalTr.scale[1], evalTr.scale[2]);
          }

          if (entry.runtime) {
            const inst = entry.runtime.instance;
            if (inst.currentSlot !== item.animSlot) {
              inst.setAction(item.animSlot, 0.14);
            }
            if (cur.isPlaying) {
              inst.setTestOverride(null);
              const withinClip =
                cur.playhead >= item.clipStart &&
                cur.playhead <= item.clipStart + item.clipDuration;
              inst.update(withinClip ? dt * item.animSpeed : 0, item.animSpeed);
            } else {
              const preset = inst.proceduralRig?.getDefaultPresetForSlot(item.animSlot);
              if (preset) {
                inst.setTestOverride({
                  kind: 'presetPreview',
                  preset,
                  timeNorm: cur.playhead,
                  playing: false,
                });
              }
              inst.update(0, item.animSpeed);
            }
          }
        }

        // Update camera rig gizmos & look-at orientation
        for (const camItem of cur.sceneState.cameras) {
          const camGrp = refs.cameraGroups.get(camItem.id);
          if (!camGrp) continue;
          camGrp.visible = cur.sceneState.activeCameraId !== camItem.id;
          if (!refs.gizmoDragging || cur.selectedIds[0] !== camItem.id) {
            camGrp.position.set(camItem.position[0], camItem.position[1], camItem.position[2]);
          }
          _camTargetVec.set(camItem.target[0], camItem.target[1], camItem.target[2]);
          camGrp.lookAt(_camTargetVec);
        }

        // Update selection outline box
        const primaryId = cur.selectedIds[0];
        const primaryObj =
          (primaryId ? refs.itemGroups.get(primaryId)?.group : undefined) ??
          (primaryId ? refs.cameraGroups.get(primaryId) : undefined) ??
          null;
        if (primaryObj && primaryObj.visible) {
          refs.selectionBox.setFromObject(primaryObj);
          refs.selectionBox.visible = true;
        } else {
          refs.selectionBox.visible = false;
        }

        // Attach TransformControls when Move/Rotate/Scale tool is active
        if (cur.transformTool === 'select' || !primaryObj || !primaryObj.visible) {
          if (refs.transformControls.object) {
            refs.transformControls.detach();
          }
        } else {
          const desiredMode =
            cur.transformTool === 'move'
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

        // Smooth camera goal animation (for F/B/T/L/R, Focus, Zoom buttons)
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
        // keep animation loop alive across transient errors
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

  // Sync panMode toggle with OrbitControls left button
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
      refs.controls.target.set(targetCam.target[0], targetCam.target[1], targetCam.target[2]);
      refs.camGoalPos = null;
      refs.camGoalTarget = null;
      refs.camGoalDist = null;
      refs.controls.update();
    }
  }, [sceneState.activeCameraId, sceneState.cameras]);

  // Sync scene items (characters, objects) in Three.js scene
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
        const sig = `${item.kind}|${JSON.stringify(item.actorTarget ?? null)}|${item.customAssetId ?? ''}|${item.entityKind ?? ''}|${item.styleTint ?? ''}`;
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
        refs.itemGroups.set(item.id, { group: root, kind: item.kind, runtime, sig });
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
      refs.scene.background = new THREE.Color('#0A1F13');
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

  return (
    <div
      ref={mountRef}
      aria-label="Story 3D Viewfinder"
      className="relative flex-1 min-w-0 min-h-0 rounded-2xl border-[3px] border-[#365B43] bg-[#0A1F13] overflow-hidden select-none"
    />
  );
};
