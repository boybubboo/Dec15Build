import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MakerStore } from '../../store/useMakerStore';
import {
  createDefaultStoryScene,
  type CustomClipSlot,
  type StoryCameraItem,
  type StoryLeftTab,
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
  type StoryAssetPreviewTarget,
} from '../story/storyHelpers';

export const StoryStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel, customAssets } = store;

  const sceneState: StorySceneState = useMemo(
    () => currentProject?.storyScene ?? createDefaultStoryScene(),
    [currentProject?.storyScene]
  );

  const updateStoryScene = useCallback(
    (updater: (prev: StorySceneState) => StorySceneState, recordUndo = false) => {
      store.updateProject(
        'Story Scene Edit',
        (p) => ({
          ...p,
          storyScene: updater(p.storyScene ?? createDefaultStoryScene()),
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
  const [transformTool, setTransformTool] = useState<StoryTransformTool>('select');
  const [panMode, setPanMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [studioLightIntensity, setStudioLightIntensity] = useState(1.0);
  const [studioAmbientWarmth, setStudioAmbientWarmth] = useState(1.0);
  const [selectedAssetPreview, setSelectedAssetPreview] =
    useState<StoryAssetPreviewTarget | null>({
      kind: 'character',
      id: 'char_standardHumanoid',
      name: 'Standard Humanoid',
      subtitle: 'Articulated studio character',
      actorTarget: {
        kind: 'standardHumanoid',
        category: 'hero',
        label: 'Standard Humanoid',
      },
    });

  const viewportActionsRef = useRef<StoryViewportActions | null>(null);
  const activeAudioNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const triggeredAudioThisLoopRef = useRef<Set<string>>(new Set());

  // Keep selectedIds pruned to existing items/cameras when switching projects
  useEffect(() => {
    const validIds = new Set([
      ...sceneState.items.map((i) => i.id),
      ...sceneState.cameras.map((c) => c.id),
    ]);
    setSelectedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      if (next.length !== prev.length) return next;
      return prev;
    });
  }, [currentProject?.id, sceneState.items, sceneState.cameras]);

  // Sync square asset preview when clicking an item in Scene/Viewport
  useEffect(() => {
    const primaryId = selectedIds[0];
    if (!primaryId) return;
    const item = sceneState.items.find((i) => i.id === primaryId);
    if (!item) return;

    if (item.kind === 'character' && item.actorTarget) {
      setSelectedAssetPreview({
        kind: 'character',
        id: `scene_char_${item.id}`,
        name: item.name,
        subtitle: item.subtitle ?? 'Scene Character',
        actorTarget: item.actorTarget,
      });
    } else if (item.kind === 'object') {
      const meta = item.customAssetId
        ? customAssets.find((a) => a.id === item.customAssetId)
        : undefined;
      setSelectedAssetPreview({
        kind: 'object',
        id: `scene_obj_${item.id}`,
        name: item.name,
        subtitle: item.subtitle ?? 'Scene Object',
        customAssetId: item.customAssetId,
        entityKind: item.entityKind,
        styleTint: item.styleTint,
        assetMeta: meta,
      });
    }
  }, [selectedIds, sceneState.items, customAssets]);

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

  const handleUpdateSceneItem = useCallback(
    (id: string, patch: Partial<StorySceneItem>) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, ...patch };
          // Keep single-keyframe scenes synced when transforming at playhead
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

  const handleUpdateCamera = useCallback(
    (id: string, patch: Partial<StoryCameraItem>) => {
      updateStoryScene((prev) => ({
        ...prev,
        cameras: prev.cameras.map((cam) => (cam.id === id ? { ...cam, ...patch } : cam)),
      }));
    },
    [updateStoryScene]
  );

  const handleAddCamera = useCallback(() => {
    const pose = viewportActionsRef.current?.getCameraPose();
    const newId = `cam_${uid()}`;
    const idx = sceneState.cameras.length + 1;
    const newCam: StoryCameraItem = {
      id: newId,
      name: `Camera ${idx}`,
      position: pose?.position ?? [3.2, 2.2, 5.2],
      target: pose?.target ?? [0, 0.85, 0],
      fov: 45,
    };
    updateStoryScene(
      (prev) => ({
        ...prev,
        cameras: [...prev.cameras, newCam],
      }),
      true
    );
    setSelectedIds([newId]);
    setLeftTab('scene');
  }, [sceneState.cameras.length, updateStoryScene]);

  const handleMatchCameraToCurrentView = useCallback(
    (camId: string) => {
      const pose = viewportActionsRef.current?.getCameraPose();
      if (!pose) return;
      handleUpdateCamera(camId, {
        position: pose.position,
        target: pose.target,
      });
    },
    [handleUpdateCamera]
  );

  const handleAddAssetToScene = useCallback(
    (asset: StoryAssetPreviewTarget) => {
      const newId = `story_${uid()}`;
      const existingCount = sceneState.items.filter((i) => i.kind !== 'audio').length;
      const offsetX =
        asset.kind === 'audio' ? 0 : ((existingCount % 5) - 2) * 1.35;

      let newItem: StorySceneItem;
      if (asset.kind === 'character') {
        newItem = {
          id: newId,
          kind: 'character',
          name: asset.name,
          subtitle: asset.subtitle,
          actorTarget: asset.actorTarget,
          position: [offsetX, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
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
              position: [offsetX, 0, 0],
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
          position: [offsetX, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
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
              position: [offsetX, 0, 0],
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
    },
    [playhead, sceneState.duration, sceneState.items, updateStoryScene]
  );

  const handleToggleItemVisibility = useCallback(
    (id: string) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === id ? { ...item, visible: !item.visible } : item
        ),
      }));
    },
    [updateStoryScene]
  );

  const handleDeleteItem = useCallback(
    (id: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          activeCameraId: prev.activeCameraId === id ? 'studio' : prev.activeCameraId,
          cameras: prev.cameras.filter((c) => c.id !== id),
          items: prev.items.filter((i) => i.id !== id),
        }),
        true
      );
      setSelectedIds((prev) => prev.filter((x) => x !== id));
    },
    [updateStoryScene]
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

  const handleApplySlotToSelected = useCallback(
    (slot: CustomClipSlot) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          selectedIds.includes(item.id) && item.kind === 'character'
            ? { ...item, animSlot: slot }
            : item
        ),
      }));
    },
    [selectedIds, updateStoryScene]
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

      {/* Main 3-Column Studio Workspace + Full-Width Bottom Resizable Timeline */}
      <div className="flex-1 min-h-0 p-2 sm:p-2.5 flex flex-col gap-2 overflow-hidden">
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 sm:gap-2.5 overflow-hidden">
          <StoryLeftPanel
            store={store}
            activeTab={leftTab}
            onChangeTab={setLeftTab}
            sceneState={sceneState}
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            onToggleItemVisibility={handleToggleItemVisibility}
            onDeleteItem={handleDeleteItem}
            onSwitchToCamera={(camId) =>
              updateStoryScene((prev) => ({ ...prev, activeCameraId: camId }))
            }
            selectedAssetPreview={selectedAssetPreview}
            onSelectAssetPreview={setSelectedAssetPreview}
            onAddAssetToScene={handleAddAssetToScene}
            onApplySlotToSelected={handleApplySlotToSelected}
            studioLightIntensity={studioLightIntensity}
            onChangeStudioLightIntensity={setStudioLightIntensity}
            studioAmbientWarmth={studioAmbientWarmth}
            onChangeStudioAmbientWarmth={setStudioAmbientWarmth}
          />

          <StoryViewport3D
            project={currentProject}
            currentLevel={currentLevel}
            customAssets={customAssets}
            sceneState={sceneState}
            selectedIds={selectedIds}
            transformTool={transformTool}
            panMode={panMode}
            isPlaying={isPlaying}
            playhead={playhead}
            studioLightIntensity={studioLightIntensity}
            studioAmbientWarmth={studioAmbientWarmth}
            viewportActionsRef={viewportActionsRef}
            onSelectIds={setSelectedIds}
            onUpdateSceneItem={handleUpdateSceneItem}
            onUpdateCamera={handleUpdateCamera}
          />

          <StoryRightPanel
            store={store}
            sceneState={sceneState}
            selectedIds={selectedIds}
            selectedAssetPreview={selectedAssetPreview}
            onAddAssetToScene={handleAddAssetToScene}
            onUpdateSceneItem={handleUpdateSceneItem}
            onUpdateCamera={handleUpdateCamera}
            onSwitchToCamera={(camId) =>
              updateStoryScene((prev) => ({ ...prev, activeCameraId: camId }))
            }
            onMatchCameraToCurrentView={handleMatchCameraToCurrentView}
            onAddKeyframeForSelected={handleAddKeyframeForSelected}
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
