import type { MakerStore } from '../../store/useMakerStore';
import {
  createDefaultLivingLife,
  type CustomClipSlot,
  type StoryAnimLayerMask,
  type StoryBeatMarker,
  type StoryCameraItem,
  type StoryCameraLookCue,
  type StoryMotionChainStep,
  type StorySceneItem,
  type StorySceneKeyframe,
  type StorySceneState,
} from '../../types/maker';
import {
  clampNum,
  STORY_BACKDROPS,
  STORY_EXPRESSION_PRESETS,
  STORY_LOOK_PRESETS,
  STORY_MOTION_PRESETS,
} from '../../components/story/storyHelpers';
import { uid } from '../../utils/terrain';

const VALID_MASKS = new Set<StoryAnimLayerMask>([
  'fullBody',
  'upperBody',
  'armsOnly',
  'headFace',
  'legsOnly',
]);

const VALID_FRAMINGS = new Set(['wide', 'medium', 'closeup', 'lowAngle']);

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function vec3(v: unknown, fallback: [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return fallback;
  return [
    num(v[0], fallback[0]),
    num(v[1], fallback[1]),
    num(v[2], fallback[2]),
  ];
}

function findSceneItemByIdOrName(
  items: StorySceneItem[],
  idRaw: unknown,
  nameRaw: unknown,
  kindFilter?: 'character' | 'object'
): StorySceneItem | undefined {
  const candidates = kindFilter ? items.filter((i) => i.kind === kindFilter) : items;
  if (typeof idRaw === 'string' && idRaw.trim()) {
    const byId = candidates.find((i) => i.id === idRaw.trim());
    if (byId) return byId;
  }
  if (typeof nameRaw === 'string' && nameRaw.trim()) {
    const q = nameRaw.trim().toLowerCase();
    const exact = candidates.find((i) => i.name.toLowerCase() === q);
    if (exact) return exact;
    const partial = candidates.find(
      (i) => i.name.toLowerCase().includes(q) || q.includes(i.name.toLowerCase())
    );
    if (partial) return partial;
  }
  return undefined;
}

function resolvePreset(rawPresetId: unknown, rawSlot: unknown) {
  if (typeof rawPresetId === 'string') {
    const byId = STORY_MOTION_PRESETS.find((p) => p.id === rawPresetId);
    if (byId) return byId;
    const q = rawPresetId.trim().toLowerCase();
    const byLabel = STORY_MOTION_PRESETS.find(
      (p) => p.label.toLowerCase() === q || p.slot.toLowerCase() === q
    );
    if (byLabel) return byLabel;
  }
  if (typeof rawSlot === 'string') {
    const q = rawSlot.trim().toLowerCase();
    const bySlot = STORY_MOTION_PRESETS.find((p) => p.slot.toLowerCase() === q);
    if (bySlot) return bySlot;
  }
  return STORY_MOTION_PRESETS[0];
}

export function sanitizeAndApplyStoryDirectorResult(
  scene: StorySceneState,
  raw: Record<string, unknown>,
  options?: { modifyExisting?: boolean }
): { nextScene: StorySceneState; summary: string } {
  const modifyExisting = options?.modifyExisting ?? true;
  const durationSec = clampNum(num(raw.durationSec, scene.duration), 4, 60);

  let nextLook = { ...scene.look };
  let nextWorldImported = scene.worldImported;
  let nextLights = scene.lights.map((l) => ({ ...l }));

  const lookPresetId = typeof raw.lookPresetId === 'string' ? raw.lookPresetId.trim() : '';
  const lookDef = STORY_LOOK_PRESETS.find((p) => p.id === lookPresetId);
  if (lookDef) {
    nextLook = {
      ...nextLook,
      ...lookDef.patch,
      presetId: lookDef.id,
    };
    const bd = lookDef.patch.backdropId
      ? STORY_BACKDROPS.find((b) => b.id === lookDef.patch.backdropId)
      : undefined;
    if (bd) {
      nextWorldImported = Boolean(bd.worldImported);
    }
    const rad = ((lookDef.patch.sunAngleDeg ?? 42) * Math.PI) / 180;
    const keyPos: [number, number, number] = [
      Number((Math.cos(rad) * 8).toFixed(2)),
      7.5,
      Number((Math.sin(rad) * 8).toFixed(2)),
    ];
    nextLights = nextLights.map((l, idx) =>
      idx === 0 || l.id === 'light_key_sun' || l.id === 'key_light'
        ? {
            ...l,
            color: lookDef.keyColor,
            intensity: lookDef.keyIntensity,
            position: keyPos,
          }
        : l
    );
  }

  if (typeof raw.godRaysEnabled === 'boolean') {
    nextLook.godRaysEnabled = raw.godRaysEnabled;
    if (raw.godRaysEnabled && (nextLook.godRaysIntensity ?? 0) <= 0) {
      nextLook.godRaysIntensity = 0.85;
    }
  }

  let nextItems = scene.items.map((i) => ({ ...i }));
  const charDirectives = Array.isArray(raw.characters) ? raw.characters : [];
  const touchedCharIds = new Set<string>();
  let updatedMotionCount = 0;
  let updatedDialogueCount = 0;

  charDirectives.forEach((rawChar, cIdx) => {
    if (!rawChar || typeof rawChar !== 'object') return;
    const c = rawChar as Record<string, unknown>;
    const charItems = nextItems.filter((i) => i.kind === 'character');
    let targetItem =
      findSceneItemByIdOrName(nextItems, c.characterId, c.characterName, 'character') ??
      (cIdx < charItems.length && !touchedCharIds.has(charItems[cIdx].id)
        ? charItems[cIdx]
        : undefined);
    if (!targetItem) return;
    touchedCharIds.add(targetItem.id);

    const existingLife = targetItem.livingLife ?? createDefaultLivingLife();
    const rawLife =
      c.livingLife && typeof c.livingLife === 'object'
        ? (c.livingLife as Record<string, unknown>)
        : null;

    let resolvedLookAtId: string | null | undefined = existingLife.lookAtTargetId;
    if (c.lookAtTargetName === null || c.lookAtTargetName === 'none') {
      resolvedLookAtId = null;
    } else if (typeof c.lookAtTargetName === 'string' && c.lookAtTargetName.trim()) {
      const targetStr = c.lookAtTargetName.trim();
      if (targetStr.toLowerCase() === 'camera' || targetStr.toLowerCase() === 'active camera') {
        resolvedLookAtId = 'camera';
      } else {
        const tgt = findSceneItemByIdOrName(nextItems, undefined, targetStr);
        if (tgt && tgt.id !== targetItem.id) {
          resolvedLookAtId = tgt.id;
        }
      }
    }

    const expressionId =
      typeof c.expressionId === 'string' &&
      STORY_EXPRESSION_PRESETS.some((e) => e.id === c.expressionId)
        ? c.expressionId
        : targetItem.expressionId ?? 'neutral';

    // Build motion chain steps
    const rawSteps = Array.isArray(c.motionSteps) ? c.motionSteps : [];
    const newChain: StoryMotionChainStep[] = [];
    for (const rawStep of rawSteps) {
      if (!rawStep || typeof rawStep !== 'object') continue;
      const st = rawStep as Record<string, unknown>;
      const preset = resolvePreset(st.presetId, st.slot);
      const bodyMaskRaw = typeof st.bodyMask === 'string' ? st.bodyMask : 'fullBody';
      const bodyMask: StoryAnimLayerMask = VALID_MASKS.has(bodyMaskRaw as StoryAnimLayerMask)
        ? (bodyMaskRaw as StoryAnimLayerMask)
        : 'fullBody';
      const startSec = clampNum(num(st.startSec, 0), 0, Math.max(0.2, durationSec - 0.3));
      const stepDurSec = clampNum(num(st.durationSec, 2.5), 0.35, durationSec);
      const startTime = clampNum(startSec / durationSec, 0, 0.96);
      const durationNorm = clampNum(stepDurSec / durationSec, 0.04, 1 - startTime);
      newChain.push({
        id: `mstep_${uid()}`,
        presetId: preset.id,
        label: preset.label,
        slot: (st.slot as CustomClipSlot) || preset.slot,
        bodyMask,
        speed: clampNum(num(st.speed, preset.defaultSpeed), 0.3, 2.2),
        blendIn: clampNum(num(st.blendIn, 0.28), 0.05, 0.65),
        blendOut: clampNum(num(st.blendOut, 0.25), 0.05, 0.65),
        holdPose: Boolean(st.holdPose),
        mirror: Boolean(st.mirror),
        loop: typeof st.loop === 'boolean' ? st.loop : true,
        startTime,
        durationNorm,
      });
    }
    updatedMotionCount += newChain.length;

    // Build transform path keyframes
    const rawPath = Array.isArray(c.pathPoints) ? c.pathPoints : [];
    const newKeyframes: StorySceneKeyframe[] = [];
    for (const rawPt of rawPath) {
      if (!rawPt || typeof rawPt !== 'object') continue;
      const pt = rawPt as Record<string, unknown>;
      const tNorm = clampNum(num(pt.timeSec, 0) / durationSec, 0, 1);
      newKeyframes.push({
        id: `kf_${uid()}`,
        time: tNorm,
        kind: 'transform',
        holdPose: Boolean(pt.hold),
        position: vec3(pt.position, targetItem.position),
        rotationDeg: vec3(pt.rotationDeg, targetItem.rotationDeg),
        scale: [...targetItem.scale],
      });
    }
    newKeyframes.sort((a, b) => a.time - b.time);

    const dialogueText =
      typeof c.dialogueText === 'string'
        ? c.dialogueText.trim()
        : targetItem.dialogueText ?? '';
    if (typeof c.dialogueText === 'string' && c.dialogueText.trim()) {
      updatedDialogueCount += 1;
    }
    const dialogueStartNorm =
      typeof c.dialogueStartSec === 'number' && Number.isFinite(c.dialogueStartSec)
        ? clampNum(c.dialogueStartSec / durationSec, 0, 0.94)
        : targetItem.dialogueStartNorm;
    const dialogueDurationNorm =
      typeof c.dialogueDurationSec === 'number' && Number.isFinite(c.dialogueDurationSec)
        ? clampNum(c.dialogueDurationSec / durationSec, 0.05, 1)
        : targetItem.dialogueDurationNorm;

    const firstStep = newChain.find((s) => !s.bodyMask || s.bodyMask === 'fullBody') ?? newChain[0];
    const firstPos = newKeyframes[0]?.position ?? targetItem.position;
    const firstRot = newKeyframes[0]?.rotationDeg ?? targetItem.rotationDeg;

    const updatedItem: StorySceneItem = {
      ...targetItem,
      position: firstPos,
      rotationDeg: firstRot,
      expressionId,
      dialogueText,
      dialogueStartNorm,
      dialogueDurationNorm,
      animSlot: firstStep?.slot ?? targetItem.animSlot,
      animSpeed: firstStep?.speed ?? targetItem.animSpeed,
      motionChain:
        newChain.length > 0
          ? newChain
          : modifyExisting
          ? targetItem.motionChain
          : [],
      keyframes:
        newKeyframes.length > 0
          ? newKeyframes
          : targetItem.keyframes,
      animationLayers: undefined,
      activeLayerId: undefined,
      livingLife: {
        ...existingLife,
        enabled: true,
        autoBlink: rawLife && typeof rawLife.autoBlink === 'boolean' ? rawLife.autoBlink : existingLife.autoBlink,
        eyeSaccades: rawLife && typeof rawLife.eyeSaccades === 'boolean' ? rawLife.eyeSaccades : existingLife.eyeSaccades,
        breathing: rawLife && typeof rawLife.breathing === 'boolean' ? rawLife.breathing : existingLife.breathing,
        dialogueHeadMotion:
          rawLife && typeof rawLife.dialogueHeadMotion === 'boolean'
            ? rawLife.dialogueHeadMotion
            : existingLife.dialogueHeadMotion,
        lookAtTargetId: resolvedLookAtId,
      },
    };

    nextItems = nextItems.map((it) => (it.id === updatedItem.id ? updatedItem : it));
  });

  // Camera Cuts -> create director cameras + cameraLookCues
  const rawCuts = Array.isArray(raw.cameraCuts) ? raw.cameraCuts : [];
  let nextCameras: StoryCameraItem[] = modifyExisting
    ? scene.cameras.map((c) => ({ ...c }))
    : [scene.cameras[0] ?? { id: 'cam_main', name: 'Main Camera', position: [0, 2.2, 6.2], target: [0, 0.9, 0], fov: 45 }];
  const newCameraCues: StoryCameraLookCue[] = [];

  rawCuts.forEach((rawCut, idx) => {
    if (!rawCut || typeof rawCut !== 'object') return;
    const cut = rawCut as Record<string, unknown>;
    const tNorm = clampNum(num(cut.timeSec, idx * (durationSec / Math.max(1, rawCuts.length))) / durationSec, 0, 0.98);
    const label =
      typeof cut.label === 'string' && cut.label.trim()
        ? cut.label.trim()
        : `Shot ${idx + 1}`;
    const framing =
      typeof cut.framing === 'string' && VALID_FRAMINGS.has(cut.framing)
        ? (cut.framing as 'wide' | 'medium' | 'closeup' | 'lowAngle')
        : 'medium';

    const targetItem = findSceneItemByIdOrName(nextItems, undefined, cut.targetCharacterName, 'character')
      ?? nextItems.find((i) => i.kind === 'character');
    const anchor = targetItem?.position ?? [0, 0, 0];

    let offset: [number, number, number] = [1.1, 1.5, 3.2];
    let targetOffsetY = 1.05;
    let fov = 45;
    if (framing === 'wide') {
      offset = [2.8, 2.3, 6.2];
      targetOffsetY = 0.9;
      fov = 50;
    } else if (framing === 'closeup') {
      offset = [0.35, 1.55, 1.45];
      targetOffsetY = 1.42;
      fov = 34;
    } else if (framing === 'lowAngle') {
      offset = [1.3, 0.45, 2.9];
      targetOffsetY = 1.15;
      fov = 40;
    }

    let cam = nextCameras.find((c) => c.name.toLowerCase() === label.toLowerCase());
    if (!cam) {
      if (nextCameras.length < 6) {
        cam = {
          id: `cam_${uid()}`,
          name: label,
          position: [anchor[0] + offset[0], anchor[1] + offset[1], anchor[2] + offset[2]],
          target: [anchor[0], anchor[1] + targetOffsetY, anchor[2]],
          fov,
          lookAtItemId: framing === 'wide' ? null : targetItem?.id ?? null,
          dofEnabled:
            typeof raw.dofEnabled === 'boolean' ? raw.dofEnabled : framing === 'closeup',
        };
        nextCameras.push(cam);
      } else {
        cam = nextCameras[idx % nextCameras.length];
      }
    }

    newCameraCues.push({
      id: `cue_${uid()}`,
      time: tNorm,
      kind: 'camera',
      label,
      cameraId: cam.id,
    });
  });

  if (typeof raw.dofEnabled === 'boolean') {
    nextCameras = nextCameras.map((c) => ({
      ...c,
      dofEnabled: raw.dofEnabled as boolean,
      dofBokehScale: c.dofBokehScale ?? 3.0,
      dofFocalLength: c.dofFocalLength ?? 28,
    }));
  }

  // Beats
  const rawBeats = Array.isArray(raw.beats) ? raw.beats : [];
  const newBeats: StoryBeatMarker[] = [];
  rawBeats.forEach((rawBeat, idx) => {
    if (!rawBeat || typeof rawBeat !== 'object') return;
    const b = rawBeat as Record<string, unknown>;
    const name =
      typeof b.label === 'string' && b.label.trim()
        ? b.label.trim()
        : typeof b.name === 'string' && b.name.trim()
        ? b.name.trim()
        : `Beat ${idx + 1}`;
    newBeats.push({
      id: `beat_${uid()}`,
      time: clampNum(num(b.timeSec, 0) / durationSec, 0, 1),
      name,
      color: typeof b.color === 'string' ? b.color : '#F3C454',
    });
  });

  const nextCameraLookCues =
    newCameraCues.length > 0
      ? newCameraCues
      : modifyExisting
      ? scene.cameraLookCues ?? []
      : [];

  const nextBeats =
    newBeats.length > 0
      ? newBeats
      : modifyExisting
      ? scene.beats ?? []
      : [];

  const nextScene: StorySceneState = {
    ...scene,
    duration: durationSec,
    worldImported: nextWorldImported,
    look: nextLook,
    lights: nextLights,
    items: nextItems,
    cameras: nextCameras,
    activeCameraId: newCameraCues[0]?.cameraId ?? scene.activeCameraId,
    cameraLookCues: nextCameraLookCues,
    beats: nextBeats,
  };

  const summaryParts: string[] = [];
  if (typeof raw.summary === 'string' && raw.summary.trim()) {
    summaryParts.push(raw.summary.trim());
  } else {
    summaryParts.push(`Directed ${touchedCharIds.size} character(s) across ${durationSec.toFixed(1)}s`);
  }
  if (updatedMotionCount > 0) summaryParts.push(`${updatedMotionCount} motion clips`);
  if (updatedDialogueCount > 0) summaryParts.push(`${updatedDialogueCount} dialogue lines`);
  if (newCameraCues.length > 0) summaryParts.push(`${newCameraCues.length} camera cuts`);

  return {
    nextScene,
    summary: summaryParts.join(' · '),
  };
}

export function applyStoryDirectorToStore(
  store: MakerStore,
  raw: Record<string, unknown>,
  options?: { modifyExisting?: boolean }
): string {
  const currentScene = store.currentProject?.storyScene;
  if (!currentScene) {
    return 'Open Story Studio first to direct this scene.';
  }
  const { nextScene, summary } = sanitizeAndApplyStoryDirectorResult(currentScene, raw, options);
  store.updateProject('AI Direct Scene', (proj) => ({
    ...proj,
    storyScene: nextScene,
  }));
  return summary;
}
