import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Flag,
  GripHorizontal,
  KeyRound,
  Maximize2,
  Mic,
  Music,
  Pause,
  Pin,
  Play,
  Redo2,
  Repeat,
  Scissors,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Undo2,
  User,
} from 'lucide-react';
import type {
  StoryAnimLayerMask,
  StoryBeatMarker,
  StoryCameraLookCue,
  StoryFps,
  StoryMotionChainStep,
  StorySceneItem,
  StorySceneKeyframe,
  StorySceneState,
} from '../../types/maker';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { StoryCurveEditor } from './StoryCurveEditor';
import {
  clampNum,
  estimateDialogueDurationSec,
  formatFrameTimecode,
  resolveMotionChainSpans,
  type StoryModifyContext,
} from './storyHelpers';
import { getActiveTargetLayer } from './storyLayerCurveHelpers';

export type TimelineSelectionTarget =
  | { kind: 'motionClip'; itemId: string; stepId: string }
  | { kind: 'keyframe'; itemId: string; keyframeId: string }
  | { kind: 'audioClip'; itemId: string }
  | { kind: 'cameraLookCue'; cueId: string }
  | { kind: 'beat'; beatId: string }
  | null;

interface StoryTimelineProps {
  sceneState: StorySceneState;
  selectedIds: string[];
  activeCharacter: StorySceneItem | null;
  modifyContext: StoryModifyContext;
  isPlaying: boolean;
  playhead: number; // 0..1
  isRecording: boolean;
  recordCountdown: number | null;
  useCountdown: boolean;
  onToggleUseCountdown: () => void;
  onToggleRecord: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onScrub: (timeNorm: number) => void;
  onToggleLoop: () => void;
  onChangeFps: (fps: StoryFps) => void;
  onToggleAutoKey: () => void;
  onChangeDuration: (durationSec: number) => void;
  onChangeZoom: (zoom: number) => void;
  onSelectTimelineTarget: (target: TimelineSelectionTarget) => void;
  onAddKeyframeForSelected: () => void;
  onMoveKeyframe: (itemId: string, keyframeId: string, nextTimeNorm: number) => void;
  onToggleHoldKeyframe: (itemId: string, keyframeId: string) => void;
  onDuplicateKeyframe: (itemId: string, keyframeId: string) => void;
  onDeleteKeyframe: (itemId: string, keyframeId: string) => void;
  onUpdateMotionStep: (
    itemId: string,
    stepId: string,
    patch: Partial<StoryMotionChainStep>
  ) => void;
  onSplitMotionStep: (itemId: string, stepId: string, splitTimeNorm: number) => void;
  onDuplicateMotionStep: (itemId: string, stepId: string) => void;
  onDeleteMotionStep: (itemId: string, stepId: string) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onDeleteSceneItem: (id: string) => void;
  onDuplicateAudioClip: (id: string) => void;
  onAddCameraLookCue: (kind: 'camera' | 'look') => void;
  onMoveCameraLookCue: (cueId: string, nextTime: number) => void;
  onDeleteCameraLookCue: (cueId: string) => void;
  onAddBeatAtPlayhead: () => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onMoveBeat: (beatId: string, nextTime: number) => void;
  onSmoothRecordedPath: () => void;
  onUpdateLayerKeyframes: (
    itemId: string,
    layerId: string,
    nextKeyframes: StorySceneKeyframe[],
    recordUndo?: boolean
  ) => void;
}

const WAVEFORM_BARS = [
  34, 62, 88, 48, 76, 40, 92, 84, 56, 72, 44, 86, 68, 50, 90, 60, 42, 78, 64, 38, 74, 52, 82, 46,
];

