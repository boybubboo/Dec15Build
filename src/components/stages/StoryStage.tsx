import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import {
  getPhoneme,
  type MouthShape,
} from '../../three/animation/voiceDirector';
import {
  createDefaultStoryLights,
  createDefaultStoryLook,
  createDefaultStoryScene,
  type StoryAttachJoint,
  type StoryBeatMarker,
  type StoryCameraItem,
  type StoryCameraLookCue,
  type StoryFps,
  type StoryLeftTab,
  type StoryLightItem,
  type StoryLookSettings,
  type StoryMotionChainStep,
  type StoryPuppetJointPose,
  type StoryPuppetPartId,
  type StorySceneItem,
  type StorySceneKeyframe,
  type StorySceneState,
  type StoryTransformTool,
} from '../../types/maker';
import { AudioEngine } from '../../utils/audio/audio';
import { uid } from '../../utils/terrain';
import { StoryLeftPanel } from '../story/StoryLeftPanel';
import { StoryRightPanel } from '../story/StoryRightPanel';
import {
  StoryTimeline,
  type TimelineSelectionTarget,
} from '../story/StoryTimeline';
import { StoryToolbar } from '../story/StoryToolbar';
import {
  StoryViewport3D,
  type StoryViewportActions,
} from '../story/StoryViewport3D';
import {
  bakePropPhysicsKeyframes,
  clampNum,
  EMPTY_PUPPET_JOINT_POSE,
  formatFrameTimecode,
  resolveMotionChainSpans,
  smoothKeyframesPath,
  STORY_BACKDROPS,
  STORY_LOOK_PRESETS,
  STORY_PUPPET_PARTS,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryCameraFramingPreset,
  type StoryModifyContext,
  type StoryMotionPresetDef,
} from '../story/storyHelpers';

const SPEECH_VISEME_CYCLE = ['ai', 'e', 'o', 'mbp', 'lth', 'u', 'cdg', 'fv'];

function normalizeStorySceneState(raw: StorySceneState | undefined): StorySceneState {
  const base = createDefaultStoryScene();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    lights: raw.lights && raw.lights.length > 0 ? raw.lights : createDefaultStoryLights(),
    look: { ...createDefaultStoryLook(), ...(raw.look ?? {}) },
    cameras: raw.cameras ?? base.cameras,
    items: raw.items ?? base.items,
    fps: raw.fps ?? 30,
    autoKey: Boolean(raw.autoKey),
    timelineZoom: raw.timelineZoom ?? 1,
    smoothPathStrength: raw.smoothPathStrength ?? 0.35,
    cameraLookCues: raw.cameraLookCues ?? [],
    beats: raw.beats ?? base.beats ?? [],
    customVisemeOverrides: raw.customVisemeOverrides ?? {},
  };
}

