import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  type StoryCameraItem,
  type StoryLeftTab,
  type StoryLightItem,
  type StoryLookSettings,
  type StoryMotionChainStep,
  type StoryPuppetJointPose,
  type StoryPuppetPartId,
  type StorySceneItem,
  type StorySceneState,
  type StoryTransformTool,
} from '../../types/maker';
import { AudioEngine } from '../../utils/audio/audio';
import { uid } from '../../utils/terrain';
import { StoryLeftPanel } from '../story/StoryLeftPanel';
import { StoryRightPanel } from '../story/StoryRightPanel';
import { StoryTimeline } from '../story/StoryTimeline';
import { StoryToolbar } from '../story/StoryToolbar';
import {
  StoryViewport3D,
  type StoryViewportActions,
} from '../story/StoryViewport3D';
import {
  clampNum,
  EMPTY_PUPPET_JOINT_POSE,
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

export const StoryStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel, customAssets } = store;

  // Hydrate Story scene cleanly with safe defaults for lights/look
  const sceneState: StorySceneState = useMemo(() => {
    const raw = currentProject?.storyScene;
    const base = createDefaultStoryScene();
    if (!raw) return base;
    return {
      ...base,
      ...raw,
      lights: raw.lights && raw.lights.length > 0 ? raw.lights : createDefaultStoryLights(),
      look: { ...createDefaultStoryLook(), ...(raw.look ?? {}) },
      cameras: raw.cameras ?? base.cameras,
      items: raw.items ?? base.items,
      customVisemeOverrides: raw.customVisemeOverrides ?? {},
    };
  }, [currentProject?.storyScene]);

  const updateStoryScene = useCallback(
    (updater: (prev: StorySceneState) => StorySceneState, recordUndo = false) => {
      store.updateProject(
        'Story Scene Edit',
        (p) => {
          const base = createDefaultStoryScene();
          const raw = p.storyScene;
          const prevNorm: StorySceneState = raw
            ? {
                ...base,
                ...raw,
                lights:
                  raw.lights && raw.lights.length > 0 ? raw.lights : createDefaultStoryLights(),
                look: { ...createDefaultStoryLook(), ...(raw.look ?? {}) },
                cameras: raw.cameras ?? base.cameras,
                items: raw.items ?? base.items,
                customVisemeOverrides: raw.customVisemeOverrides ?? {},
              }
            : base;
          return {
            ...p,
            storyScene: updater(prevNorm),
          };
        },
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

  // Active character target (selected character, or parent of selected prop, or first character in scene)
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

  // Keep selectedIds pruned when switching projects or deleting items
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

  // Sync active viewport FOV readout when switching cameras
  useEffect(() => {
    if (sceneState.activeCameraId === 'studio') {
      setActiveViewportFov(45);
    } else {
      const cam = sceneState.cameras.find((c) => c.id === sceneState.activeCameraId);
      if (cam) setActiveViewportFov(cam.fov);
    }
  }, [sceneState.activeCameraId, sceneState.cameras]);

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

  useEffect(() => () => stopSpeechPreview(), [stopSpeechPreview]);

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

  // Timeline playback loop + multi-track audio triggers
  useEffect(() => {
    if (!isPlaying) {
      stopAllSceneAudio();
      return;
    }

    let active = true;
    let rafId = 0;
    let lastTs = performance.now();
    let curNorm = playhead;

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
      src.start(0);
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
        if (sceneState.loop) {
          nextNorm = nextNorm % 1;
          triggeredAudioThisLoopRef.current.clear();
        } else {
          nextNorm = 1;
          curNorm = 1;
          setPlayhead(1);
          setIsPlaying(false);
          return;
        }
      }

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
  }, [isPlaying, sceneState.duration, sceneState.loop, sceneState.items, stopAllSceneAudio]);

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

  const handleUpdateSceneItem = useCallback(
    (id: string, patch: Partial<StorySceneItem>) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, ...patch };
          if (
            (patch.position || patch.rotationDeg || patch.scale) &&
            updated.keyframes.length <= 1
          ) {
            updated.keyframes = [
              {
                id: updated.keyframes[0]?.id ?? `kf_${uid()}`,
                time: updated.keyframes[0]?.time ?? 0,
                position: updated.position,
                rotationDeg: updated.rotationDeg,
                scale: updated.scale,
              },
            ];
          }
          return updated;
        }),
      }));
    },
    [updateStoryScene]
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
          clipStart: 0,
          clipDuration: 1,
          loop: true,
          volume: 1,
          keyframes: [
            {
              id: `kf_${uid()}`,
              time: 0,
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
          const nearIdx = item.keyframes.findIndex((kf) => Math.abs(kf.time - t) < 0.02);
          const nextKf = {
            id: nearIdx >= 0 ? item.keyframes[nearIdx].id : `kf_${uid()}`,
            time: t,
            position: [...item.position] as [number, number, number],
            rotationDeg: [...item.rotationDeg] as [number, number, number],
            scale: [...item.scale] as [number, number, number],
          };
          const nextList =
            nearIdx >= 0
              ? item.keyframes.map((kf, idx) => (idx === nearIdx ? nextKf : kf))
              : [...item.keyframes, nextKf].sort((a, b) => a.time - b.time);
          return { ...item, keyframes: nextList };
        }),
      }),
      true
    );
  }, [playhead, sceneState.items, selectedIds, updateStoryScene]);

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

  const handleDeleteKeyframe = useCallback(
    (itemId: string, kfId: string) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === itemId
            ? { ...item, keyframes: item.keyframes.filter((kf) => kf.id !== kfId) }
            : item
        ),
      }));
    },
    [updateStoryScene]
  );

  // Motion Preset & Chain Actions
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
      handleUpdateSceneItem(activeCharacter.id, {
        motionChain: [...existing, step],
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

  // Active Motion Chain sequenced playback loop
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

  // Speech / Audio Preview driver (animates mouth visemes while speaking!)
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

  // Puppet Joint Edits
  const handleUpdatePuppetJoint = useCallback(
    (
      itemId: string,
      part: StoryPuppetPartId,
      patch: Partial<StoryPuppetJointPose>,
      mirrorToOpposite = false
    ) => {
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
          return { ...item, puppetPose: nextPose };
        }),
      }));
    },
    [updateStoryScene]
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

  // LOOK Preset & Controls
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

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#B7D0B2] dark:bg-[#0A160E] overflow-hidden">
      {/* Top 1/3-Height Symbol-Only Tool Strip */}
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
      />

      {/* Core Left Dock · Center 3D Viewport · Right MODIFY Dock + Bottom Timeline */}
      <div className="flex-1 min-h-0 p-2 sm:p-2.5 flex flex-col gap-2 overflow-hidden">
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 sm:gap-2.5 overflow-hidden">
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
            onSelectAsset={(asset) =>
              setModifyContext({ kind: 'asset', asset })
            }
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
                handleUpdateSceneItem(activeCharacter.id, { expressionId });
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
                handleUpdateSceneItem(activeCharacter.id, { visemeId });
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
              if (!targetId) return;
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
            onResetPuppetPose={() => {
              if (!activeCharacter) return;
              handleUpdateSceneItem(activeCharacter.id, { puppetPose: undefined });
            }}
            onApplyLookPreset={handleApplyLookPreset}
            onUpdateLook={handleUpdateLook}
            onApplyCameraFraming={handleApplyCameraFraming}
            onChangeActiveFov={handleChangeActiveFov}
            activeViewportFov={activeViewportFov}
          />

          <StoryViewport3D
            project={currentProject}
            currentLevel={currentLevel}
            customAssets={customAssets}
            sceneState={sceneState}
            selectedIds={selectedIds}
            transformTool={transformTool}
            panMode={panMode}
            isPlaying={isPlaying || isPlayingChain}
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
          />

          <StoryRightPanel
            store={store}
            sceneState={sceneState}
            selectedIds={selectedIds}
            modifyContext={modifyContext}
            activeCharacter={activeCharacter}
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
          />
        </div>

        {/* Full-Width Drag-Resizable Bottom Timeline */}
        <StoryTimeline
          sceneState={sceneState}
          selectedIds={selectedIds}
          isPlaying={isPlaying}
          playhead={playhead}
          onTogglePlay={() => {
            if (!isPlaying && playhead >= 0.99) setPlayhead(0);
            setIsPlaying((p) => !p);
          }}
          onStop={() => {
            setIsPlaying(false);
            setPlayhead(0);
          }}
          onScrub={(t) => {
            setIsPlaying(false);
            setPlayhead(t);
          }}
          onToggleLoop={() =>
            updateStoryScene((prev) => ({ ...prev, loop: !prev.loop }))
          }
          onChangeDuration={(dur) =>
            updateStoryScene((prev) => ({ ...prev, duration: dur }))
          }
          onAddKeyframeForSelected={handleAddKeyframeForSelected}
          onMoveKeyframe={handleMoveKeyframe}
          onDeleteKeyframe={handleDeleteKeyframe}
          onUpdateSceneItem={handleUpdateSceneItem}
        />
      </div>
    </div>
  );
};