export const StoryTimeline: React.FC<StoryTimelineProps> = ({
  sceneState,
  selectedIds,
  activeCharacter,
  modifyContext,
  isPlaying,
  playhead,
  isRecording,
  recordCountdown,
  useCountdown,
  onToggleUseCountdown,
  onToggleRecord,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onTogglePlay,
  onStop,
  onScrub,
  onToggleLoop,
  onChangeFps,
  onToggleAutoKey,
  onChangeDuration,
  onChangeZoom,
  onSelectTimelineTarget,
  onAddKeyframeForSelected,
  onMoveKeyframe,
  onToggleHoldKeyframe,
  onDuplicateKeyframe,
  onDeleteKeyframe,
  onUpdateMotionStep,
  onSplitMotionStep,
  onDuplicateMotionStep,
  onDeleteMotionStep,
  onUpdateSceneItem,
  onDeleteSceneItem,
  onDuplicateAudioClip,
  onAddCameraLookCue,
  onMoveCameraLookCue,
  onDeleteCameraLookCue,
  onAddBeatAtPlayhead,
  onJumpToBeat,
  onMoveBeat,
  onSmoothRecordedPath,
  onUpdateLayerKeyframes,
}) => {
  const [bottomTab, setBottomTab] = useState<'timeline' | 'curves'>('timeline');
  const [heightPx, setHeightPx] = useState(212);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    target: Exclude<TimelineSelectionTarget, null>;
  } | null>(null);

  const resizeDragRef = useRef<{ startY: number; startH: number } | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);

  const dragActionRef = useRef<
    | {
        mode: 'scrub';
      }
    | {
        mode: 'keyframe';
        itemId: string;
        kfId: string;
        startX: number;
        moved: boolean;
      }
    | {
        mode: 'motionMove';
        itemId: string;
        stepId: string;
        origStart: number;
        durationNorm: number;
        startX: number;
      }
    | {
        mode: 'motionStretch';
        itemId: string;
        stepId: string;
        origStart: number;
        origDuration: number;
        origSpeed: number;
        startX: number;
      }
    | {
        mode: 'audioMove';
        itemId: string;
        origStart: number;
        clipDuration: number;
        startX: number;
      }
    | {
        mode: 'audioTrimLeft';
        itemId: string;
        origStart: number;
        origDur: number;
        origTrimStart: number;
        startX: number;
      }
    | {
        mode: 'audioTrimRight';
        itemId: string;
        origStart: number;
        origDur: number;
        startX: number;
      }
    | {
        mode: 'cue';
        cueId: string;
        startX: number;
      }
    | {
        mode: 'beat';
        beatId: string;
        startX: number;
        moved: boolean;
      }
    | null
  >(null);

  const fps: StoryFps = sceneState.fps ?? 30;
  const zoom = clampNum(sceneState.timelineZoom ?? 1, 1, 4);
  const durationSec = Math.max(1, sceneState.duration);
  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const frameStepNorm = 1 / totalFrames;

  const motionTargetItem = useMemo(() => {
    const sel = selectedIds
      .map((id) => sceneState.items.find((i) => i.id === id))
      .find((i) => i && i.kind !== 'audio');
    return sel ?? activeCharacter ?? sceneState.items.find((i) => i.kind !== 'audio') ?? null;
  }, [selectedIds, sceneState.items, activeCharacter]);

  const audioItems = useMemo(
    () => sceneState.items.filter((i) => i.kind === 'audio'),
    [sceneState.items]
  );

  const motionSpans = useMemo(
    () => resolveMotionChainSpans(motionTargetItem?.motionChain ?? []),
    [motionTargetItem?.motionChain]
  );

  const cues: StoryCameraLookCue[] = sceneState.cameraLookCues ?? [];
  const beats: StoryBeatMarker[] = sceneState.beats ?? [];

  const activeLayer = useMemo(
    () => (motionTargetItem ? getActiveTargetLayer(motionTargetItem) : null),
    [motionTargetItem]
  );

  const activeLayerKeyframes = activeLayer?.keyframes ?? [];

  // All keyframe times across active target layer for Prev Key / Next Key stepping
  const allKeyTimes = useMemo(() => {
    const set = new Set<number>();
    activeLayerKeyframes.forEach((k) => set.add(k.time));
    return Array.from(set).sort((a, b) => a - b);
  }, [activeLayerKeyframes]);

  const stepPrevKey = () => {
    const prev = [...allKeyTimes].reverse().find((t) => t < playhead - 0.005);
    onScrub(prev ?? 0);
  };

  const stepNextKey = () => {
    const next = allKeyTimes.find((t) => t > playhead + 0.005);
    onScrub(next ?? 1);
  };

  const getNormFromTrackEl = (el: HTMLElement | null, clientX: number) => {
    if (!el) return playhead;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return playhead;
    return clampNum((clientX - rect.left) / rect.width, 0, 1);
  };

  const rulerTicks = useMemo(() => {
    const count = Math.min(24, Math.max(8, Math.round(durationSec * (zoom >= 2 ? 2 : 1))));
    const arr: { norm: number; label: string; major: boolean }[] = [];
    for (let i = 0; i <= count; i++) {
      const norm = i / count;
      const sec = norm * durationSec;
      const fr = Math.round(norm * totalFrames);
      arr.push({
        norm,
        label: zoom >= 2 ? `${sec.toFixed(1)}s (${fr}f)` : `${sec.toFixed(1)}s`,
        major: i % 2 === 0,
      });
    }
    return arr;
  }, [durationSec, totalFrames, zoom]);

  // Identify selected timeline element for top bar Split/Hold/Loop/Duplicate/Delete actions
  const selectedClipOrKey = useMemo((): TimelineSelectionTarget => {
    if (!modifyContext) return null;
    if (modifyContext.kind === 'motionClip') {
      return { kind: 'motionClip', itemId: modifyContext.itemId, stepId: modifyContext.stepId };
    }
    if (modifyContext.kind === 'keyframe') {
      return { kind: 'keyframe', itemId: modifyContext.itemId, keyframeId: modifyContext.keyframeId };
    }
    if (modifyContext.kind === 'cameraLookCue') {
      return { kind: 'cameraLookCue', cueId: modifyContext.cueId };
    }
    if (modifyContext.kind === 'beat') {
      return { kind: 'beat', beatId: modifyContext.beatId };
    }
    if (modifyContext.kind === 'sceneItem') {
      const item = sceneState.items.find((i) => i.id === modifyContext.itemId);
      if (item?.kind === 'audio') return { kind: 'audioClip', itemId: item.id };
    }
    return null;
  }, [modifyContext, sceneState.items]);

  const selectedMotionStep =
    selectedClipOrKey?.kind === 'motionClip'
      ? sceneState.items
          .find((i) => i.id === selectedClipOrKey.itemId)
          ?.motionChain?.find((s) => s.id === selectedClipOrKey.stepId) ?? null
      : null;

  const selectedAudioClip =
    selectedClipOrKey?.kind === 'audioClip'
      ? sceneState.items.find((i) => i.id === selectedClipOrKey.itemId) ?? null
      : null;

  const selectedKf =
    selectedClipOrKey?.kind === 'keyframe'
      ? (() => {
          const item = sceneState.items.find((i) => i.id === selectedClipOrKey.itemId);
          if (!item) return null;
          const layer = getActiveTargetLayer(item);
          return (
            layer.keyframes.find((k) => k.id === selectedClipOrKey.keyframeId) ??
            item.keyframes.find((k) => k.id === selectedClipOrKey.keyframeId) ??
            null
          );
        })()
      : null;

  const handleActionHoldPose = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      const st = sceneState.items
        .find((i) => i.id === target.itemId)
        ?.motionChain?.find((s) => s.id === target.stepId);
      if (st) onUpdateMotionStep(target.itemId, target.stepId, { holdPose: !st.holdPose });
    } else if (target.kind === 'keyframe') {
      onToggleHoldKeyframe(target.itemId, target.keyframeId);
    }
  };

  const handleActionLoop = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      const st = sceneState.items
        .find((i) => i.id === target.itemId)
        ?.motionChain?.find((s) => s.id === target.stepId);
      if (st) onUpdateMotionStep(target.itemId, target.stepId, { loop: !st.loop });
    } else if (target.kind === 'audioClip') {
      const au = sceneState.items.find((i) => i.id === target.itemId);
      if (au) onUpdateSceneItem(au.id, { loop: !au.loop });
    }
  };

  const handleActionSplit = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      onSplitMotionStep(target.itemId, target.stepId, playhead);
    }
  };

  const handleActionDuplicate = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      onDuplicateMotionStep(target.itemId, target.stepId);
    } else if (target.kind === 'keyframe') {
      onDuplicateKeyframe(target.itemId, target.keyframeId);
    } else if (target.kind === 'audioClip') {
      onDuplicateAudioClip(target.itemId);
    }
  };

  const handleActionDelete = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      onDeleteMotionStep(target.itemId, target.stepId);
    } else if (target.kind === 'keyframe') {
      onDeleteKeyframe(target.itemId, target.keyframeId);
    } else if (target.kind === 'audioClip') {
      onDeleteSceneItem(target.itemId);
    } else if (target.kind === 'cameraLookCue') {
      onDeleteCameraLookCue(target.cueId);
    }
  };

  return (
    <section
      aria-label="Story Timeline Dock"
      style={{ height: heightPx }}
      className={`shrink-0 w-full flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      {/* Top Drag-Resize Handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Drag to resize timeline height"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          resizeDragRef.current = { startY: e.clientY, startH: heightPx };
        }}
        onPointerMove={(e) => {
          const st = resizeDragRef.current;
          if (!st || e.buttons !== 1) return;
          setHeightPx(clampNum(st.startH + (st.startY - e.clientY), 156, 440));
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          resizeDragRef.current = null;
        }}
        className="shrink-0 h-2.5 bg-[#9AB695] dark:bg-[#0D1A12] border-b border-[#365B43] flex items-center justify-center cursor-ns-resize hover:bg-[#F3C454]/25 transition-colors touch-none"
      >
        <GripHorizontal size={12} className="text-[#365B43] dark:text-[#6EE7B7]/60" />
      </div>

      {/* Top Transport & Controls Bar */}
      <div className="shrink-0 px-2.5 py-1.5 bg-[#D3E3D0] dark:bg-[#111F16] border-b-2 border-[#365B43] flex flex-wrap items-center justify-between gap-1.5">
        {/* Left: TIMELINE | CURVES Switcher + Transport + Step Frames + Record */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="inline-flex items-center rounded-lg bg-[#0B1710] border border-[#365B43] p-0.5 mr-0.5">
            <button
              type="button"
              onClick={() => setBottomTab('timeline')}
              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide whitespace-nowrap ${
                bottomTab === 'timeline'
                  ? 'bg-[#F3C454] text-[#171C18]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              Timeline
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomTab('curves');
                setHeightPx((h) => Math.max(h, 260));
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide whitespace-nowrap ${
                bottomTab === 'curves'
                  ? 'bg-[#F3C454] text-[#171C18]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              Curves
            </button>
          </div>
          <button
            type="button"
            onClick={onTogglePlay}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
              isPlaying ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
            }`}
          >
            {isPlaying ? <Pause size={11} /> : <Play size={11} />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onStop}
            title="Stop & Return to Start"
            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Square size={10} />
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            title="Loop Playback"
            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 border-2 ${
              sceneState.loop
                ? 'bg-[#2BB673]/20 border-[#2BB673] text-[#15803D] dark:text-[#6EE7B7]'
                : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#A4BFA9]'
            }`}
          >
            <Repeat size={10} />
          </button>

          <div className="w-px h-5 bg-[#365B43] mx-0.5" />

          {/* Step Frame & Key Jump */}
          <button
            type="button"
            onClick={stepPrevKey}
            title="Previous Keyframe"
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold"
          >
            <ChevronFirst size={12} />
          </button>
          <button
            type="button"
            onClick={() => onScrub(clampNum(playhead - frameStepNorm, 0, 1))}
            title="Step -1 Frame"
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold inline-flex items-center"
          >
            <ChevronLeft size={12} />
          </button>
          <button
            type="button"
            onClick={() => onScrub(clampNum(playhead + frameStepNorm, 0, 1))}
            title="Step +1 Frame"
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold inline-flex items-center"
          >
            <ChevronRight size={12} />
          </button>
          <button
            type="button"
            onClick={stepNextKey}
            title="Next Keyframe"
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold"
          >
            <ChevronLast size={12} />
          </button>

          <div className="w-px h-5 bg-[#365B43] mx-0.5" />

          {/* Undo / Redo */}
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
            aria-label="Undo"
            className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] disabled:opacity-35"
          >
            <Undo2 size={11} />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
            aria-label="Redo"
            className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] disabled:opacity-35"
          >
            <Redo2 size={11} />
          </button>

          <div className="w-px h-5 bg-[#365B43] mx-0.5" />

          {/* Auto-Key + Keyframe Pin */}
          <button
            type="button"
            onClick={onToggleAutoKey}
            title="Auto-Key: moving characters, joints, or expressions drops a keyframe automatically"
            className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 border-2 ${
              sceneState.autoKey
                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
            }`}
          >
            <KeyRound size={11} />
            <span>Auto-Key</span>
          </button>

          <button
            type="button"
            disabled={!motionTargetItem}
            onClick={onAddKeyframeForSelected}
            title="Pin Keyframe at Playhead"
            className="px-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454] hover:border-[#F3C454] text-[10px] font-black disabled:opacity-40"
          >
            + Key
          </button>

          {/* Live Puppet Record + Countdown + Smooth Path */}
          <button
            type="button"
            onClick={onToggleRecord}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 border-2 ${
              isRecording || recordCountdown !== null
                ? 'bg-[#E11D48] text-white border-[#881337]'
                : 'bg-[#1C1215] text-[#FDA4AF] border-[#9F1239] hover:border-[#F43F5E]'
            }`}
          >
            <Circle size={9} fill="currentColor" />
            <span>
              {recordCountdown !== null
                ? `Rec in ${recordCountdown}`
                : isRecording
                ? 'Stop Rec'
                : 'Record Move'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleUseCountdown}
            title="Toggle 3-2-1 countdown before recording"
            className={`px-1.5 py-1 rounded-lg text-[10px] font-bold border ${
              useCountdown
                ? 'bg-[#3C1C22] border-[#F43F5E] text-[#FDA4AF]'
                : 'bg-[#15251B] border-[#365B43] text-[#9CB0A3]'
            }`}
          >
            3-2-1
          </button>

          <button
            type="button"
            disabled={!motionTargetItem || activeLayerKeyframes.length < 3}
            onClick={onSmoothRecordedPath}
            title="Smooth jitter on recorded keyframes"
            className="px-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-35"
          >
            <Sparkles size={10} className="text-[#F3C454]" />
            <span>Smooth</span>
          </button>
        </div>

        {/* Center/Right: Clip Actions + FPS + Duration + Timecode + Zoom */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Selected Clip/Key Action Bar */}
          {selectedClipOrKey && (
            <div className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-[#0B1710] border border-[#365B43]">
              {(selectedClipOrKey.kind === 'motionClip' ||
                selectedClipOrKey.kind === 'keyframe') && (
                <button
                  type="button"
                  onClick={() => handleActionHoldPose()}
                  title="Hold Pose across span"
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-0.5 ${
                    selectedMotionStep?.holdPose || selectedKf?.holdPose
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'text-[#DCE8DC] hover:text-[#F3C454]'
                  }`}
                >
                  <Pin size={10} />
                  <span>Hold</span>
                </button>
              )}
              {(selectedClipOrKey.kind === 'motionClip' ||
                selectedClipOrKey.kind === 'audioClip') && (
                <button
                  type="button"
                  onClick={() => handleActionLoop()}
                  title="Loop Clip"
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-0.5 ${
                    selectedMotionStep?.loop || selectedAudioClip?.loop
                      ? 'bg-[#2BB673] text-[#09150E]'
                      : 'text-[#DCE8DC] hover:text-[#2BB673]'
                  }`}
                >
                  <Repeat size={10} />
                  <span>Loop</span>
                </button>
              )}
              {selectedClipOrKey.kind === 'motionClip' && (
                <button
                  type="button"
                  onClick={() => handleActionSplit()}
                  title="Split Clip at Playhead"
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold text-[#DCE8DC] hover:text-[#F3C454] inline-flex items-center gap-0.5"
                >
                  <Scissors size={10} />
                  <span>Split</span>
                </button>
              )}
              {(selectedClipOrKey.kind === 'motionClip' ||
                selectedClipOrKey.kind === 'keyframe' ||
                selectedClipOrKey.kind === 'audioClip') && (
                <button
                  type="button"
                  onClick={() => handleActionDuplicate()}
                  title="Duplicate"
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold text-[#DCE8DC] hover:text-[#F3C454]"
                >
                  <Copy size={10} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleActionDelete()}
                title="Delete Selected"
                className="px-1.5 py-0.5 rounded text-[10px] font-bold text-[#F2545B] hover:bg-[#3A161A]"
              >
                <Trash2 size={10} />
              </button>
            </div>
          )}

          {/* Story Beat button */}
          <button
            type="button"
            onClick={onAddBeatAtPlayhead}
            title="Add Story Beat Marker at Playhead"
            className="px-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#2BB673] hover:border-[#2BB673] text-[10px] font-black inline-flex items-center gap-1"
          >
            <Flag size={10} />
            <span>+ Beat</span>
          </button>

          {/* FPS Selector */}
          <select
            aria-label="Timeline FPS"
            value={fps}
            onChange={(e) => onChangeFps(Number(e.target.value) as StoryFps)}
            className="px-1.5 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-[10px] font-black text-[#17281E] dark:text-[#F3C454] focus:outline-none"
          >
            <option value={24}>24 FPS</option>
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>

          {/* Duration Input */}
          <label className="inline-flex items-center gap-1 text-[10px] font-bold">
            <input
              type="number"
              min={1}
              max={60}
              step={0.5}
              value={durationSec}
              onChange={(e) => onChangeDuration(clampNum(Number(e.target.value) || 8, 1, 60))}
              className="w-11 px-1 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] font-mono tabular-nums text-center text-[10px]"
            />
            <span className="text-slate-600 dark:text-[#9CB0A3]">s</span>
          </label>

          {/* Timecode Readout */}
          <span className="font-mono text-[11px] font-extrabold tabular-nums text-[#17281E] dark:text-[#F3C454] px-1">
            {formatFrameTimecode(playhead, durationSec, fps)}
          </span>

          {/* Horizontal Zoom + Fit All */}
          <div className="flex items-center gap-1">
            <input
              type="range"
              aria-label="Timeline horizontal zoom"
              min={1}
              max={4}
              step={0.1}
              value={zoom}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="w-16 accent-[#F3C454] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => {
                onChangeZoom(1);
                if (scrollWrapRef.current) scrollWrapRef.current.scrollLeft = 0;
              }}
              title="Fit All"
              className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[10px] font-bold text-[#DCE8DC] hover:border-[#F3C454] inline-flex items-center gap-0.5"
            >
              <Maximize2 size={9} />
              <span>Fit</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Dock Workspace: CURVES Tab OR 3-Track TIMELINE */}
      {bottomTab === 'curves' ? (
        <StoryCurveEditor
          targetItem={motionTargetItem}
          activeLayer={activeLayer}
          playhead={playhead}
          durationSec={durationSec}
          fps={fps}
          zoom={zoom}
          rulerTicks={rulerTicks}
          scrollWrapRef={scrollWrapRef}
          modifyContext={modifyContext}
          beats={beats}
          onScrub={onScrub}
          onChangeZoom={onChangeZoom}
          onSelectKeyframe={(itemId, keyframeId) =>
            onSelectTimelineTarget({ kind: 'keyframe', itemId, keyframeId })
          }
          onJumpToBeat={onJumpToBeat}
          onUpdateLayerKeyframes={onUpdateLayerKeyframes}
        />
      ) : (
      <div className="flex-1 min-h-0 flex bg-[#E6F0E4] dark:bg-[#0E1B13] overflow-hidden">
        {/* Sticky Left Track Labels Column */}
        <div className="w-40 sm:w-44 shrink-0 border-r-2 border-[#365B43] bg-[#D3E3D0] dark:bg-[#122218] flex flex-col">
          {/* Ruler Header Spacer */}
          <div className="h-7 px-2.5 border-b border-[#365B43] flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
            <span>Time Ruler</span>
            <span>{zoom.toFixed(1)}x</span>
          </div>

          {/* 1. Audio & Speech Label */}
          <div className="flex-1 min-h-[38px] px-2.5 border-b border-[#365B43]/70 flex items-center gap-1.5">
            <Music size={12} className="text-[#F3C454] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold truncate">Audio &amp; Speech</div>
              <div className="text-[9px] text-slate-600 dark:text-[#9CB0A3] truncate">
                {audioItems.length} clip{audioItems.length === 1 ? '' : 's'}
                {activeCharacter?.dialogueText ? ' · Voice' : ''}
              </div>
            </div>
          </div>

          {/* 2. Motion & Pose Label */}
          <div className="flex-1 min-h-[44px] px-2.5 border-b border-[#365B43]/70 flex items-center gap-1.5">
            <User size={12} className="text-[#2BB673] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold truncate">
                {motionTargetItem?.name ?? 'Motion & Pose'}
              </div>
              <div className="text-[9px] text-slate-600 dark:text-[#9CB0A3] truncate">
                {activeLayer && !activeLayer.isBase ? `${activeLayer.name} · ` : ''}
                {motionSpans.length} clips · {activeLayerKeyframes.length} keys
              </div>
            </div>
          </div>

          {/* 3. Camera & Look Label */}
          <div className="flex-1 min-h-[36px] px-2.5 flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <Camera size={12} className="text-[#38BDF8] shrink-0" />
              <span className="text-[11px] font-extrabold truncate">Cam &amp; Look</span>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onAddCameraLookCue('camera')}
                title="Add Camera Cut Marker at Playhead"
                className="p-1 rounded bg-[#0B1710] border border-[#365B43] text-[#38BDF8] hover:border-[#38BDF8]"
              >
                <Camera size={10} />
              </button>
              <button
                type="button"
                onClick={() => onAddCameraLookCue('look')}
                title="Add Look/Mood Cue at Playhead"
                className="p-1 rounded bg-[#0B1710] border border-[#365B43] text-[#F3C454] hover:border-[#F3C454]"
              >
                <Sun size={10} />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Zoomed Track Canvas */}
        <div
          ref={scrollWrapRef}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden maker-scroll relative"
        >
          <div
            style={{ width: `${zoom * 100}%` }}
            className="h-full flex flex-col relative min-w-full"
          >
            {/* TIME RULER + STORY BEATS */}
            <div
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                dragActionRef.current = { mode: 'scrub' };
                onScrub(getNormFromTrackEl(e.currentTarget, e.clientX));
              }}
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || e.buttons !== 1) return;
                if (act.mode === 'scrub') {
                  onScrub(getNormFromTrackEl(e.currentTarget, e.clientX));
                } else if (act.mode === 'beat') {
                  if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                  if (act.moved) {
                    onMoveBeat(
                      act.beatId,
                      getNormFromTrackEl(e.currentTarget, e.clientX)
                    );
                  }
                }
              }}
              onPointerUp={(e) => {
                const act = dragActionRef.current;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (act?.mode === 'beat' && !act.moved) {
                  const b = beats.find((x) => x.id === act.beatId);
                  if (b) {
                    onJumpToBeat(b);
                    onSelectTimelineTarget({ kind: 'beat', beatId: b.id });
                  }
                }
                dragActionRef.current = null;
              }}
              className="h-7 shrink-0 bg-[#C7DAC3] dark:bg-[#0B1710] border-b border-[#365B43] relative cursor-ew-resize select-none touch-none"
            >
              {rulerTicks.map((t, i) => (
                <div
                  key={i}
                  style={{ left: `${t.norm * 100}%` }}
                  className="absolute top-0 bottom-0 pointer-events-none"
                >
                  <div
                    className={`w-px ${
                      t.major ? 'h-3 bg-[#365B43]' : 'h-2 bg-[#365B43]/60'
                    }`}
                  />
                  {i < rulerTicks.length && (
                    <span className="absolute top-3 left-1 text-[9px] font-mono tabular-nums text-slate-700 dark:text-[#9CB0A3] whitespace-nowrap">
                      {t.label}
                    </span>
                  )}
                </div>
              ))}

              {/* Story Beat Markers on Ruler */}
              {beats.map((beat) => {
                const isSel =
                  modifyContext?.kind === 'beat' && modifyContext.beatId === beat.id;
                return (
                  <div
                    key={beat.id}
                    style={{ left: `${beat.time * 100}%` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      dragActionRef.current = {
                        mode: 'beat',
                        beatId: beat.id,
                        startX: e.clientX,
                        moved: false,
                      };
                    }}
                    title={`Beat: ${beat.name} — Click to jump, drag to move`}
                    className={`absolute top-0.5 -translate-x-1/2 px-1.5 py-0.5 rounded text-[9px] font-black inline-flex items-center gap-0.5 cursor-pointer z-20 border ${
                      isSel
                        ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                        : 'bg-[#173323] text-[#6EE7B7] border-[#2BB673]'
                    }`}
                  >
                    <Flag size={8} />
                    <span className="max-w-[72px] truncate">{beat.name}</span>
                  </div>
                );
              })}
            </div>

            {/* TRACK 1: AUDIO & SPEECH */}
            <div
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || e.buttons !== 1) return;
                const trackEl = e.currentTarget;
                const rect = trackEl.getBoundingClientRect();
                if (rect.width <= 0) return;
                if (act.mode === 'audioMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  onUpdateSceneItem(act.itemId, {
                    clipStart: clampNum(act.origStart + dxNorm, 0, 1 - act.clipDuration),
                  });
                } else if (act.mode === 'audioTrimLeft') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  const delta = clampNum(dxNorm, -act.origStart, act.origDur - 0.04);
                  onUpdateSceneItem(act.itemId, {
                    clipStart: act.origStart + delta,
                    clipDuration: Math.max(0.04, act.origDur - delta),
                    clipTrimStart: clampNum(act.origTrimStart + delta, 0, 0.85),
                  });
                } else if (act.mode === 'audioTrimRight') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  onUpdateSceneItem(act.itemId, {
                    clipDuration: clampNum(act.origDur + dxNorm, 0.04, 1 - act.origStart),
                  });
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                dragActionRef.current = null;
              }}
              className="flex-1 min-h-[38px] bg-[#D1E2CE]/65 dark:bg-[#0B1710] border-b border-[#365B43]/70 relative select-none touch-none"
            >
              {/* Active Dialogue Speech Bubble indicator if character has dialogue text */}
              {activeCharacter?.dialogueText && (() => {
                const startNorm = clampNum(activeCharacter.dialogueStartNorm ?? 0, 0, 0.96);
                const estNorm = clampNum(
                  estimateDialogueDurationSec(activeCharacter.dialogueText) / durationSec,
                  0.04,
                  1 - startNorm
                );
                const durNorm = clampNum(
                  activeCharacter.dialogueDurationNorm ?? estNorm,
                  0.04,
                  1 - startNorm
                );
                return (
                  <div
                    style={{ left: `${startNorm * 100}%`, width: `${Math.max(4, durNorm * 100)}%` }}
                    className="absolute top-1.5 bottom-1.5 rounded-lg border border-dashed border-[#2BB673]/80 bg-[#2BB673]/15 px-2 flex items-center gap-1 pointer-events-none"
                  >
                    <Mic size={10} className="text-[#2BB673] shrink-0" />
                    <span className="text-[9px] font-bold truncate text-[#6EE7B7]">
                      “{activeCharacter.dialogueText}”
                    </span>
                  </div>
                );
              })()}

              {audioItems.map((au) => {
                const isSel =
                  selectedClipOrKey?.kind === 'audioClip' &&
                  selectedClipOrKey.itemId === au.id;
                const wPct = Math.min(100 - au.clipStart * 100, au.clipDuration * 100);
                return (
                  <div
                    key={au.id}
                    style={{
                      left: `${au.clipStart * 100}%`,
                      width: `${Math.max(4, wPct)}%`,
                    }}
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      e.stopPropagation();
                      onSelectTimelineTarget({ kind: 'audioClip', itemId: au.id });
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      dragActionRef.current = {
                        mode: 'audioMove',
                        itemId: au.id,
                        origStart: au.clipStart,
                        clipDuration: au.clipDuration,
                        startX: e.clientX,
                      };
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onSelectTimelineTarget({ kind: 'audioClip', itemId: au.id });
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: { kind: 'audioClip', itemId: au.id },
                      });
                    }}
                    className={`absolute top-1 bottom-1 rounded-lg border-2 flex items-center px-2 gap-1.5 cursor-grab active:cursor-grabbing overflow-hidden ${
                      isSel
                        ? 'bg-[#F3C454]/30 border-[#F3C454]'
                        : 'bg-[#F3C454]/18 border-[#D99B26]/80 hover:border-[#F3C454]'
                    }`}
                  >
                    {/* Left Trim Handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectTimelineTarget({ kind: 'audioClip', itemId: au.id });
                        (
                          e.currentTarget.parentElement?.parentElement as HTMLElement
                        )?.setPointerCapture(e.pointerId);
                        dragActionRef.current = {
                          mode: 'audioTrimLeft',
                          itemId: au.id,
                          origStart: au.clipStart,
                          origDur: au.clipDuration,
                          origTrimStart: au.clipTrimStart ?? 0,
                          startX: e.clientX,
                        };
                      }}
                      title="Drag to trim start"
                      className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#F3C454]/60 hover:bg-[#F3C454] cursor-ew-resize"
                    />

                    <span className="text-[9px] font-black text-slate-900 dark:text-[#FFF2C6] truncate z-10 pointer-events-none">
                      {au.name}
                    </span>

                    <div className="flex items-center gap-0.5 flex-1 h-4 opacity-75 pointer-events-none">
                      {WAVEFORM_BARS.map((h, i) => (
                        <span
                          key={i}
                          style={{
                            height: `${Math.round(h * Math.max(0.25, au.volume))}%`,
                          }}
                          className="flex-1 rounded-full bg-[#F3C454]"
                        />
                      ))}
                    </div>

                    {/* Right Trim Handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectTimelineTarget({ kind: 'audioClip', itemId: au.id });
                        (
                          e.currentTarget.parentElement?.parentElement as HTMLElement
                        )?.setPointerCapture(e.pointerId);
                        dragActionRef.current = {
                          mode: 'audioTrimRight',
                          itemId: au.id,
                          origStart: au.clipStart,
                          origDur: au.clipDuration,
                          startX: e.clientX,
                        };
                      }}
                      title="Drag to trim end"
                      className="absolute right-0 top-0 bottom-0 w-1.5 bg-[#F3C454]/60 hover:bg-[#F3C454] cursor-ew-resize"
                    />
                  </div>
                );
              })}
            </div>

            {/* TRACK 2: MOTION & POSE (CHAIN CLIPS + BLEND ZONES + DIAMOND KEYS) */}
            <div
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || e.buttons !== 1) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;

                if (act.mode === 'motionMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  onUpdateMotionStep(act.itemId, act.stepId, {
                    startTime: clampNum(act.origStart + dxNorm, 0, 1 - act.durationNorm),
                  });
                } else if (act.mode === 'motionStretch') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  const nextDur = clampNum(
                    act.origDuration + dxNorm,
                    0.04,
                    1 - act.origStart
                  );
                  const speedRatio = act.origDuration / Math.max(0.04, nextDur);
                  onUpdateMotionStep(act.itemId, act.stepId, {
                    durationNorm: nextDur,
                    speed: Number(clampNum(act.origSpeed * speedRatio, 0.25, 2.5).toFixed(2)),
                  });
                } else if (act.mode === 'keyframe') {
                  if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                  if (act.moved) {
                    const nextTime = clampNum(
                      (e.clientX - rect.left) / rect.width,
                      0,
                      1
                    );
                    onMoveKeyframe(act.itemId, act.kfId, nextTime);
                  }
                }
              }}
              onPointerUp={(e) => {
                const act = dragActionRef.current;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (act?.mode === 'keyframe' && !act.moved) {
                  const kf = activeLayerKeyframes.find((k) => k.id === act.kfId);
                  if (kf) onScrub(kf.time);
                  onSelectTimelineTarget({
                    kind: 'keyframe',
                    itemId: act.itemId,
                    keyframeId: act.kfId,
                  });
                }
                dragActionRef.current = null;
              }}
              className="flex-1 min-h-[44px] bg-[#DCEAD9] dark:bg-[#09140E] border-b border-[#365B43]/70 relative select-none touch-none"
            >
              {/* Chained Motion Clips */}
              {motionTargetItem &&
                (() => {
                  const hasMaskedOverlays = motionSpans.some(
                    ({ step }) =>
                      step.bodyMask === 'upperBody' ||
                      step.bodyMask === 'armsOnly' ||
                      step.bodyMask === 'headFace'
                  );
                  const maskShortLabel = (m?: StoryAnimLayerMask): string | null => {
                    if (m === 'upperBody') return 'UPPER';
                    if (m === 'armsOnly') return 'ARMS';
                    if (m === 'headFace') return 'HEAD';
                    if (m === 'legsOnly') return 'LEGS';
                    return null;
                  };
                  return motionSpans.map(({ step, startTime, durationNorm }) => {
                    const isSel =
                      selectedClipOrKey?.kind === 'motionClip' &&
                      selectedClipOrKey.stepId === step.id;
                    const blendPct = Math.min(28, (step.blendIn / durationSec) * 100);
                    const isOverlayMask =
                      step.bodyMask === 'upperBody' ||
                      step.bodyMask === 'armsOnly' ||
                      step.bodyMask === 'headFace';
                    const badge = maskShortLabel(step.bodyMask);
                    const laneClass = hasMaskedOverlays
                      ? isOverlayMask
                        ? 'top-0.5 h-[18px] z-20'
                        : 'bottom-0.5 h-[19px] z-10'
                      : 'top-1.5 bottom-1.5';
                    return (
                      <div
                        key={step.id}
                        style={{
                          left: `${startTime * 100}%`,
                          width: `${Math.max(4, durationNorm * 100)}%`,
                        }}
                        onPointerDown={(e) => {
                          if (e.button === 2) return;
                          e.stopPropagation();
                          onSelectTimelineTarget({
                            kind: 'motionClip',
                            itemId: motionTargetItem.id,
                            stepId: step.id,
                          });
                          (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                            e.pointerId
                          );
                          dragActionRef.current = {
                            mode: 'motionMove',
                            itemId: motionTargetItem.id,
                            stepId: step.id,
                            origStart: startTime,
                            durationNorm,
                            startX: e.clientX,
                          };
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onSelectTimelineTarget({
                            kind: 'motionClip',
                            itemId: motionTargetItem.id,
                            stepId: step.id,
                          });
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            target: {
                              kind: 'motionClip',
                              itemId: motionTargetItem.id,
                              stepId: step.id,
                            },
                          });
                        }}
                        title={`${step.label}${badge ? ` [${badge}]` : ''} (${step.speed.toFixed(2)}x) — Drag body to move, right edge to speed-stretch`}
                        className={`absolute ${laneClass} rounded-lg border-2 flex items-center gap-1 px-1.5 cursor-grab active:cursor-grabbing overflow-hidden ${
                          step.holdPose
                            ? 'bg-[#6366F1]/25 border-[#818CF8]'
                            : isOverlayMask
                            ? isSel
                              ? 'bg-[#0EA5E9]/35 border-[#F3C454]'
                              : 'bg-[#0EA5E9]/22 border-[#38BDF8]'
                            : isSel
                            ? 'bg-[#2BB673]/35 border-[#F3C454]'
                            : 'bg-[#2BB673]/22 border-[#2BB673]'
                        }`}
                      >
                        {/* Blend Transition Overlap Indicator */}
                        {blendPct > 1 && (
                          <div
                            style={{ width: `${blendPct}%` }}
                            className="absolute left-0 top-0 bottom-0 bg-[#F3C454]/25 border-r border-dashed border-[#F3C454]/70 pointer-events-none"
                          />
                        )}

                        {badge && (
                          <span className="px-1 py-0 rounded bg-black/35 text-[8px] font-black tracking-wider text-[#BAE6FD] shrink-0 pointer-events-none z-10">
                            {badge}
                          </span>
                        )}

                        <span className="text-[10px] font-black truncate text-slate-900 dark:text-[#E8F5EC] pointer-events-none z-10">
                          {step.holdPose ? `Hold · ${step.label}` : step.label} ({step.speed.toFixed(1)}x)
                        </span>

                      {/* Right Interval-Stretch Handle */}
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectTimelineTarget({
                            kind: 'motionClip',
                            itemId: motionTargetItem.id,
                            stepId: step.id,
                          });
                          (
                            e.currentTarget.parentElement?.parentElement as HTMLElement
                          )?.setPointerCapture(e.pointerId);
                          dragActionRef.current = {
                            mode: 'motionStretch',
                            itemId: motionTargetItem.id,
                            stepId: step.id,
                            origStart: startTime,
                            origDuration: durationNorm,
                            origSpeed: step.speed,
                            startX: e.clientX,
                          };
                        }}
                        title="Drag right edge to time-stretch speed"
                        className="absolute right-0 top-0 bottom-0 w-2 bg-[#2BB673]/70 hover:bg-[#F3C454] cursor-ew-resize"
                      />
                    </div>
                  );
                });
                })()}

              {/* Keyframe Diamond Markers (Transform, Puppet Pose, Face/Viseme) */}
              {motionTargetItem &&
                activeLayerKeyframes.map((kf, idx) => {
                const isSel =
                  selectedClipOrKey?.kind === 'keyframe' &&
                  selectedClipOrKey.keyframeId === kf.id;
                const diamondColor =
                  kf.kind === 'face'
                    ? 'bg-[#EC4899]'
                    : kf.kind === 'pose'
                    ? 'bg-[#2BB673]'
                    : kf.holdPose
                    ? 'bg-[#818CF8]'
                    : 'bg-[#F3C454]';
                return (
                  <div
                    key={kf.id}
                    style={{ left: `${kf.time * 100}%` }}
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      e.stopPropagation();
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      dragActionRef.current = {
                        mode: 'keyframe',
                        itemId: motionTargetItem.id,
                        kfId: kf.id,
                        startX: e.clientX,
                        moved: false,
                      };
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onSelectTimelineTarget({
                        kind: 'keyframe',
                        itemId: motionTargetItem.id,
                        keyframeId: kf.id,
                      });
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: {
                          kind: 'keyframe',
                          itemId: motionTargetItem.id,
                          keyframeId: kf.id,
                        },
                      });
                    }}
                    title={`Key ${idx + 1} (${kf.kind ?? 'transform'}${
                      kf.holdPose ? ' · HOLD' : ''
                    }) — Click to jump, drag to move`}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                  >
                    <span
                      className={`w-3 h-3 rotate-45 rounded-[2px] border-2 transition-transform ${diamondColor} ${
                        isSel
                          ? 'border-white scale-125 shadow-[0_0_8px_#F3C454]'
                          : 'border-[#171C18]'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {/* TRACK 3: CAMERA & LOOK CUES */}
            <div
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || act.mode !== 'cue' || e.buttons !== 1) return;
                onMoveCameraLookCue(
                  act.cueId,
                  getNormFromTrackEl(e.currentTarget, e.clientX)
                );
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                dragActionRef.current = null;
              }}
              className="flex-1 min-h-[36px] bg-[#D1E2CE]/65 dark:bg-[#0B1710] relative select-none touch-none"
            >
              {cues.map((cue) => {
                const isSel =
                  selectedClipOrKey?.kind === 'cameraLookCue' &&
                  selectedClipOrKey.cueId === cue.id;
                return (
                  <div
                    key={cue.id}
                    style={{ left: `${cue.time * 100}%` }}
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      e.stopPropagation();
                      onSelectTimelineTarget({ kind: 'cameraLookCue', cueId: cue.id });
                      onScrub(cue.time);
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      dragActionRef.current = {
                        mode: 'cue',
                        cueId: cue.id,
                        startX: e.clientX,
                      };
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onSelectTimelineTarget({ kind: 'cameraLookCue', cueId: cue.id });
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: { kind: 'cameraLookCue', cueId: cue.id },
                      });
                    }}
                    className={`absolute top-1.5 bottom-1.5 -translate-x-1/2 px-2 rounded-lg border-2 flex items-center gap-1 cursor-grab active:cursor-grabbing z-20 ${
                      isSel
                        ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                        : cue.kind === 'camera'
                        ? 'bg-[#0F2636] text-[#7DD3FC] border-[#38BDF8]'
                        : 'bg-[#2B210E] text-[#FDE68A] border-[#F3C454]'
                    }`}
                  >
                    {cue.kind === 'camera' ? <Camera size={10} /> : <Sun size={10} />}
                    <span className="text-[9px] font-black whitespace-nowrap">
                      {cue.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Full-Height Playhead Needle */}
            <div
              style={{ left: `${playhead * 100}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#F3C454] -translate-x-1/2 pointer-events-none z-30"
            >
              <div className="w-3 h-3 rounded-full bg-[#F3C454] border-2 border-[#171C18] -translate-x-[5px] -translate-y-0.5" />
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Lightweight Context Menu for Right-Click on Clips/Keyframes */}
      {contextMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setContextMenu(null)} />
          <div
            style={{
              top: Math.min(contextMenu.y, window.innerHeight - 170),
              left: Math.min(contextMenu.x, window.innerWidth - 160),
            }}
            className="fixed z-50 w-40 rounded-xl bg-[#15251B] border-2 border-[#365B43] shadow-xl py-1 text-xs font-bold text-[#DCE8DC]"
          >
            {(contextMenu.target.kind === 'motionClip' ||
              contextMenu.target.kind === 'keyframe') && (
              <button
                type="button"
                onClick={() => {
                  handleActionHoldPose(contextMenu.target);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Pin size={12} className="text-[#F3C454]" />
                <span>Toggle Hold Pose</span>
              </button>
            )}
            {(contextMenu.target.kind === 'motionClip' ||
              contextMenu.target.kind === 'audioClip') && (
              <button
                type="button"
                onClick={() => {
                  handleActionLoop(contextMenu.target);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Repeat size={12} className="text-[#2BB673]" />
                <span>Toggle Loop</span>
              </button>
            )}
            {contextMenu.target.kind === 'motionClip' && (
              <button
                type="button"
                onClick={() => {
                  handleActionSplit(contextMenu.target);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Scissors size={12} className="text-[#F3C454]" />
                <span>Split at Playhead</span>
              </button>
            )}
            {(contextMenu.target.kind === 'motionClip' ||
              contextMenu.target.kind === 'keyframe' ||
              contextMenu.target.kind === 'audioClip') && (
              <button
                type="button"
                onClick={() => {
                  handleActionDuplicate(contextMenu.target);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Copy size={12} />
                <span>Duplicate</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                handleActionDelete(contextMenu.target);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#3A161A] text-[#F2545B] flex items-center gap-2"
            >
              <Trash2 size={12} />
              <span>Delete</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
};