export const StoryStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel, customAssets } = store;

  const sceneState: StorySceneState = useMemo(
    () => normalizeStorySceneState(currentProject?.storyScene),
    [currentProject?.storyScene]
  );

  const updateStoryScene = useCallback(
    (updater: (prev: StorySceneState) => StorySceneState, recordUndo = false) => {
      store.updateProject(
        'Story Scene Edit',
        (p) => ({
          ...p,
          storyScene: updater(normalizeStorySceneState(p.storyScene)),
        }),
        recordUndo
      );
    },
    [store]
  );

  const [leftTab, setLeftTab] = useState<StoryLeftTab>('scene');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const first = sceneState.items[0]?.id;
    return first ? [first] : [];
  });
  const [modifyContext, setModifyContext] = useState<StoryModifyContext>(() => {
    const first = sceneState.items[0]?.id;
    return first ? { kind: 'sceneItem', itemId: first } : null;
  });

  const [transformTool, setTransformTool] = useState<StoryTransformTool>('select');
  const [panMode, setPanMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [activeViewportFov, setActiveViewportFov] = useState(45);

  // Live Puppet Record state
  const [isRecording, setIsRecording] = useState(false);
  const [recordCountdown, setRecordCountdown] = useState<number | null>(null);
  const [useCountdown, setUseCountdown] = useState(true);

  // One-click Fullscreen Preview ("Play Show")
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  // Motion chain & speech preview live playback state
  const [isPlayingChain, setIsPlayingChain] = useState(false);
  const [isSpeakingPreview, setIsSpeakingPreview] = useState(false);
  const [speakingTargetId, setSpeakingTargetId] = useState<string | null>(null);
  const [speakingMouth, setSpeakingMouth] = useState<Partial<MouthShape> | null>(null);

  const viewportActionsRef = useRef<StoryViewportActions | null>(null);
  const draggingAssetRef = useRef<StoryAssetPreviewTarget | null>(null);
  const activeAudioNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const triggeredAudioThisLoopRef = useRef<Set<string>>(new Set());
  const speechAudioRef = useRef<AudioBufferSourceNode | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const playheadRef = useRef(0);
  playheadRef.current = playhead;

  const activeCharacter = useMemo(() => {
    const primaryId = selectedIds[0];
    if (primaryId) {
      const exact = sceneState.items.find(
        (i) => i.id === primaryId && i.kind === 'character'
      );
      if (exact) return exact;
      const prop = sceneState.items.find((i) => i.id === primaryId);
      if (prop?.parentItemId) {
        const parent = sceneState.items.find(
          (i) => i.id === prop.parentItemId && i.kind === 'character'
        );
        if (parent) return parent;
      }
    }
    return sceneState.items.find((i) => i.kind === 'character') ?? null;
  }, [selectedIds, sceneState.items]);

  useEffect(() => {
    const validIds = new Set([
      ...sceneState.items.map((i) => i.id),
      ...sceneState.lights.map((l) => l.id),
      ...sceneState.cameras.map((c) => c.id),
    ]);
    setSelectedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length !== prev.length ? next : prev;
    });
  }, [currentProject?.id, sceneState.items, sceneState.lights, sceneState.cameras]);

  useEffect(() => {
    if (sceneState.activeCameraId === 'studio') {
      setActiveViewportFov(45);
    } else {
      const cam = sceneState.cameras.find((c) => c.id === sceneState.activeCameraId);
      if (cam) setActiveViewportFov(cam.fov);
    }
  }, [sceneState.activeCameraId, sceneState.cameras]);

  // Esc exits Play Show fullscreen preview cleanly
  useEffect(() => {
    if (!isPreviewMode) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsPreviewMode(false);
        setIsPlaying(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPreviewMode]);

  const stopSpeechPreview = useCallback(() => {
    if (speechTimerRef.current !== null) {
      window.clearInterval(speechTimerRef.current);
      speechTimerRef.current = null;
    }
    if (speechAudioRef.current) {
      try {
        speechAudioRef.current.stop();
      } catch {
        // ignore
      }
      speechAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setIsSpeakingPreview(false);
    setSpeakingTargetId(null);
    setSpeakingMouth(null);
  }, []);

  useEffect(
    () => () => {
      stopSpeechPreview();
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
    },
    [stopSpeechPreview]
  );

  const stopAllSceneAudio = useCallback(() => {
    for (const node of activeAudioNodesRef.current) {
      try {
        node.stop();
      } catch {
        // ignore
      }
    }
    activeAudioNodesRef.current = [];
    triggeredAudioThisLoopRef.current.clear();
  }, []);

  const handleApplyLookPreset = useCallback(
    (presetId: string) => {
      const preset = STORY_LOOK_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const rad = ((preset.patch.sunAngleDeg ?? 42) * Math.PI) / 180;
      const keyPos: [number, number, number] = [
        Number((Math.cos(rad) * 8).toFixed(2)),
        8.5,
        Number((Math.sin(rad) * 8).toFixed(2)),
      ];
      updateStoryScene(
        (prev) => ({
          ...prev,
          look: { ...prev.look, ...preset.patch, presetId: preset.id },
          lights: prev.lights.map((l) =>
            l.id === 'light_key_sun'
              ? {
                  ...l,
                  color: preset.keyColor,
                  intensity: preset.keyIntensity,
                  position: keyPos,
                }
              : l
          ),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  // Timeline playback loop + multi-track audio triggers + Camera/Look Cues
  useEffect(() => {
    if (!isPlaying) {
      stopAllSceneAudio();
      return;
    }

    let active = true;
    let rafId = 0;
    let lastTs = performance.now();
    let curNorm = playheadRef.current;

    const triggerAudioItem = async (item: StorySceneItem) => {
      if (!item.audioClipId || !item.visible) return;
      const res = await AudioEngine.getClipBuffer(item.audioClipId);
      if (!active || !res.buffer) return;
      const ctx = AudioEngine.getContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = clampNum(item.volume, 0, 1);
      src.buffer = res.buffer;
      src.connect(gain);
      gain.connect(ctx.destination);

      const trimStart = clampNum(item.clipTrimStart ?? 0, 0, 0.85);
      const offsetSec = trimStart * res.buffer.duration;
      const playDurSec = Math.max(0.05, item.clipDuration * sceneState.duration);
      src.loop = Boolean(item.loop);
      if (src.loop) {
        src.start(0, offsetSec);
      } else {
        const remaining = Math.max(0.05, res.buffer.duration - offsetSec);
        src.start(0, offsetSec, Math.min(playDurSec, remaining));
      }
      activeAudioNodesRef.current.push(src);
    };

    const step = (now: number) => {
      if (!active) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const dur = Math.max(0.5, sceneState.duration);
      const prevNorm = curNorm;
      let nextNorm = curNorm + dt / dur;

      if (nextNorm >= 1) {
        if (sceneState.loop && !isRecording) {
          nextNorm = nextNorm % 1;
          triggeredAudioThisLoopRef.current.clear();
        } else {
          nextNorm = 1;
          curNorm = 1;
          setPlayhead(1);
          setIsPlaying(false);
          if (isRecording) setIsRecording(false);
          return;
        }
      }

      // Trigger Audio Clips
      for (const item of sceneState.items) {
        if (item.kind !== 'audio' || !item.visible || !item.audioClipId) continue;
        const already = triggeredAudioThisLoopRef.current.has(item.id);
        const crossedStart =
          (prevNorm <= item.clipStart && nextNorm >= item.clipStart) ||
          (nextNorm < prevNorm && item.clipStart <= nextNorm);
        if (!already && crossedStart) {
          triggeredAudioThisLoopRef.current.add(item.id);
          void triggerAudioItem(item);
        }
      }

      // Evaluate Camera & Look Cues crossed on this frame
      for (const cue of sceneState.cameraLookCues ?? []) {
        const crossed =
          (prevNorm < cue.time && nextNorm >= cue.time) ||
          (nextNorm < prevNorm && cue.time <= nextNorm);
        if (!crossed) continue;
        if (cue.kind === 'camera' && cue.cameraId) {
          updateStoryScene((prev) => ({ ...prev, activeCameraId: cue.cameraId! }));
        } else if (cue.kind === 'look' && cue.lookPresetId) {
          handleApplyLookPreset(cue.lookPresetId);
        }
      }

      curNorm = nextNorm;
      setPlayhead(nextNorm);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      stopAllSceneAudio();
    };
  }, [
    isPlaying,
    isRecording,
    sceneState.duration,
    sceneState.loop,
    sceneState.items,
    sceneState.cameraLookCues,
    stopAllSceneAudio,
    updateStoryScene,
    handleApplyLookPreset,
  ]);

  const handleViewportSelectIds = useCallback(
    (ids: string[]) => {
      setSelectedIds(ids);
      const firstId = ids[0];
      if (!firstId) {
        setModifyContext(null);
        return;
      }
      if (sceneState.items.some((i) => i.id === firstId)) {
        setModifyContext({ kind: 'sceneItem', itemId: firstId });
      } else if (sceneState.lights.some((l) => l.id === firstId)) {
        setModifyContext({ kind: 'light', lightId: firstId });
      } else if (sceneState.cameras.some((c) => c.id === firstId)) {
        setModifyContext({ kind: 'camera', cameraId: firstId });
      }
    },
    [sceneState.items, sceneState.lights, sceneState.cameras]
  );

  const handleSelectAndFocus = useCallback(
    (id: string, kind: 'sceneItem' | 'light' | 'camera') => {
      setSelectedIds([id]);
      if (kind === 'sceneItem') setModifyContext({ kind: 'sceneItem', itemId: id });
      else if (kind === 'light') setModifyContext({ kind: 'light', lightId: id });
      else setModifyContext({ kind: 'camera', cameraId: id });
      viewportActionsRef.current?.focusTarget(id);
    },
    []
  );

  // Upserts a keyframe at current playhead (used by Auto-Key & Live Puppet Record)
  const upsertKeyframeAtCurrentTime = useCallback(
    (
      item: StorySceneItem,
      kind: 'transform' | 'pose' | 'face',
      tRaw: number,
      minDelta = 0.015
    ): StorySceneKeyframe[] => {
      const t = clampNum(Math.round(tRaw * 1000) / 1000, 0, 1);
      const nearIdx = item.keyframes.findIndex(
        (kf) => Math.abs(kf.time - t) < minDelta && (kf.kind ?? 'transform') === kind
      );
      const nextKf: StorySceneKeyframe = {
        id: nearIdx >= 0 ? item.keyframes[nearIdx].id : `kf_${uid()}`,
        time: t,
        kind,
        position: [...item.position] as [number, number, number],
        rotationDeg: [...item.rotationDeg] as [number, number, number],
        scale: [...item.scale] as [number, number, number],
        puppetPose: item.puppetPose ? { ...item.puppetPose } : undefined,
        expressionId: item.expressionId,
        visemeId: item.visemeId,
      };
      return nearIdx >= 0
        ? item.keyframes.map((kf, idx) => (idx === nearIdx ? nextKf : kf))
        : [...item.keyframes, nextKf].sort((a, b) => a.time - b.time);
    },
    []
  );

  const handleUpdateSceneItem = useCallback(
    (id: string, patch: Partial<StorySceneItem>) => {
      const tNow = playheadRef.current;
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, ...patch };
          const isTransformEdit = Boolean(patch.position || patch.rotationDeg || patch.scale);
          if (isTransformEdit) {
            if (prev.autoKey || isRecording) {
              updated.keyframes = upsertKeyframeAtCurrentTime(
                updated,
                'transform',
                tNow,
                isRecording ? 0.018 : 0.025
              );
            } else if (updated.keyframes.length <= 1) {
              updated.keyframes = [
                {
                  id: updated.keyframes[0]?.id ?? `kf_${uid()}`,
                  time: updated.keyframes[0]?.time ?? 0,
                  kind: 'transform',
                  position: updated.position,
                  rotationDeg: updated.rotationDeg,
                  scale: updated.scale,
                },
              ];
            }
          }
          return updated;
        }),
      }));
    },
    [isRecording, updateStoryScene, upsertKeyframeAtCurrentTime]
  );

  const handleUpdateLight = useCallback(
    (id: string, patch: Partial<StoryLightItem>) => {
      updateStoryScene((prev) => ({
        ...prev,
        lights: prev.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      }));
    },
    [updateStoryScene]
  );

  const handleUpdateCamera = useCallback(
    (id: string, patch: Partial<StoryCameraItem>) => {
      updateStoryScene((prev) => ({
        ...prev,
        cameras: prev.cameras.map((cam) => (cam.id === id ? { ...cam, ...patch } : cam)),
      }));
    },
    [updateStoryScene]
  );

  const handleToggleVisibility = useCallback(
    (id: string, kind: 'sceneItem' | 'light') => {
      if (kind === 'sceneItem') {
        updateStoryScene((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === id ? { ...item, visible: !item.visible } : item
          ),
        }));
      } else {
        updateStoryScene((prev) => ({
          ...prev,
          lights: prev.lights.map((l) =>
            l.id === id ? { ...l, visible: !l.visible } : l
          ),
        }));
      }
    },
    [updateStoryScene]
  );

  const handleToggleLock = useCallback(
    (id: string, kind: 'sceneItem' | 'light' | 'camera') => {
      updateStoryScene((prev) => ({
        ...prev,
        items:
          kind === 'sceneItem'
            ? prev.items.map((i) => (i.id === id ? { ...i, locked: !i.locked } : i))
            : prev.items,
        lights:
          kind === 'light'
            ? prev.lights.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l))
            : prev.lights,
        cameras:
          kind === 'camera'
            ? prev.cameras.map((c) => (c.id === id ? { ...c, locked: !c.locked } : c))
            : prev.cameras,
      }));
    },
    [updateStoryScene]
  );

  const handleDeleteSceneEntity = useCallback(
    (id: string, kind: 'sceneItem' | 'light' | 'camera') => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          activeCameraId:
            kind === 'camera' && prev.activeCameraId === id ? 'studio' : prev.activeCameraId,
          cameras: kind === 'camera' ? prev.cameras.filter((c) => c.id !== id) : prev.cameras,
          lights: kind === 'light' ? prev.lights.filter((l) => l.id !== id) : prev.lights,
          items:
            kind === 'sceneItem'
              ? prev.items
                  .filter((i) => i.id !== id)
                  .map((i) =>
                    i.parentItemId === id
                      ? { ...i, parentItemId: null, attachJoint: undefined }
                      : i
                  )
              : prev.items,
        }),
        true
      );
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setModifyContext((prev) => {
        if (!prev) return null;
        if (prev.kind === 'sceneItem' && prev.itemId === id) return null;
        if (prev.kind === 'light' && prev.lightId === id) return null;
        if (prev.kind === 'camera' && prev.cameraId === id) return null;
        return prev;
      });
    },
    [updateStoryScene]
  );

  const handleAttachPropToParent = useCallback(
    (propId: string, parentItemId: string | null, attachJoint?: StoryAttachJoint) => {
      handleUpdateSceneItem(propId, {
        parentItemId,
        attachJoint: parentItemId ? attachJoint ?? 'rightHand' : undefined,
        position: parentItemId ? [0, 0, 0] : [0.8, 0, 0],
      });
    },
    [handleUpdateSceneItem]
  );

  const handleAddLight = useCallback(() => {
    const newId = `light_${uid()}`;
    const idx = sceneState.lights.length + 1;
    const newLight: StoryLightItem = {
      id: newId,
      name: `Studio Light ${idx}`,
      kind: 'point',
      color: '#FFF2C8',
      intensity: 1.4,
      softness: 0.55,
      castShadow: false,
      position: [2.2, 2.8, 2.4],
      target: [0, 0.85, 0],
      visible: true,
      locked: false,
    };
    updateStoryScene(
      (prev) => ({
        ...prev,
        lights: [...prev.lights, newLight],
      }),
      true
    );
    setSelectedIds([newId]);
    setModifyContext({ kind: 'light', lightId: newId });
    setLeftTab('scene');
  }, [sceneState.lights.length, updateStoryScene]);

  const handleAddCamera = useCallback(() => {
    const pose = viewportActionsRef.current?.getCameraPose();
    const newId = `cam_${uid()}`;
    const idx = sceneState.cameras.length + 1;
    const newCam: StoryCameraItem = {
      id: newId,
      name: `Camera ${idx}`,
      position: pose?.position ?? [3.2, 2.2, 5.2],
      target: pose?.target ?? [0, 0.85, 0],
      fov: pose?.fov ?? 45,
      locked: false,
      dofEnabled: false,
      lookAtItemId: null,
    };
    updateStoryScene(
      (prev) => ({
        ...prev,
        cameras: [...prev.cameras, newCam],
      }),
      true
    );
    setSelectedIds([newId]);
    setModifyContext({ kind: 'camera', cameraId: newId });
    setLeftTab('scene');
  }, [sceneState.cameras.length, updateStoryScene]);

  const handleMatchCameraToCurrentView = useCallback(
    (camId: string) => {
      const pose = viewportActionsRef.current?.getCameraPose();
      if (!pose) return;
      handleUpdateCamera(camId, {
        position: pose.position,
        target: pose.target,
        fov: pose.fov,
      });
    },
    [handleUpdateCamera]
  );

  const handleApplyBackdrop = useCallback(
    (backdropId: string) => {
      const bd = STORY_BACKDROPS.find((b) => b.id === backdropId);
      if (!bd) return;
      updateStoryScene(
        (prev) => ({
          ...prev,
          worldImported: Boolean(bd.worldImported),
          look: {
            ...prev.look,
            backdropId: bd.id,
            skyColor: bd.skyColor,
            fogColor: bd.skyColor,
          },
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleAddAssetToScene = useCallback(
    (asset: StoryAssetPreviewTarget, dropPosition?: [number, number, number]) => {
      if (asset.kind === 'backdrop') {
        handleApplyBackdrop(asset.backdropId);
        return;
      }
      const newId = `story_${uid()}`;
      const existingCount = sceneState.items.filter((i) => i.kind !== 'audio').length;
      const defaultX = ((existingCount % 5) - 2) * 1.25;
      const spawnPos: [number, number, number] = dropPosition
        ? [dropPosition[0], 0, dropPosition[2]]
        : [defaultX, 0, 0];

      let newItem: StorySceneItem;
      if (asset.kind === 'character') {
        newItem = {
          id: newId,
          kind: 'character',
          name: asset.name,
          subtitle: asset.subtitle,
          actorTarget: asset.actorTarget,
          position: spawnPos,
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
          locked: false,
          animSlot: 'idle',
          animSpeed: 1,
          animMirror: false,
          expressionId: 'neutral',
          visemeId: 'rest',
          dialogueText: '',
          puppetMode: 'FK',
          puppetSymmetry: false,
          puppetClamp: true,
          keepFeetPlanted: true,
          autoBalance: true,
          secondaryMotion: {
            enabled: false,
            bounciness: 0.45,
            damping: 0.55,
            drag: 0.35,
          },
          clipStart: 0,
          clipDuration: 1,
          loop: true,
          volume: 1,
          keyframes: [
            {
              id: `kf_${uid()}`,
              time: 0,
              kind: 'transform',
              position: spawnPos,
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
            },
          ],
        };
      } else if (asset.kind === 'audio') {
        newItem = {
          id: newId,
          kind: 'audio',
          name: asset.name,
          subtitle: asset.subtitle,
          audioClipId: asset.audioClip.id,
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
          locked: false,
          animSlot: 'idle',
          animSpeed: 1,
          clipStart: clampNum(playhead, 0, 0.85),
          clipDuration: clampNum(
            asset.audioClip.durationSec / Math.max(1, sceneState.duration),
            0.08,
            1
          ),
          clipTrimStart: 0,
          loop: false,
          volume: 0.85,
          keyframes: [],
        };
      } else {
        newItem = {
          id: newId,
          kind: 'object',
          name: asset.name,
          subtitle: asset.subtitle,
          customAssetId: asset.customAssetId,
          entityKind: asset.entityKind,
          styleTint: asset.styleTint,
          roughness: 0.65,
          textureStyle: 'default',
          propPhysics: {
            mode: 'static',
            gravityScale: 1.0,
            bounciness: 0.42,
            friction: 0.55,
          },
          position: spawnPos,
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
          locked: false,
          animSlot: 'idle',
          animSpeed: 1,
          clipStart: 0,
          clipDuration: 1,
          loop: true,
          volume: 1,
          keyframes: [
            {
              id: `kf_${uid()}`,
              time: 0,
              kind: 'transform',
              position: spawnPos,
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
            },
          ],
        };
      }

      updateStoryScene(
        (prev) => ({
          ...prev,
          items: [...prev.items, newItem],
        }),
        true
      );
      setSelectedIds([newId]);
      setModifyContext({ kind: 'sceneItem', itemId: newId });
    },
    [handleApplyBackdrop, playhead, sceneState.duration, sceneState.items, updateStoryScene]
  );

  // Keyframe CRUD
  const handleAddKeyframeForSelected = useCallback(() => {
    const targetIds = selectedIds.filter((id) =>
      sceneState.items.some((i) => i.id === id && i.kind !== 'audio')
    );
    if (targetIds.length === 0) return;
    const t = clampNum(Math.round(playhead * 1000) / 1000, 0, 1);
    updateStoryScene(
      (prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (!targetIds.includes(item.id) || item.kind === 'audio') return item;
          return {
            ...item,
            keyframes: upsertKeyframeAtCurrentTime(
              item,
              item.puppetPose ? 'pose' : 'transform',
              t,
              0.02
            ),
          };
        }),
      }),
      true
    );
  }, [playhead, sceneState.items, selectedIds, updateStoryScene, upsertKeyframeAtCurrentTime]);

  const handleMoveKeyframe = useCallback(
    (itemId: string, kfId: string, nextTime: number) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== itemId) return item;
          return {
            ...item,
            keyframes: item.keyframes
              .map((kf) =>
                kf.id === kfId ? { ...kf, time: clampNum(nextTime, 0, 1) } : kf
              )
              .sort((a, b) => a.time - b.time),
          };
        }),
      }));
    },
    [updateStoryScene]
  );

  const handleUpdateKeyframe = useCallback(
    (itemId: string, kfId: string, patch: Partial<StorySceneKeyframe>) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                keyframes: item.keyframes
                  .map((kf) => (kf.id === kfId ? { ...kf, ...patch } : kf))
                  .sort((a, b) => a.time - b.time),
              }
            : item
        ),
      }));
    },
    [updateStoryScene]
  );

  const handleToggleHoldKeyframe = useCallback(
    (itemId: string, kfId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  keyframes: item.keyframes.map((kf) =>
                    kf.id === kfId ? { ...kf, holdPose: !kf.holdPose } : kf
                  ),
                }
              : item
          ),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleDuplicateKeyframe = useCallback(
    (itemId: string, kfId: string) => {
      const newKfId = `kf_${uid()}`;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const orig = item.keyframes.find((k) => k.id === kfId);
            if (!orig) return item;
            const copy: StorySceneKeyframe = {
              ...orig,
              id: newKfId,
              time: clampNum(orig.time + 0.06, 0, 1),
            };
            return {
              ...item,
              keyframes: [...item.keyframes, copy].sort((a, b) => a.time - b.time),
            };
          }),
        }),
        true
      );
      setModifyContext({ kind: 'keyframe', itemId, keyframeId: newKfId });
    },
    [updateStoryScene]
  );

  const handleDeleteKeyframe = useCallback(
    (itemId: string, kfId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? { ...item, keyframes: item.keyframes.filter((kf) => kf.id !== kfId) }
              : item
          ),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'keyframe' && prev.keyframeId === kfId
          ? { kind: 'sceneItem', itemId }
          : prev
      );
    },
    [updateStoryScene]
  );

  // Motion Preset & Chain Timeline Clips
  const handleApplyMotionToCharacter = useCallback(
    (preset: StoryMotionPresetDef, speed: number, mirror: boolean) => {
      if (!activeCharacter) return;
      handleUpdateSceneItem(activeCharacter.id, {
        animSlot: preset.slot,
        animSpeed: speed,
        animMirror: mirror,
        puppetPose: undefined,
      });
    },
    [activeCharacter, handleUpdateSceneItem]
  );

  const handleAddMotionToChain = useCallback(
    (step: StoryMotionChainStep) => {
      if (!activeCharacter) return;
      const existing = activeCharacter.motionChain ?? [];
      const spans = resolveMotionChainSpans(existing);
      const lastEnd =
        spans.length > 0
          ? spans[spans.length - 1].startTime + spans[spans.length - 1].durationNorm
          : 0;
      const startTime = clampNum(lastEnd, 0, 0.92);
      const durationNorm = clampNum(step.durationNorm ?? 0.25, 0.05, 1 - startTime);
      const withSpan: StoryMotionChainStep = { ...step, startTime, durationNorm };
      handleUpdateSceneItem(activeCharacter.id, {
        motionChain: [...existing, withSpan],
        animSlot: existing.length === 0 ? step.slot : activeCharacter.animSlot,
        animSpeed: existing.length === 0 ? step.speed : activeCharacter.animSpeed,
        puppetPose: undefined,
      });
    },
    [activeCharacter, handleUpdateSceneItem]
  );

  const handleReorderMotionChain = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (!activeCharacter) return;
      const list = [...(activeCharacter.motionChain ?? [])];
      if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) {
        return;
      }
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      handleUpdateSceneItem(activeCharacter.id, { motionChain: list });
    },
    [activeCharacter, handleUpdateSceneItem]
  );

  const handleRemoveMotionChainStep = useCallback(
    (stepId: string) => {
      if (!activeCharacter) return;
      const next = (activeCharacter.motionChain ?? []).filter((s) => s.id !== stepId);
      handleUpdateSceneItem(activeCharacter.id, { motionChain: next });
      if (next.length === 0) setIsPlayingChain(false);
    },
    [activeCharacter, handleUpdateSceneItem]
  );

  const handleUpdateMotionStep = useCallback(
    (itemId: string, stepId: string, patch: Partial<StoryMotionChainStep>) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== itemId) return item;
          return {
            ...item,
            motionChain: (item.motionChain ?? []).map((st) =>
              st.id === stepId ? { ...st, ...patch } : st
            ),
          };
        }),
      }));
    },
    [updateStoryScene]
  );

  const handleSplitMotionStep = useCallback(
    (itemId: string, stepId: string, splitTimeNorm: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const spans = resolveMotionChainSpans(item.motionChain ?? []);
            const nextChain: StoryMotionChainStep[] = [];
            for (const sp of spans) {
              if (sp.step.id !== stepId) {
                nextChain.push({
                  ...sp.step,
                  startTime: sp.startTime,
                  durationNorm: sp.durationNorm,
                });
                continue;
              }
              const s = sp.startTime;
              const d = sp.durationNorm;
              const cut =
                splitTimeNorm > s + 0.03 && splitTimeNorm < s + d - 0.03
                  ? splitTimeNorm
                  : s + d * 0.5;
              const d1 = Math.max(0.03, cut - s);
              const d2 = Math.max(0.03, s + d - cut);
              nextChain.push({
                ...sp.step,
                startTime: s,
                durationNorm: d1,
              });
              nextChain.push({
                ...sp.step,
                id: `chain_${uid()}`,
                label: `${sp.step.label} (2)`,
                startTime: cut,
                durationNorm: d2,
              });
            }
            return { ...item, motionChain: nextChain };
          }),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleDuplicateMotionStep = useCallback(
    (itemId: string, stepId: string) => {
      const newStepId = `chain_${uid()}`;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const spans = resolveMotionChainSpans(item.motionChain ?? []);
            const target = spans.find((sp) => sp.step.id === stepId);
            if (!target) return item;
            const startTime = clampNum(target.startTime + target.durationNorm, 0, 0.94);
            const copy: StoryMotionChainStep = {
              ...target.step,
              id: newStepId,
              startTime,
              durationNorm: clampNum(target.durationNorm, 0.04, 1 - startTime),
            };
            return {
              ...item,
              motionChain: [...(item.motionChain ?? []), copy],
            };
          }),
        }),
        true
      );
      setModifyContext({ kind: 'motionClip', itemId, stepId: newStepId });
    },
    [updateStoryScene]
  );

  const handleDeleteMotionStep = useCallback(
    (itemId: string, stepId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  motionChain: (item.motionChain ?? []).filter((st) => st.id !== stepId),
                }
              : item
          ),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'motionClip' && prev.stepId === stepId
          ? { kind: 'sceneItem', itemId }
          : prev
      );
    },
    [updateStoryScene]
  );

  const handleDuplicateAudioClip = useCallback(
    (itemId: string) => {
      const copyId = `story_${uid()}`;
      updateStoryScene(
        (prev) => {
          const orig = prev.items.find((i) => i.id === itemId);
          if (!orig) return prev;
          const nextStart = clampNum(orig.clipStart + orig.clipDuration, 0, 0.94);
          const copy: StorySceneItem = {
            ...orig,
            id: copyId,
            name: `${orig.name} Copy`,
            clipStart: nextStart,
            clipDuration: clampNum(orig.clipDuration, 0.04, 1 - nextStart),
          };
          return { ...prev, items: [...prev.items, copy] };
        },
        true
      );
      setSelectedIds([copyId]);
      setModifyContext({ kind: 'sceneItem', itemId: copyId });
    },
    [updateStoryScene]
  );

  // Camera & Look Cues + Story Beats
  const handleAddCameraLookCue = useCallback(
    (kind: 'camera' | 'look') => {
      const cueId = `cue_${uid()}`;
      const cam =
        sceneState.activeCameraId === 'studio'
          ? sceneState.cameras[0]
          : sceneState.cameras.find((c) => c.id === sceneState.activeCameraId);
      const lp =
        STORY_LOOK_PRESETS.find((p) => p.id === sceneState.look.presetId) ??
        STORY_LOOK_PRESETS[0];
      const cue: StoryCameraLookCue = {
        id: cueId,
        time: clampNum(playhead, 0, 1),
        kind,
        label: kind === 'camera' ? cam?.name ?? 'Studio Orbit' : lp.label,
        cameraId: kind === 'camera' ? cam?.id ?? 'studio' : undefined,
        lookPresetId: kind === 'look' ? lp.id : undefined,
      };
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameraLookCues: [...(prev.cameraLookCues ?? []), cue].sort(
            (a, b) => a.time - b.time
          ),
        }),
        true
      );
      setModifyContext({ kind: 'cameraLookCue', cueId });
    },
    [playhead, sceneState.activeCameraId, sceneState.cameras, sceneState.look.presetId, updateStoryScene]
  );

  const handleMoveCameraLookCue = useCallback(
    (cueId: string, nextTime: number) => {
      updateStoryScene((prev) => ({
        ...prev,
        cameraLookCues: (prev.cameraLookCues ?? [])
          .map((c) => (c.id === cueId ? { ...c, time: clampNum(nextTime, 0, 1) } : c))
          .sort((a, b) => a.time - b.time),
      }));
    },
    [updateStoryScene]
  );

  const handleUpdateCameraLookCue = useCallback(
    (cueId: string, patch: Partial<StoryCameraLookCue>) => {
      updateStoryScene((prev) => ({
        ...prev,
        cameraLookCues: (prev.cameraLookCues ?? [])
          .map((c) => (c.id === cueId ? { ...c, ...patch } : c))
          .sort((a, b) => a.time - b.time),
      }));
    },
    [updateStoryScene]
  );

  const handleDeleteCameraLookCue = useCallback(
    (cueId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameraLookCues: (prev.cameraLookCues ?? []).filter((c) => c.id !== cueId),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'cameraLookCue' && prev.cueId === cueId ? null : prev
      );
    },
    [updateStoryScene]
  );

  const handleAddBeatAtPlayhead = useCallback(() => {
    const beatId = `beat_${uid()}`;
    const idx = (sceneState.beats ?? []).length + 1;
    const beat: StoryBeatMarker = {
      id: beatId,
      time: clampNum(playhead, 0, 1),
      name: `Beat ${idx}`,
      cameraId: sceneState.activeCameraId,
      color: '#2BB673',
    };
    updateStoryScene(
      (prev) => ({
        ...prev,
        beats: [...(prev.beats ?? []), beat].sort((a, b) => a.time - b.time),
      }),
      true
    );
    setModifyContext({ kind: 'beat', beatId });
  }, [playhead, sceneState.activeCameraId, sceneState.beats, updateStoryScene]);

  const handleJumpToBeat = useCallback(
    (beat: StoryBeatMarker) => {
      setIsPlaying(false);
      setPlayhead(clampNum(beat.time, 0, 1));
      if (beat.cameraId) {
        updateStoryScene((prev) => ({ ...prev, activeCameraId: beat.cameraId! }));
      }
    },
    [updateStoryScene]
  );

  const handleMoveBeat = useCallback(
    (beatId: string, nextTime: number) => {
      updateStoryScene((prev) => ({
        ...prev,
        beats: (prev.beats ?? [])
          .map((b) => (b.id === beatId ? { ...b, time: clampNum(nextTime, 0, 1) } : b))
          .sort((a, b) => a.time - b.time),
      }));
    },
    [updateStoryScene]
  );

  const handleUpdateBeat = useCallback(
    (beatId: string, patch: Partial<StoryBeatMarker>) => {
      updateStoryScene((prev) => ({
        ...prev,
        beats: (prev.beats ?? [])
          .map((b) => (b.id === beatId ? { ...b, ...patch } : b))
          .sort((a, b) => a.time - b.time),
      }));
    },
    [updateStoryScene]
  );

  const handleDeleteBeat = useCallback(
    (beatId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          beats: (prev.beats ?? []).filter((b) => b.id !== beatId),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'beat' && prev.beatId === beatId ? null : prev
      );
    },
    [updateStoryScene]
  );

  // Live Puppet Record Mode + Path Smoothing + Physics Bake + Collision Triggers
  const handleToggleRecord = useCallback(() => {
    if (recordCountdown !== null) {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setRecordCountdown(null);
      return;
    }
    if (isRecording) {
      setIsRecording(false);
      setIsPlaying(false);
      return;
    }

    if (!useCountdown) {
      if (playheadRef.current >= 0.98) setPlayhead(0);
      setIsRecording(true);
      setIsPlaying(true);
      return;
    }

    let count = 3;
    setRecordCountdown(count);
    countdownTimerRef.current = window.setInterval(() => {
      count -= 1;
      if (count <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setRecordCountdown(null);
        if (playheadRef.current >= 0.98) setPlayhead(0);
        setIsRecording(true);
        setIsPlaying(true);
      } else {
        setRecordCountdown(count);
      }
    }, 650);
  }, [isRecording, recordCountdown, useCountdown]);

  const handleSmoothItemPath = useCallback(
    (itemId: string, strength: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          smoothPathStrength: strength,
          items: prev.items.map((item) =>
            item.id === itemId
              ? { ...item, keyframes: smoothKeyframesPath(item.keyframes, strength) }
              : item
          ),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleBakePropPhysics = useCallback(
    (itemId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const phys = item.propPhysics ?? {
              mode: 'dynamic',
              gravityScale: 1.0,
              bounciness: 0.42,
              friction: 0.55,
            };
            const baked = bakePropPhysicsKeyframes(
              item,
              phys,
              playheadRef.current,
              prev.duration,
              () => `kf_${uid()}`
            );
            const preservedBefore = item.keyframes.filter(
              (k) => k.time < playheadRef.current - 0.01
            );
            return {
              ...item,
              keyframes: [...preservedBefore, ...baked].sort((a, b) => a.time - b.time),
            };
          }),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleCollisionTriggered = useCallback(
    (sourceItemId: string, ruleId: string) => {
      const srcItem = sceneState.items.find((i) => i.id === sourceItemId);
      const rule = srcItem?.collisionRules?.find((r) => r.id === ruleId);
      if (!rule) return;

      if (rule.actionKind === 'motion' && rule.motionSlot) {
        const targetChar =
          srcItem?.kind === 'character'
            ? srcItem
            : sceneState.items.find((i) => i.id === rule.targetItemId && i.kind === 'character') ??
              activeCharacter;
        if (targetChar) {
          handleUpdateSceneItem(targetChar.id, { animSlot: rule.motionSlot });
        }
      } else if (rule.actionKind === 'expression' && rule.expressionId) {
        const targetChar =
          srcItem?.kind === 'character'
            ? srcItem
            : sceneState.items.find((i) => i.id === rule.targetItemId && i.kind === 'character') ??
              activeCharacter;
        if (targetChar) {
          handleUpdateSceneItem(targetChar.id, { expressionId: rule.expressionId });
        }
      } else if (rule.actionKind === 'sound' && rule.audioClipId) {
        void (async () => {
          const res = await AudioEngine.getClipBuffer(rule.audioClipId!);
          if (!res.buffer) return;
          const ctx = AudioEngine.getContext();
          if (!ctx) return;
          if (ctx.state === 'suspended') await ctx.resume();
          const src = ctx.createBufferSource();
          src.buffer = res.buffer;
          src.connect(ctx.destination);
          src.start(0);
        })();
      }
    },
    [activeCharacter, handleUpdateSceneItem, sceneState.items]
  );

  const handleSelectTimelineTarget = useCallback(
    (target: TimelineSelectionTarget) => {
      if (!target) return;
      if (target.kind === 'motionClip') {
        setSelectedIds([target.itemId]);
        setModifyContext({
          kind: 'motionClip',
          itemId: target.itemId,
          stepId: target.stepId,
        });
      } else if (target.kind === 'keyframe') {
        setSelectedIds([target.itemId]);
        setModifyContext({
          kind: 'keyframe',
          itemId: target.itemId,
          keyframeId: target.keyframeId,
        });
      } else if (target.kind === 'audioClip') {
        setSelectedIds([target.itemId]);
        setModifyContext({ kind: 'sceneItem', itemId: target.itemId });
      } else if (target.kind === 'cameraLookCue') {
        setModifyContext({ kind: 'cameraLookCue', cueId: target.cueId });
      } else if (target.kind === 'beat') {
        setModifyContext({ kind: 'beat', beatId: target.beatId });
      }
    },
    []
  );

  // Active Motion Chain sequenced playback loop (from ANIMATE panel quick preview)
  useEffect(() => {
    if (!isPlayingChain || !activeCharacter) return;
    const chain = activeCharacter.motionChain ?? [];
    if (chain.length === 0) {
      setIsPlayingChain(false);
      return;
    }

    let stepIdx = 0;
    const charId = activeCharacter.id;
    const applyStep = (idx: number) => {
      const s = chain[idx];
      if (!s) return;
      handleUpdateSceneItem(charId, {
        animSlot: s.slot,
        animSpeed: s.speed,
        animMirror: s.mirror,
        puppetPose: undefined,
      });
    };

    applyStep(0);
    const intervalId = window.setInterval(() => {
      stepIdx += 1;
      if (stepIdx >= chain.length) {
        if (activeCharacter.motionChainLoop) {
          stepIdx = 0;
        } else {
          setIsPlayingChain(false);
          return;
        }
      }
      applyStep(stepIdx);
    }, 2200);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [
    isPlayingChain,
    activeCharacter?.id,
    activeCharacter?.motionChain,
    activeCharacter?.motionChainLoop,
    handleUpdateSceneItem,
  ]);

  // Speech / Audio Preview driver
  const handlePreviewSpeech = useCallback(async () => {
    if (isSpeakingPreview) {
      stopSpeechPreview();
      return;
    }
    if (!activeCharacter) return;
    const targetId = activeCharacter.id;
    const text = activeCharacter.dialogueText?.trim() ?? '';
    const clipId = activeCharacter.speechAudioClipId;
    if (!text && !clipId) return;

    setIsSpeakingPreview(true);
    setSpeakingTargetId(targetId);

    const startLipCycle = (durationMs: number) => {
      let idx = 0;
      const startedAt = performance.now();
      const applyFrame = () => {
        const vid = SPEECH_VISEME_CYCLE[idx % SPEECH_VISEME_CYCLE.length];
        idx += 1;
        const vDef = STORY_VISEME_CHART.find((v) => v.id === vid);
        const base = vDef ? getPhoneme(vDef.phonemeId).shape : {};
        const customOverride = sceneState.customVisemeOverrides?.[vid] ?? {};
        setSpeakingMouth({ ...base, ...customOverride });
        if (performance.now() - startedAt >= durationMs) {
          stopSpeechPreview();
        }
      };
      applyFrame();
      speechTimerRef.current = window.setInterval(applyFrame, 130);
    };

    if (clipId) {
      const res = await AudioEngine.getClipBuffer(clipId);
      if (res.buffer) {
        const ctx = AudioEngine.getContext();
        if (ctx) {
          if (ctx.state === 'suspended') await ctx.resume();
          const src = ctx.createBufferSource();
          src.buffer = res.buffer;
          src.connect(ctx.destination);
          src.onended = () => stopSpeechPreview();
          src.start(0);
          speechAudioRef.current = src;
          startLipCycle(Math.max(400, res.buffer.duration * 1000));
          return;
        }
      }
    }

    if (text && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.onend = () => stopSpeechPreview();
        utter.onerror = () => stopSpeechPreview();
        window.speechSynthesis.speak(utter);
        startLipCycle(Math.max(1200, text.split(/\s+/).length * 380));
        return;
      } catch {
        // fallback timer below
      }
    }

    startLipCycle(Math.max(1200, text.length * 65));
  }, [activeCharacter, isSpeakingPreview, sceneState.customVisemeOverrides, stopSpeechPreview]);

  // Puppet Joint Edits (respects Auto-Key & Live Record!)
  const handleUpdatePuppetJoint = useCallback(
    (
      itemId: string,
      part: StoryPuppetPartId,
      patch: Partial<StoryPuppetJointPose>,
      mirrorToOpposite = false
    ) => {
      const tNow = playheadRef.current;
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== itemId) return item;
          const prevPose = item.puppetPose ?? {};
          const curJoint = prevPose[part] ?? { ...EMPTY_PUPPET_JOINT_POSE };
          const nextJoint = { ...curJoint, ...patch };
          const nextPose = { ...prevPose, [part]: nextJoint };

          const partDef = STORY_PUPPET_PARTS.find((p) => p.id === part);
          if ((mirrorToOpposite || item.puppetSymmetry) && partDef?.oppositeId) {
            nextPose[partDef.oppositeId] = {
              rxDeg: nextJoint.rxDeg,
              ryDeg: -nextJoint.ryDeg,
              rzDeg: -nextJoint.rzDeg,
              offsetX: -nextJoint.offsetX,
              offsetY: nextJoint.offsetY,
              offsetZ: nextJoint.offsetZ,
            };
          }
          const updated: StorySceneItem = { ...item, puppetPose: nextPose };
          if (prev.autoKey || isRecording) {
            updated.keyframes = upsertKeyframeAtCurrentTime(
              updated,
              'pose',
              tNow,
              isRecording ? 0.018 : 0.025
            );
          }
          return updated;
        }),
      }));
    },
    [isRecording, updateStoryScene, upsertKeyframeAtCurrentTime]
  );

  const handleResetPuppetJoint = useCallback(
    (itemId: string, part: StoryPuppetPartId) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== itemId) return item;
          const nextPose = { ...(item.puppetPose ?? {}) };
          delete nextPose[part];
          return { ...item, puppetPose: nextPose };
        }),
      }));
    },
    [updateStoryScene]
  );

  const handleUpdateLook = useCallback(
    (patch: Partial<StoryLookSettings>) => {
      updateStoryScene((prev) => {
        const nextLook = { ...prev.look, ...patch };
        let nextLights = prev.lights;
        if (typeof patch.sunAngleDeg === 'number') {
          const rad = (patch.sunAngleDeg * Math.PI) / 180;
          const keyPos: [number, number, number] = [
            Number((Math.cos(rad) * 8).toFixed(2)),
            8.5,
            Number((Math.sin(rad) * 8).toFixed(2)),
          ];
          nextLights = prev.lights.map((l) =>
            l.id === 'light_key_sun' ? { ...l, position: keyPos } : l
          );
        }
        return { ...prev, look: nextLook, lights: nextLights };
      });
    },
    [updateStoryScene]
  );

  const handleApplyCameraFraming = useCallback(
    (preset: StoryCameraFramingPreset) => {
      const targetFov = preset === 'closeup' ? 32 : preset === 'wide' ? 52 : 42;
      setActiveViewportFov(targetFov);
      viewportActionsRef.current?.frameCameraPreset(preset, targetFov);
      if (sceneState.activeCameraId !== 'studio') {
        handleUpdateCamera(sceneState.activeCameraId, { fov: targetFov });
      }
    },
    [handleUpdateCamera, sceneState.activeCameraId]
  );

  const handleChangeActiveFov = useCallback(
    (fov: number) => {
      setActiveViewportFov(fov);
      viewportActionsRef.current?.setActiveFov(fov);
      if (sceneState.activeCameraId !== 'studio') {
        handleUpdateCamera(sceneState.activeCameraId, { fov });
      }
    },
    [handleUpdateCamera, sceneState.activeCameraId]
  );

  const handleTogglePreviewMode = useCallback(() => {
    setIsPreviewMode((prev) => {
      const next = !prev;
      if (next) {
        setIsRecording(false);
        setPlayhead(0);
        setIsPlaying(true);
      } else {
        setIsPlaying(false);
      }
      return next;
    });
  }, []);

  return (
    <div
      className={
        isPreviewMode
          ? 'fixed inset-0 z-50 flex flex-col bg-[#0A160E] overflow-hidden'
          : 'h-full min-h-0 flex flex-col bg-[#B7D0B2] dark:bg-[#0A160E] overflow-hidden'
      }
    >
      {/* Top Symbol Tool Strip + Play Show Button */}
      {!isPreviewMode && (
        <StoryToolbar
          transformTool={transformTool}
          onSelectTransformTool={setTransformTool}
          onSnapViewAngle={(angle) => viewportActionsRef.current?.snapViewAngle(angle)}
          onFocusSelected={() => viewportActionsRef.current?.focusSelected()}
          hasSelection={selectedIds.length > 0}
          onAddCamera={handleAddCamera}
          cameras={sceneState.cameras}
          activeCameraId={sceneState.activeCameraId}
          onSelectCamera={(camId) =>
            updateStoryScene((prev) => ({ ...prev, activeCameraId: camId }))
          }
          worldImported={sceneState.worldImported}
          onToggleWorldImport={() =>
            updateStoryScene(
              (prev) => ({ ...prev, worldImported: !prev.worldImported }),
              true
            )
          }
          showGrid={sceneState.showGrid}
          onToggleGrid={() =>
            updateStoryScene((prev) => ({ ...prev, showGrid: !prev.showGrid }))
          }
          panMode={panMode}
          onTogglePanMode={() => setPanMode((p) => !p)}
          onZoomIn={() => viewportActionsRef.current?.zoomBy(0.8)}
          onZoomOut={() => viewportActionsRef.current?.zoomBy(1.25)}
          isPreviewMode={isPreviewMode}
          onTogglePreviewMode={handleTogglePreviewMode}
        />
      )}

      {/* Core Left Dock · Center 3D Viewport · Right MODIFY Dock + Bottom Timeline */}
      <div
        className={
          isPreviewMode
            ? 'flex-1 min-h-0 flex flex-col relative overflow-hidden'
            : 'flex-1 min-h-0 p-2 sm:p-2.5 flex flex-col gap-2 overflow-hidden'
        }
      >
        <div
          className={
            isPreviewMode
              ? 'flex-1 min-h-0 flex overflow-hidden'
              : 'flex-1 min-h-0 flex flex-col lg:flex-row gap-2 sm:gap-2.5 overflow-hidden'
          }
        >
          {!isPreviewMode && (
            <StoryLeftPanel
              store={store}
              activeTab={leftTab}
              onChangeTab={setLeftTab}
              sceneState={sceneState}
              selectedIds={selectedIds}
              modifyContext={modifyContext}
              activeCharacter={activeCharacter}
              transformTool={transformTool}
              onSelectTransformTool={setTransformTool}
              onSelectAndFocus={handleSelectAndFocus}
              onToggleVisibility={handleToggleVisibility}
              onToggleLock={handleToggleLock}
              onDeleteSceneEntity={handleDeleteSceneEntity}
              onAttachPropToParent={handleAttachPropToParent}
              onAddLight={handleAddLight}
              onAddCamera={handleAddCamera}
              onSwitchToCamera={(camId) =>
                updateStoryScene((prev) => ({ ...prev, activeCameraId: camId }))
              }
              onSelectAsset={(asset) => setModifyContext({ kind: 'asset', asset })}
              onAddAssetToScene={(asset, pos) => handleAddAssetToScene(asset, pos)}
              onStartDragAsset={(asset) => {
                draggingAssetRef.current = asset;
              }}
              onSelectMotionPreset={(preset) =>
                setModifyContext({ kind: 'motionPreset', preset })
              }
              onReorderMotionChain={handleReorderMotionChain}
              onRemoveMotionChainStep={handleRemoveMotionChainStep}
              onToggleMotionChainLoop={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  motionChainLoop: !activeCharacter.motionChainLoop,
                });
              }}
              isPlayingChain={isPlayingChain}
              onTogglePlayMotionChain={() => setIsPlayingChain((p) => !p)}
              onSelectExpression={(expressionId) => {
                if (activeCharacter) {
                  updateStoryScene((prev) => ({
                    ...prev,
                    items: prev.items.map((it) => {
                      if (it.id !== activeCharacter.id) return it;
                      const next = { ...it, expressionId };
                      if (prev.autoKey || isRecording) {
                        next.keyframes = upsertKeyframeAtCurrentTime(
                          next,
                          'face',
                          playheadRef.current,
                          0.02
                        );
                      }
                      return next;
                    }),
                  }));
                }
                if (modifyContext?.kind === 'viseme') {
                  setModifyContext({ ...modifyContext, expressionId });
                } else if (activeCharacter) {
                  setSelectedIds([activeCharacter.id]);
                  setModifyContext({ kind: 'sceneItem', itemId: activeCharacter.id });
                }
              }}
              onSelectViseme={(visemeId) => {
                if (activeCharacter) {
                  updateStoryScene((prev) => ({
                    ...prev,
                    items: prev.items.map((it) => {
                      if (it.id !== activeCharacter.id) return it;
                      const next = { ...it, visemeId };
                      if (prev.autoKey || isRecording) {
                        next.keyframes = upsertKeyframeAtCurrentTime(
                          next,
                          'face',
                          playheadRef.current,
                          0.02
                        );
                      }
                      return next;
                    }),
                  }));
                }
                setModifyContext({
                  kind: 'viseme',
                  visemeId,
                  expressionId: activeCharacter?.expressionId,
                });
              }}
              onChangeDialogueText={(dialogueText) => {
                if (activeCharacter) {
                  handleUpdateSceneItem(activeCharacter.id, { dialogueText });
                }
              }}
              onChangeSpeechAudioClip={(speechAudioClipId) => {
                if (activeCharacter) {
                  handleUpdateSceneItem(activeCharacter.id, {
                    speechAudioClipId: speechAudioClipId || undefined,
                  });
                }
              }}
              onPreviewSpeech={() => {
                void handlePreviewSpeech();
              }}
              isSpeakingPreview={isSpeakingPreview}
              onSelectPuppetPart={(part) => {
                const targetId = activeCharacter?.id ?? selectedIds[0];
                if (!targetId || !part) return;
                setSelectedIds([targetId]);
                setModifyContext({ kind: 'puppetPart', itemId: targetId, part });
              }}
              onTogglePuppetMode={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  puppetMode: activeCharacter.puppetMode === 'IK' ? 'FK' : 'IK',
                });
              }}
              onTogglePuppetSymmetry={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  puppetSymmetry: !activeCharacter.puppetSymmetry,
                });
              }}
              onToggleKeepFeetPlanted={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  keepFeetPlanted: !(activeCharacter.keepFeetPlanted ?? true),
                });
              }}
              onToggleAutoBalance={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  autoBalance: !(activeCharacter.autoBalance ?? true),
                });
              }}
              onResetPuppetPose={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, { puppetPose: undefined });
              }}
              onApplyLookPreset={handleApplyLookPreset}
              onUpdateLook={handleUpdateLook}
              onApplyCameraFraming={handleApplyCameraFraming}
              onChangeActiveFov={handleChangeActiveFov}
              activeViewportFov={activeViewportFov}
              onAddBeatAtPlayhead={handleAddBeatAtPlayhead}
              onJumpToBeat={handleJumpToBeat}
              onSelectBeat={(beatId) => setModifyContext({ kind: 'beat', beatId })}
            />
          )}

          <StoryViewport3D
            project={currentProject}
            currentLevel={currentLevel}
            customAssets={customAssets}
            sceneState={sceneState}
            selectedIds={selectedIds}
            transformTool={transformTool}
            panMode={panMode}
            isPlaying={isPlaying || isPlayingChain}
            isPreviewMode={isPreviewMode}
            playhead={playhead}
            speakingTargetId={speakingTargetId}
            speakingMouth={speakingMouth}
            draggingAssetRef={draggingAssetRef}
            viewportActionsRef={viewportActionsRef}
            onSelectIds={handleViewportSelectIds}
            onUpdateSceneItem={handleUpdateSceneItem}
            onUpdateLight={handleUpdateLight}
            onUpdateCamera={handleUpdateCamera}
            onDropAssetAt={(asset, pos) => handleAddAssetToScene(asset, pos)}
            onCollisionTriggered={handleCollisionTriggered}
          />

          {!isPreviewMode && (
            <StoryRightPanel
              store={store}
              sceneState={sceneState}
              selectedIds={selectedIds}
              modifyContext={modifyContext}
              activeCharacter={activeCharacter}
              playhead={playhead}
              onAddAssetToScene={(asset) => handleAddAssetToScene(asset)}
              onApplyBackdrop={handleApplyBackdrop}
              onUpdateSceneItem={handleUpdateSceneItem}
              onUpdateLight={handleUpdateLight}
              onUpdateCamera={handleUpdateCamera}
              onSwitchToCamera={(camId) =>
                updateStoryScene((prev) => ({ ...prev, activeCameraId: camId }))
              }
              onMatchCameraToCurrentView={handleMatchCameraToCurrentView}
              onApplyMotionToCharacter={handleApplyMotionToCharacter}
              onAddMotionToChain={handleAddMotionToChain}
              onSelectPuppetPart={(part) => {
                const targetId = activeCharacter?.id ?? selectedIds[0];
                if (!targetId) return;
                setModifyContext({ kind: 'puppetPart', itemId: targetId, part });
              }}
              onUpdatePuppetJoint={handleUpdatePuppetJoint}
              onResetPuppetJoint={handleResetPuppetJoint}
              onUpdateVisemeOverride={(visemeId, patch) => {
                updateStoryScene((prev) => ({
                  ...prev,
                  customVisemeOverrides: {
                    ...(prev.customVisemeOverrides ?? {}),
                    [visemeId]: {
                      ...(prev.customVisemeOverrides?.[visemeId] ?? {}),
                      ...patch,
                    },
                  },
                }));
              }}
              onResetVisemeOverride={(visemeId) => {
                updateStoryScene((prev) => {
                  const next = { ...(prev.customVisemeOverrides ?? {}) };
                  delete next[visemeId];
                  return { ...prev, customVisemeOverrides: next };
                });
              }}
              onChangeVisemeStrength={(visemeStrength) =>
                updateStoryScene((prev) => ({ ...prev, visemeStrength }))
              }
              onSaveVisemeOverride={() => {
                updateStoryScene((prev) => ({ ...prev }), true);
              }}
              onBakePropPhysics={handleBakePropPhysics}
              onSmoothItemPath={handleSmoothItemPath}
              onUpdateMotionStep={handleUpdateMotionStep}
              onSplitMotionStep={handleSplitMotionStep}
              onDuplicateMotionStep={handleDuplicateMotionStep}
              onDeleteMotionStep={handleDeleteMotionStep}
              onUpdateKeyframe={handleUpdateKeyframe}
              onJumpToTime={(t) => {
                setIsPlaying(false);
                setPlayhead(t);
              }}
              onDuplicateKeyframe={handleDuplicateKeyframe}
              onDeleteKeyframe={handleDeleteKeyframe}
              onUpdateCameraLookCue={handleUpdateCameraLookCue}
              onDeleteCameraLookCue={handleDeleteCameraLookCue}
              onUpdateBeat={handleUpdateBeat}
              onJumpToBeat={handleJumpToBeat}
              onDeleteBeat={handleDeleteBeat}
            />
          )}
        </div>

        {/* Full-Width Drag-Resizable Bottom 3-Track Timeline */}
        {!isPreviewMode && (
          <StoryTimeline
            sceneState={sceneState}
            selectedIds={selectedIds}
            activeCharacter={activeCharacter}
            modifyContext={modifyContext}
            isPlaying={isPlaying}
            playhead={playhead}
            isRecording={isRecording}
            recordCountdown={recordCountdown}
            useCountdown={useCountdown}
            onToggleUseCountdown={() => setUseCountdown((u) => !u)}
            onToggleRecord={handleToggleRecord}
            canUndo={store.canUndo}
            canRedo={store.canRedo}
            onUndo={store.undo}
            onRedo={store.redo}
            onTogglePlay={() => {
              if (!isPlaying && playhead >= 0.99) setPlayhead(0);
              setIsPlaying((p) => !p);
            }}
            onStop={() => {
              setIsPlaying(false);
              setIsRecording(false);
              setPlayhead(0);
            }}
            onScrub={(t) => {
              setIsPlaying(false);
              setPlayhead(t);
            }}
            onToggleLoop={() =>
              updateStoryScene((prev) => ({ ...prev, loop: !prev.loop }))
            }
            onChangeFps={(fps: StoryFps) =>
              updateStoryScene((prev) => ({ ...prev, fps }))
            }
            onToggleAutoKey={() =>
              updateStoryScene((prev) => ({ ...prev, autoKey: !prev.autoKey }))
            }
            onChangeDuration={(dur) =>
              updateStoryScene((prev) => ({ ...prev, duration: dur }))
            }
            onChangeZoom={(timelineZoom) =>
              updateStoryScene((prev) => ({ ...prev, timelineZoom }))
            }
            onSelectTimelineTarget={handleSelectTimelineTarget}
            onAddKeyframeForSelected={handleAddKeyframeForSelected}
            onMoveKeyframe={handleMoveKeyframe}
            onToggleHoldKeyframe={handleToggleHoldKeyframe}
            onDuplicateKeyframe={handleDuplicateKeyframe}
            onDeleteKeyframe={handleDeleteKeyframe}
            onUpdateMotionStep={handleUpdateMotionStep}
            onSplitMotionStep={handleSplitMotionStep}
            onDuplicateMotionStep={handleDuplicateMotionStep}
            onDeleteMotionStep={handleDeleteMotionStep}
            onUpdateSceneItem={handleUpdateSceneItem}
            onDeleteSceneItem={(id) => handleDeleteSceneEntity(id, 'sceneItem')}
            onDuplicateAudioClip={handleDuplicateAudioClip}
            onAddCameraLookCue={handleAddCameraLookCue}
            onMoveCameraLookCue={handleMoveCameraLookCue}
            onDeleteCameraLookCue={handleDeleteCameraLookCue}
            onAddBeatAtPlayhead={handleAddBeatAtPlayhead}
            onJumpToBeat={handleJumpToBeat}
            onMoveBeat={handleMoveBeat}
            onSmoothRecordedPath={() => {
              const target =
                selectedIds
                  .map((id) => sceneState.items.find((i) => i.id === id))
                  .find((i) => i && i.kind !== 'audio') ?? activeCharacter;
              if (target) {
                handleSmoothItemPath(target.id, sceneState.smoothPathStrength ?? 0.35);
              }
            }}
          />
        )}

        {/* Floating Fullscreen Play Show Controls */}
        {isPreviewMode && (
          <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] px-4 flex items-center justify-between">
            <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-[#0B1710]/85 border-2 border-[#365B43] backdrop-blur-sm flex items-center gap-2 text-xs font-mono font-bold text-[#F3C454] shadow-lg">
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && playhead >= 0.99) setPlayhead(0);
                  setIsPlaying((p) => !p);
                }}
                className="p-1 rounded-lg bg-[#2BB673] text-[#09150E] hover:bg-[#34D085]"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={12} /> : <Play size={12} fill="currentColor" />}
              </button>
              <span>
                {formatFrameTimecode(playhead, sceneState.duration, sceneState.fps ?? 30)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleTogglePreviewMode}
              className="pointer-events-auto px-3.5 py-1.5 rounded-xl bg-[#F3C454] text-[#171C18] border-2 border-[#171C18] text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 shadow-xl hover:bg-[#F7D37A]"
            >
              <X size={13} strokeWidth={2.8} />
              <span>Edit (Esc)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
