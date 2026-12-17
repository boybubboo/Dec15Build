import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Copy,
  Eye,
  EyeOff,
  Flag,
  FlipHorizontal2,
  Hand,
  KeyRound,
  Layers,
  Lightbulb,
  Link2,
  Lock,
  Move,
  Music,
  Palette,
  Pin,
  Plus,
  Repeat,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Video,
  Zap,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import {
  getPhoneme,
  NEUTRAL_MOUTH,
  type MouthShape,
} from '../../three/animation/voiceDirector';
import type {
  CustomClipSlot,
  StoryAnimationLayer,
  StoryAttachJoint,
  StoryBeatMarker,
  StoryCameraItem,
  StoryCameraLookCue,
  StoryCollisionTriggerRule,
  StoryCurveInterpolation,
  StoryLightItem,
  StoryMaterialFinish,
  StoryMotionChainStep,
  StoryPropPhysicsSettings,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StoryHandGesturePresetId,
  StoryHandPose,
  StorySceneItem,
  StorySceneKeyframe,
  StorySceneState,
  StorySecondaryMotionSettings,
} from '../../types/maker';
import { useAudioLibrary } from '../../utils/audio/useAudioLibrary';
import { uid } from '../../utils/terrain';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { StoryAssetSquareViewer } from './StoryAssetSquareViewer';
import {
  clampNum,
  DEFAULT_HAND_POSE,
  EMPTY_PUPPET_JOINT_POSE,
  formatFrameTimecode,
  STORY_ATTACH_JOINTS,
  STORY_EXPRESSION_PRESETS,
  STORY_HAND_GESTURE_PRESETS,
  STORY_LOOK_PRESETS,
  STORY_PUPPET_PARTS,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryModifyContext,
  type StoryMotionPresetDef,
} from './storyHelpers';
import {
  getActiveTargetLayer,
  getNormalizedItemLayers,
  LAYER_MASK_OPTIONS,
} from './storyLayerCurveHelpers';

interface StoryRightPanelProps {
  store: MakerStore;
  sceneState: StorySceneState;
  selectedIds: string[];
  modifyContext: StoryModifyContext;
  activeCharacter: StorySceneItem | null;
  playhead: number;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onApplyBackdrop: (backdropId: string) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onUpdateLight: (id: string, patch: Partial<StoryLightItem>) => void;
  onUpdateCamera: (id: string, patch: Partial<StoryCameraItem>) => void;
  onSwitchToCamera: (id: string) => void;
  onMatchCameraToCurrentView: (camId: string) => void;
  onApplyMotionToCharacter: (preset: StoryMotionPresetDef, speed: number, mirror: boolean) => void;
  onAddMotionToChain: (step: StoryMotionChainStep) => void;
  onSelectPuppetPart: (part: StoryPuppetPartId) => void;
  onUpdatePuppetJoint: (
    itemId: string,
    part: StoryPuppetPartId,
    patch: Partial<StoryPuppetJointPose>,
    mirrorToOpposite?: boolean
  ) => void;
  onResetPuppetJoint: (itemId: string, part: StoryPuppetPartId) => void;
  onUpdateHandPose?: (
    charId: string,
    side: 'left' | 'right',
    pose: Partial<StoryHandPose>,
    mirrorOpposite?: boolean
  ) => void;
  onUpdateVisemeOverride: (visemeId: string, patch: Partial<MouthShape>) => void;
  onResetVisemeOverride: (visemeId: string) => void;
  onChangeVisemeStrength: (strength: number) => void;
  onSaveVisemeOverride: (visemeId: string) => void;
  onBakePropPhysics: (itemId: string) => void;
  onSmoothItemPath: (itemId: string, strength: number) => void;
  onUpdateMotionStep: (
    itemId: string,
    stepId: string,
    patch: Partial<StoryMotionChainStep>
  ) => void;
  onSplitMotionStep: (itemId: string, stepId: string, splitTimeNorm: number) => void;
  onDuplicateMotionStep: (itemId: string, stepId: string) => void;
  onDeleteMotionStep: (itemId: string, stepId: string) => void;
  onUpdateKeyframe: (
    itemId: string,
    kfId: string,
    patch: Partial<StorySceneKeyframe>
  ) => void;
  onJumpToTime: (t: number) => void;
  onDuplicateKeyframe: (itemId: string, kfId: string) => void;
  onDeleteKeyframe: (itemId: string, kfId: string) => void;
  onUpdateCameraLookCue: (cueId: string, patch: Partial<StoryCameraLookCue>) => void;
  onDeleteCameraLookCue: (cueId: string) => void;
  onUpdateBeat: (beatId: string, patch: Partial<StoryBeatMarker>) => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onDeleteBeat: (beatId: string) => void;
  onUpdateAnimLayer: (
    itemId: string,
    layerId: string,
    patch: Partial<StoryAnimationLayer>
  ) => void;
  onSelectAnimLayer: (itemId: string, layerId: string) => void;
}

const MOTION_SLOTS: { slot: CustomClipSlot; label: string }[] = [
  { slot: 'idle', label: 'Idle' },
  { slot: 'walk', label: 'Walk' },
  { slot: 'run', label: 'Run' },
  { slot: 'jump', label: 'Jump' },
  { slot: 'wave', label: 'Wave' },
  { slot: 'talk', label: 'Talk' },
  { slot: 'attack', label: 'Action' },
  { slot: 'dance', label: 'Dance' },
  { slot: 'sit', label: 'Sit' },
];

const TEXTURE_FINISHES: { id: StoryMaterialFinish; label: string }[] = [
  { id: 'default', label: 'Original Surface' },
  { id: 'matteClay', label: 'Matte Clay' },
  { id: 'brushedMetal', label: 'Brushed Metal' },
  { id: 'warmWood', label: 'Warm Wood' },
  { id: 'stone', label: 'Carved Stone' },
];

const SliderNumericPair: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (next: number) => void;
}> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
      <span className="text-slate-700 dark:text-[#DCE8DC] truncate">{label}</span>
      <div className="flex items-center gap-0.5 shrink-0">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={Number(value.toFixed(2))}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) onChange(clampNum(parsed, min, max));
          }}
          className="w-16 px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-right font-mono tabular-nums text-[11px] text-[#8B5E00] dark:text-[#F3C454] focus:outline-none focus:border-[#F3C454]"
        />
        {unit && <span className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">{unit}</span>}
      </div>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={clampNum(value, min, max)}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#F3C454] cursor-pointer"
    />
  </div>
);

const Vec3Inputs: React.FC<{
  label: string;
  value: [number, number, number];
  step?: number;
  min?: number;
  max?: number;
  onSnapToGround?: () => void;
  onChange: (next: [number, number, number]) => void;
}> = ({ label, value, step = 0.1, min, max, onSnapToGround, onChange }) => {
  const axes = ['X', 'Y', 'Z'] as const;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          {label}
        </span>
        {onSnapToGround && (
          <button
            type="button"
            onClick={onSnapToGround}
            className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#15251B] text-[#F3C454] border border-[#365B43] hover:bg-[#1E3527]"
          >
            Snap to Ground
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {axes.map((axis, idx) => (
          <label
            key={axis}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43]"
          >
            <span className="text-[10px] font-black text-[#D99B26] dark:text-[#F3C454]">
              {axis}
            </span>
            <input
              type="number"
              step={step}
              min={min}
              max={max}
              value={Number(value[idx].toFixed(2))}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                const next: [number, number, number] = [value[0], value[1], value[2]];
                const clamped =
                  min !== undefined && max !== undefined
                    ? clampNum(parsed, min, max)
                    : parsed;
                next[idx] = clamped;
                onChange(next);
              }}
              className="w-full min-w-0 bg-transparent text-[11px] font-mono tabular-nums font-bold focus:outline-none text-right"
            />
          </label>
        ))}
      </div>
    </div>
  );
};

export const StoryRightPanel: React.FC<StoryRightPanelProps> = ({
  store,
  sceneState,
  selectedIds,
  modifyContext,
  activeCharacter,
  playhead,
  onAddAssetToScene,
  onApplyBackdrop,
  onUpdateSceneItem,
  onUpdateLight,
  onUpdateCamera,
  onSwitchToCamera,
  onMatchCameraToCurrentView,
  onApplyMotionToCharacter,
  onAddMotionToChain,
  onSelectPuppetPart,
  onUpdatePuppetJoint,
  onResetPuppetJoint,
  onUpdateHandPose,
  onUpdateVisemeOverride,
  onResetVisemeOverride,
  onChangeVisemeStrength,
  onSaveVisemeOverride,
  onBakePropPhysics,
  onSmoothItemPath,
  onUpdateMotionStep,
  onSplitMotionStep,
  onDuplicateMotionStep,
  onDeleteMotionStep,
  onUpdateKeyframe,
  onJumpToTime,
  onDuplicateKeyframe,
  onDeleteKeyframe,
  onUpdateCameraLookCue,
  onDeleteCameraLookCue,
  onUpdateBeat,
  onJumpToBeat,
  onDeleteBeat,
  onUpdateAnimLayer,
  onSelectAnimLayer,
}) => {
  const { clips: audioClips } = useAudioLibrary();
  const [presetSpeed, setPresetSpeed] = useState(1.0);
  const [presetBlendIn, setPresetBlendIn] = useState(0.2);
  const [presetBlendOut, setPresetBlendOut] = useState(0.2);
  const [presetMirror, setPresetMirror] = useState(false);
  const [presetLoop, setPresetLoop] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [smoothStrength, setSmoothStrength] = useState(
    sceneState.smoothPathStrength ?? 0.35
  );
  const [newRuleTargetId, setNewRuleTargetId] = useState('');
  const [newRuleActionKind, setNewRuleActionKind] = useState<'motion' | 'expression' | 'sound'>('expression');
  const [newRuleMotionSlot, setNewRuleMotionSlot] = useState<CustomClipSlot>('jump');
  const [newRuleExpressionId, setNewRuleExpressionId] = useState('surprised');
  const [newRuleAudioId, setNewRuleAudioId] = useState('');

  const selectedMotionPresetId =
    modifyContext?.kind === 'motionPreset' ? modifyContext.preset.id : null;
  useEffect(() => {
    if (modifyContext?.kind === 'motionPreset') {
      setPresetSpeed(modifyContext.preset.defaultSpeed);
      setPresetBlendIn(0.2);
      setPresetBlendOut(0.2);
      setPresetMirror(false);
      setPresetLoop(true);
    }
  }, [selectedMotionPresetId]);

  const resolvedContext = useMemo((): StoryModifyContext => {
    if (modifyContext) return modifyContext;
    const primaryId = selectedIds[0];
    if (!primaryId) return null;
    if (sceneState.items.some((i) => i.id === primaryId)) {
      return { kind: 'sceneItem', itemId: primaryId };
    }
    if (sceneState.lights.some((l) => l.id === primaryId)) {
      return { kind: 'light', lightId: primaryId };
    }
    if (sceneState.cameras.some((c) => c.id === primaryId)) {
      return { kind: 'camera', cameraId: primaryId };
    }
    return null;
  }, [modifyContext, selectedIds, sceneState.items, sceneState.lights, sceneState.cameras]);

  const sceneItem =
    resolvedContext?.kind === 'sceneItem'
      ? sceneState.items.find((i) => i.id === resolvedContext.itemId) ?? null
      : null;

  const sceneLight =
    resolvedContext?.kind === 'light'
      ? sceneState.lights.find((l) => l.id === resolvedContext.lightId) ?? null
      : null;

  const sceneCamera =
    resolvedContext?.kind === 'camera'
      ? sceneState.cameras.find((c) => c.id === resolvedContext.cameraId) ?? null
      : null;

  const characters = useMemo(
    () => sceneState.items.filter((i) => i.kind === 'character'),
    [sceneState.items]
  );

  const nonAudioTargets = useMemo(
    () => sceneState.items.filter((i) => i.kind !== 'audio'),
    [sceneState.items]
  );

  const previewTargetForMotion = useMemo<StoryAssetPreviewTarget>(() => {
    if (activeCharacter?.actorTarget) {
      return {
        kind: 'character',
        id: `motion_preview_${activeCharacter.id}`,
        name: activeCharacter.name,
        subtitle: 'Active Character',
        actorTarget: activeCharacter.actorTarget,
      };
    }
    return {
      kind: 'character',
      id: 'motion_preview_mannequin',
      name: 'Neutral Mannequin',
      subtitle: 'Studio Preview Rig',
      actorTarget: {
        kind: 'standardHumanoid',
        category: 'hero',
        label: 'Standard Humanoid',
      },
    };
  }, [activeCharacter]);

  const contextHeaderLabel = useMemo(() => {
    if (!resolvedContext) return { name: 'Nothing Selected', type: 'Ready' };
    switch (resolvedContext.kind) {
      case 'sceneItem':
        return {
          name: sceneItem?.name ?? 'Scene Item',
          type:
            sceneItem?.kind === 'character'
              ? 'Character'
              : sceneItem?.kind === 'audio'
              ? 'Audio'
              : 'Prop',
        };
      case 'light':
        return { name: sceneLight?.name ?? 'Light', type: 'Light' };
      case 'camera':
        return { name: sceneCamera?.name ?? 'Camera', type: 'Camera' };
      case 'asset':
        return { name: resolvedContext.asset.name, type: 'Asset Preview' };
      case 'motionPreset':
        return { name: resolvedContext.preset.label, type: 'Motion Clip' };
      case 'viseme': {
        const vDef = STORY_VISEME_CHART.find((v) => v.id === resolvedContext.visemeId);
        return { name: vDef?.label ?? 'Mouth Shape', type: 'Viseme' };
      }
      case 'puppetPart': {
        const pDef = STORY_PUPPET_PARTS.find((p) => p.id === resolvedContext.part);
        return { name: pDef?.label ?? 'Joint', type: 'Puppet Rig' };
      }
      case 'motionClip': {
        const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
        const step = item?.motionChain?.find((s) => s.id === resolvedContext.stepId);
        return { name: step?.label ?? 'Motion Clip', type: 'Timeline Clip' };
      }
      case 'keyframe': {
        const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
        return { name: item?.name ?? 'Keyframe', type: 'Keyframe' };
      }
      case 'cameraLookCue': {
        const cue = (sceneState.cameraLookCues ?? []).find((c) => c.id === resolvedContext.cueId);
        return { name: cue?.label ?? 'Cue Marker', type: cue?.kind === 'look' ? 'Look Cue' : 'Cam Cut' };
      }
      case 'beat': {
        const beat = (sceneState.beats ?? []).find((b) => b.id === resolvedContext.beatId);
        return { name: beat?.name ?? 'Story Beat', type: 'Story Beat' };
      }
      case 'animLayer': {
        const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
        const layer = item
          ? getNormalizedItemLayers(item).find((l) => l.id === resolvedContext.layerId)
          : undefined;
        return { name: layer?.name ?? 'Layer', type: 'Anim Layer' };
      }
    }
  }, [resolvedContext, sceneItem, sceneLight, sceneCamera, sceneState.items, sceneState.cameraLookCues, sceneState.beats]);

  // Viseme current merged shape
  const visemeDef =
    resolvedContext?.kind === 'viseme'
      ? STORY_VISEME_CHART.find((v) => v.id === resolvedContext.visemeId) ??
        STORY_VISEME_CHART[0]
      : null;

  const activeVisemeShape = useMemo<MouthShape>(() => {
    if (!visemeDef) return { ...NEUTRAL_MOUTH };
    const base = getPhoneme(visemeDef.phonemeId).shape;
    const override = sceneState.customVisemeOverrides?.[visemeDef.id] ?? {};
    return { ...NEUTRAL_MOUTH, ...base, ...override };
  }, [visemeDef, sceneState.customVisemeOverrides]);

  return (
    <aside
      aria-label="MODIFY Inspector Panel"
      className={`w-full lg:w-80 xl:w-[340px] shrink-0 min-h-0 flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      {/* Clean Contextual MODIFY Header */}
      <div className="px-3.5 py-2.5 border-b-2 border-[#365B43] bg-[#C8DEC4]/85 dark:bg-[#0D1A12] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-900 dark:text-[#F3C454]">
            <SlidersHorizontal size={12} />
            <span>MODIFY · {contextHeaderLabel.type}</span>
          </div>
          <div className="text-xs font-extrabold truncate text-slate-900 dark:text-white mt-0.5">
            {contextHeaderLabel.name}
          </div>
        </div>
        {selectedIds.length > 1 && resolvedContext?.kind === 'sceneItem' && (
          <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3] shrink-0">
            {selectedIds.length} selected
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3 space-y-3">
        {!resolvedContext && (
          <div className="p-3.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs text-slate-700 dark:text-[#9CB0A3] leading-relaxed">
            Select any item in <span className="font-bold text-slate-900 dark:text-white">SCENE</span>,{' '}
            <span className="font-bold text-slate-900 dark:text-white">ASSETS</span>,{' '}
            <span className="font-bold text-slate-900 dark:text-white">ANIMATE</span>, or click directly inside the 3D viewport to edit its controls here.
          </div>
        )}

        {/* 1. SCENE ITEM (Character / Prop / Audio) */}
        {resolvedContext?.kind === 'sceneItem' && sceneItem && (
          <div className="space-y-3">
            {/* Name + Eye + Lock */}
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={sceneItem.name}
                  onChange={(e) => onUpdateSceneItem(sceneItem.id, { name: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none py-0.5"
                />
                <button
                  type="button"
                  onClick={() => onUpdateSceneItem(sceneItem.id, { visible: !sceneItem.visible })}
                  title={sceneItem.visible ? 'Hide' : 'Show'}
                  className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454]"
                >
                  {sceneItem.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSceneItem(sceneItem.id, { locked: !sceneItem.locked })}
                  title={sceneItem.locked ? 'Unlock' : 'Lock'}
                  className={`p-1.5 rounded-lg border border-[#365B43] ${
                    sceneItem.locked
                      ? 'bg-[#3C2C0E] text-[#F3C454]'
                      : 'bg-[#15251B] text-[#9CB0A3]'
                  }`}
                >
                  {sceneItem.locked ? <Lock size={12} /> : <Unlock size={12} />}
                </button>
              </div>

              {sceneItem.kind !== 'audio' && (
                <div className="space-y-2.5">
                  <Vec3Inputs
                    label="Position"
                    value={sceneItem.position}
                    step={0.1}
                    onSnapToGround={() =>
                      onUpdateSceneItem(sceneItem.id, {
                        position: [sceneItem.position[0], 0, sceneItem.position[2]],
                      })
                    }
                    onChange={(position) => onUpdateSceneItem(sceneItem.id, { position })}
                  />
                  <Vec3Inputs
                    label="Rotation (Deg)"
                    value={sceneItem.rotationDeg}
                    step={5}
                    onChange={(rotationDeg) => onUpdateSceneItem(sceneItem.id, { rotationDeg })}
                  />
                  <Vec3Inputs
                    label="Scale"
                    value={sceneItem.scale}
                    step={0.05}
                    min={0.05}
                    max={10}
                    onChange={(scale) => onUpdateSceneItem(sceneItem.id, { scale })}
                  />
                </div>
              )}
            </div>

            {/* Prop Parenting ("Attach To") + Material Overrides */}
            {sceneItem.kind === 'object' && (
              <>
                <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    <Link2 size={12} />
                    <span>Attach To Parent</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-1 text-[10px] font-bold">
                      <span className="text-slate-600 dark:text-[#9CB0A3]">Target Character</span>
                      <select
                        value={sceneItem.parentItemId ?? ''}
                        onChange={(e) => {
                          const nextParent = e.target.value || null;
                          onUpdateSceneItem(sceneItem.id, {
                            parentItemId: nextParent,
                            attachJoint: nextParent ? sceneItem.attachJoint ?? 'rightHand' : undefined,
                            position: nextParent ? [0, 0, 0] : sceneItem.position,
                          });
                        }}
                        className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                      >
                        <option value="">World Root</option>
                        {characters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-[10px] font-bold">
                      <span className="text-slate-600 dark:text-[#9CB0A3]">Bone / Joint</span>
                      <select
                        disabled={!sceneItem.parentItemId}
                        value={sceneItem.attachJoint ?? 'rightHand'}
                        onChange={(e) =>
                          onUpdateSceneItem(sceneItem.id, {
                            attachJoint: e.target.value as StoryAttachJoint,
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none disabled:opacity-45"
                      >
                        {STORY_ATTACH_JOINTS.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    <Palette size={12} />
                    <span>Material &amp; Surface</span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Tint Color
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={sceneItem.styleTint ?? '#F3C454'}
                        onChange={(e) =>
                          onUpdateSceneItem(sceneItem.id, { styleTint: e.target.value })
                        }
                        className="w-7 h-7 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                      />
                      <span className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-[#9CB0A3]">
                        {(sceneItem.styleTint ?? 'Default').toUpperCase()}
                      </span>
                      {sceneItem.styleTint && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSceneItem(sceneItem.id, { styleTint: undefined })
                          }
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[#9CB0A3] hover:text-white"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <SliderNumericPair
                    label="Roughness / Matte"
                    value={sceneItem.roughness ?? 0.65}
                    min={0.05}
                    max={1}
                    step={0.05}
                    onChange={(roughness) => onUpdateSceneItem(sceneItem.id, { roughness })}
                  />

                  <label className="block space-y-1 text-[10px] font-bold">
                    <span className="text-slate-600 dark:text-[#9CB0A3]">Texture Finish</span>
                    <select
                      value={sceneItem.textureStyle ?? 'default'}
                      onChange={(e) =>
                        onUpdateSceneItem(sceneItem.id, {
                          textureStyle: e.target.value as StoryMaterialFinish,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                    >
                      {TEXTURE_FINISHES.map((tex) => (
                        <option key={tex.id} value={tex.id}>
                          {tex.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Prop Physics (Static vs Dynamic + Bake to Keyframes) */}
                {(() => {
                  const phys: StoryPropPhysicsSettings = sceneItem.propPhysics ?? {
                    mode: 'static',
                    gravityScale: 1.0,
                    bounciness: 0.42,
                    friction: 0.55,
                  };
                  const isDynamic = phys.mode === 'dynamic';
                  const updatePhys = (patch: Partial<StoryPropPhysicsSettings>) =>
                    onUpdateSceneItem(sceneItem.id, { propPhysics: { ...phys, ...patch } });
                  return (
                    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                          <Zap size={12} />
                          <span>Prop Physics</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => updatePhys({ mode: 'static' })}
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                              !isDynamic ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                            }`}
                          >
                            Static
                          </button>
                          <button
                            type="button"
                            onClick={() => updatePhys({ mode: 'dynamic' })}
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                              isDynamic ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                            }`}
                          >
                            Dynamic
                          </button>
                        </div>
                      </div>

                      {isDynamic && (
                        <div className="space-y-2">
                          <SliderNumericPair
                            label="Gravity Scale"
                            value={phys.gravityScale}
                            min={0.1}
                            max={3}
                            step={0.05}
                            unit="x"
                            onChange={(gravityScale) => updatePhys({ gravityScale })}
                          />
                          <SliderNumericPair
                            label="Bounciness"
                            value={phys.bounciness}
                            min={0}
                            max={0.92}
                            step={0.02}
                            onChange={(bounciness) => updatePhys({ bounciness })}
                          />
                          <SliderNumericPair
                            label="Friction"
                            value={phys.friction}
                            min={0}
                            max={1}
                            step={0.05}
                            onChange={(friction) => updatePhys({ friction })}
                          />
                          <button
                            type="button"
                            onClick={() => onBakePropPhysics(sceneItem.id)}
                            className={`w-full py-1.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                          >
                            <Sparkles size={12} />
                            <span>Bake to Keyframes</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}

            {/* Character Motion & Appearance */}
            {sceneItem.kind === 'character' && (
              <>
                <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[10px] font-bold">
                      <span className="text-slate-600 dark:text-[#9CB0A3]">Active Motion</span>
                      <select
                        value={sceneItem.animSlot}
                        onChange={(e) =>
                          onUpdateSceneItem(sceneItem.id, {
                            animSlot: e.target.value as CustomClipSlot,
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                      >
                        {MOTION_SLOTS.map((m) => (
                          <option key={m.slot} value={m.slot}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1 text-[10px] font-bold">
                      <span className="text-slate-600 dark:text-[#9CB0A3]">Expression</span>
                      <select
                        value={sceneItem.expressionId ?? 'neutral'}
                        onChange={(e) =>
                          onUpdateSceneItem(sceneItem.id, { expressionId: e.target.value })
                        }
                        className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                      >
                        {STORY_EXPRESSION_PRESETS.map((exp) => (
                          <option key={exp.id} value={exp.id}>
                            {exp.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <SliderNumericPair
                    label="Playback Speed"
                    value={sceneItem.animSpeed}
                    min={0.25}
                    max={2.5}
                    step={0.05}
                    unit="x"
                    onChange={(animSpeed) => onUpdateSceneItem(sceneItem.id, { animSpeed })}
                  />

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSceneItem(sceneItem.id, { animMirror: !sceneItem.animMirror })
                      }
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                        sceneItem.animMirror ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      <FlipHorizontal2 size={12} />
                      <span>Mirror L/R</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectPuppetPart('head')}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    >
                      <Move size={12} />
                      <span>Pose Rig</span>
                    </button>
                  </div>
                </div>

                {/* Balance & Grounding Assist */}
                <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    Balance &amp; Grounding
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSceneItem(sceneItem.id, {
                          keepFeetPlanted: !(sceneItem.keepFeetPlanted ?? true),
                        })
                      }
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        sceneItem.keepFeetPlanted !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                      }`}
                    >
                      Keep Feet Planted: {sceneItem.keepFeetPlanted !== false ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSceneItem(sceneItem.id, {
                          autoBalance: !(sceneItem.autoBalance ?? true),
                        })
                      }
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        sceneItem.autoBalance !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                      }`}
                    >
                      Auto-Balance: {sceneItem.autoBalance !== false ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Secondary Motion / Follow-Through (Characters & Props) */}
            {sceneItem.kind !== 'audio' && (() => {
              const sec: StorySecondaryMotionSettings = sceneItem.secondaryMotion ?? {
                enabled: false,
                bounciness: 0.45,
                damping: 0.55,
                drag: 0.35,
              };
              const updateSec = (patch: Partial<StorySecondaryMotionSettings>) =>
                onUpdateSceneItem(sceneItem.id, { secondaryMotion: { ...sec, ...patch } });
              return (
                <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                      Follow-Through
                    </span>
                    <button
                      type="button"
                      onClick={() => updateSec({ enabled: !sec.enabled })}
                      className={`px-2.5 py-0.5 rounded text-[10px] font-black ${EMBOSSED_TAB_BASE} ${
                        sec.enabled ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      {sec.enabled ? 'Enabled' : 'Off'}
                    </button>
                  </div>
                  {sec.enabled && (
                    <div className="space-y-2 pt-0.5">
                      <SliderNumericPair
                        label="Bounciness"
                        value={sec.bounciness}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(bounciness) => updateSec({ bounciness })}
                      />
                      <SliderNumericPair
                        label="Damping"
                        value={sec.damping}
                        min={0.05}
                        max={1}
                        step={0.05}
                        onChange={(damping) => updateSec({ damping })}
                      />
                      <SliderNumericPair
                        label="Drag"
                        value={sec.drag}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(drag) => updateSec({ drag })}
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Path Smoothing (when recorded/multiple keyframes exist) */}
            {sceneItem.kind !== 'audio' && sceneItem.keyframes.length >= 3 && (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                  Motion Path Smooth
                </div>
                <SliderNumericPair
                  label="Smooth Path Strength"
                  value={smoothStrength}
                  min={0.05}
                  max={1}
                  step={0.05}
                  onChange={setSmoothStrength}
                />
                <button
                  type="button"
                  onClick={() => onSmoothItemPath(sceneItem.id, smoothStrength)}
                  className={`w-full py-1.5 rounded-lg text-[11px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Sparkles size={11} className="text-[#F3C454]" />
                  <span>Smooth Recorded Keyframes ({sceneItem.keyframes.length})</span>
                </button>
              </div>
            )}

            {/* Collision Trigger Builder (Slapstick / Reaction Rule) */}
            {sceneItem.kind !== 'audio' && nonAudioTargets.length > 1 && (() => {
              const otherTargets = nonAudioTargets.filter((t) => t.id !== sceneItem.id);
              const resolvedTargetId =
                newRuleTargetId && otherTargets.some((t) => t.id === newRuleTargetId)
                  ? newRuleTargetId
                  : otherTargets[0]?.id ?? '';
              const existingRules = sceneItem.collisionRules ?? [];
              return (
                <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    Collision Trigger
                  </div>
                  <div className="space-y-1.5 text-[10px] font-bold">
                    <div className="flex items-center gap-1">
                      <span className="text-slate-600 dark:text-[#9CB0A3] shrink-0">When touches</span>
                      <select
                        value={resolvedTargetId}
                        onChange={(e) => setNewRuleTargetId(e.target.value)}
                        className="flex-1 min-w-0 px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                      >
                        {otherTargets.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={newRuleActionKind}
                        onChange={(e) =>
                          setNewRuleActionKind(e.target.value as 'motion' | 'expression' | 'sound')
                        }
                        className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                      >
                        <option value="expression">Expression</option>
                        <option value="motion">Motion Clip</option>
                        <option value="sound">Sound FX</option>
                      </select>
                      {newRuleActionKind === 'motion' && (
                        <select
                          value={newRuleMotionSlot}
                          onChange={(e) => setNewRuleMotionSlot(e.target.value as CustomClipSlot)}
                          className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                        >
                          {MOTION_SLOTS.map((m) => (
                            <option key={m.slot} value={m.slot}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {newRuleActionKind === 'expression' && (
                        <select
                          value={newRuleExpressionId}
                          onChange={(e) => setNewRuleExpressionId(e.target.value)}
                          className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                        >
                          {STORY_EXPRESSION_PRESETS.map((ex) => (
                            <option key={ex.id} value={ex.id}>
                              {ex.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {newRuleActionKind === 'sound' && (
                        <select
                          value={newRuleAudioId || audioClips[0]?.id || ''}
                          onChange={(e) => setNewRuleAudioId(e.target.value)}
                          className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                        >
                          {audioClips.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!resolvedTargetId}
                      onClick={() => {
                        const newRule: StoryCollisionTriggerRule = {
                          id: `col_${uid()}`,
                          sourceItemId: sceneItem.id,
                          targetItemId: resolvedTargetId,
                          actionKind: newRuleActionKind,
                          motionSlot: newRuleActionKind === 'motion' ? newRuleMotionSlot : undefined,
                          expressionId:
                            newRuleActionKind === 'expression' ? newRuleExpressionId : undefined,
                          audioClipId:
                            newRuleActionKind === 'sound'
                              ? newRuleAudioId || audioClips[0]?.id
                              : undefined,
                        };
                        onUpdateSceneItem(sceneItem.id, {
                          collisionRules: [...existingRules, newRule],
                        });
                      }}
                      className={`w-full py-1 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                    >
                      <Plus size={11} />
                      <span>Add Collision Trigger</span>
                    </button>
                  </div>

                  {existingRules.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-[#365B43]/60">
                      {existingRules.map((rule) => {
                        const tName =
                          nonAudioTargets.find((t) => t.id === rule.targetItemId)?.name ?? 'Target';
                        const actLabel =
                          rule.actionKind === 'motion'
                            ? `Motion: ${rule.motionSlot}`
                            : rule.actionKind === 'expression'
                            ? `Face: ${rule.expressionId}`
                            : `Sound`;
                        return (
                          <div
                            key={rule.id}
                            className="px-2 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] flex items-center justify-between gap-1 text-[10px] font-bold"
                          >
                            <span className="truncate">
                              Touch {tName} → {actLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSceneItem(sceneItem.id, {
                                  collisionRules: existingRules.filter((r) => r.id !== rule.id),
                                })
                              }
                              className="p-0.5 hover:text-[#F2545B] shrink-0"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Audio Item */}
            {sceneItem.kind === 'audio' && (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                  <Music size={12} />
                  <span>Audio Clip Timing</span>
                </div>
                <SliderNumericPair
                  label="Start Time"
                  value={sceneItem.clipStart * sceneState.duration}
                  min={0}
                  max={Math.max(0.5, sceneState.duration * (1 - sceneItem.clipDuration))}
                  step={0.05}
                  unit="s"
                  onChange={(sec) =>
                    onUpdateSceneItem(sceneItem.id, {
                      clipStart: clampNum(
                        sec / Math.max(0.5, sceneState.duration),
                        0,
                        1 - sceneItem.clipDuration
                      ),
                    })
                  }
                />
                <SliderNumericPair
                  label="Clip Duration"
                  value={sceneItem.clipDuration * sceneState.duration}
                  min={0.2}
                  max={sceneState.duration * (1 - sceneItem.clipStart)}
                  step={0.05}
                  unit="s"
                  onChange={(sec) =>
                    onUpdateSceneItem(sceneItem.id, {
                      clipDuration: clampNum(
                        sec / Math.max(0.5, sceneState.duration),
                        0.04,
                        1 - sceneItem.clipStart
                      ),
                    })
                  }
                />
                <SliderNumericPair
                  label="Trim Start Offset"
                  value={Math.round((sceneItem.clipTrimStart ?? 0) * 100)}
                  min={0}
                  max={85}
                  step={1}
                  unit="%"
                  onChange={(pct) =>
                    onUpdateSceneItem(sceneItem.id, { clipTrimStart: pct / 100 })
                  }
                />
                <SliderNumericPair
                  label="Clip Volume"
                  value={Math.round(sceneItem.volume * 100)}
                  min={0}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => onUpdateSceneItem(sceneItem.id, { volume: v / 100 })}
                />
                <button
                  type="button"
                  onClick={() => onUpdateSceneItem(sceneItem.id, { loop: !sceneItem.loop })}
                  className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    sceneItem.loop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  <Repeat size={11} />
                  <span>Loop Audio: {sceneItem.loop ? 'On' : 'Off'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* 2. MOTION PRESET PREVIEW (Dedicated Square 3D Preview in Top Third + Controls) */}
        {resolvedContext?.kind === 'motionPreset' && (
          <div className="space-y-3">
            <StoryAssetSquareViewer
              asset={previewTargetForMotion}
              project={store.currentProject}
              currentLevel={store.currentLevel}
              customAssets={store.customAssets}
              onAddAssetToScene={onAddAssetToScene}
              forcedSlot={resolvedContext.preset.slot}
              forcedSpeed={presetSpeed}
              forcedMirror={presetMirror}
              hideInlineControls
              hideHeader
            />

            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {resolvedContext.preset.label}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-[#9CB0A3]">
                  {resolvedContext.preset.category} · {resolvedContext.preset.summary}
                </div>
              </div>

              <SliderNumericPair
                label="Speed"
                value={presetSpeed}
                min={0.25}
                max={2.5}
                step={0.05}
                unit="x"
                onChange={setPresetSpeed}
              />

              <SliderNumericPair
                label="Blend In"
                value={presetBlendIn}
                min={0}
                max={1}
                step={0.05}
                unit="s"
                onChange={setPresetBlendIn}
              />

              <SliderNumericPair
                label="Blend Out"
                value={presetBlendOut}
                min={0}
                max={1}
                step={0.05}
                unit="s"
                onChange={setPresetBlendOut}
              />

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPresetMirror((m) => !m)}
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    presetMirror ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                  }`}
                >
                  <FlipHorizontal2 size={12} />
                  <span>Mirror L/R</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPresetLoop((l) => !l)}
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    presetLoop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  <span>Loop: {presetLoop ? 'On' : 'Off'}</span>
                </button>
              </div>

              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onAddMotionToChain({
                      id: `chain_${uid()}`,
                      presetId: resolvedContext.preset.id,
                      label: resolvedContext.preset.label,
                      slot: resolvedContext.preset.slot,
                      speed: presetSpeed,
                      blendIn: presetBlendIn,
                      blendOut: presetBlendOut,
                      mirror: presetMirror,
                      loop: presetLoop,
                    })
                  }
                  className={`w-full py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  <Plus size={13} />
                  <span>Add to Motion Chain</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyMotionToCharacter(resolvedContext.preset, presetSpeed, presetMirror)
                  }
                  className={`w-full py-1.5 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  Set as Active Character Motion
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. ASSET PREVIEW */}
        {resolvedContext?.kind === 'asset' && (() => {
          const previewAsset = resolvedContext.asset;
          return (
            <div className="space-y-3">
              <StoryAssetSquareViewer
                asset={previewAsset}
                project={store.currentProject}
                currentLevel={store.currentLevel}
                customAssets={store.customAssets}
                onAddAssetToScene={onAddAssetToScene}
              />
              {previewAsset.kind === 'backdrop' ? (
                <button
                  type="button"
                  onClick={() => onApplyBackdrop(previewAsset.backdropId)}
                  className={`w-full py-2 rounded-xl text-xs font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  Apply Backdrop to Stage
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAddAssetToScene(previewAsset)}
                  className={`w-full py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  <Plus size={13} />
                  <span>Add to Scene</span>
                </button>
              )}
            </div>
          );
        })()}

        {/* 4. VISEME / SPEECH MOUTH MANIPULATOR */}
        {resolvedContext?.kind === 'viseme' && visemeDef && (
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {visemeDef.label}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-[#9CB0A3]">
                  {visemeDef.examples} · {activeCharacter?.name ?? 'Active Character'}
                </div>
              </div>
              <Sparkles size={14} className="text-[#F3C454] shrink-0" />
            </div>

            <SliderNumericPair
              label="Jaw Open"
              value={activeVisemeShape.openAh}
              min={0}
              max={1.4}
              step={0.02}
              onChange={(openAh) => onUpdateVisemeOverride(visemeDef.id, { openAh })}
            />

            <SliderNumericPair
              label="Lip Width (Pucker / Wide)"
              value={
                activeVisemeShape.wideEe > 0.04
                  ? activeVisemeShape.wideEe
                  : -activeVisemeShape.roundOo
              }
              min={-1.2}
              max={1.2}
              step={0.02}
              onChange={(val) =>
                onUpdateVisemeOverride(
                  visemeDef.id,
                  val >= 0
                    ? { wideEe: val, roundOo: 0 }
                    : { wideEe: 0, roundOo: Math.abs(val) }
                )
              }
            />

            <SliderNumericPair
              label="Upper Lip Raise"
              value={activeVisemeShape.upperLipRaise ?? 0}
              min={-1}
              max={1}
              step={0.02}
              onChange={(upperLipRaise) =>
                onUpdateVisemeOverride(visemeDef.id, { upperLipRaise })
              }
            />

            <SliderNumericPair
              label="Lower Lip Pull / Tuck"
              value={activeVisemeShape.lowerLipRoll ?? 0}
              min={-1}
              max={1}
              step={0.02}
              onChange={(lowerLipRoll) =>
                onUpdateVisemeOverride(visemeDef.id, {
                  lowerLipRoll,
                  lowerLipRaise: -lowerLipRoll * 0.45,
                })
              }
            />

            <SliderNumericPair
              label="Corner Raise / Depress"
              value={
                activeVisemeShape.smile > 0.04
                  ? activeVisemeShape.smile
                  : activeVisemeShape.snarl < 0
                  ? activeVisemeShape.snarl
                  : 0
              }
              min={-1}
              max={1.2}
              step={0.02}
              onChange={(val) =>
                onUpdateVisemeOverride(
                  visemeDef.id,
                  val >= 0 ? { smile: val, snarl: 0 } : { smile: 0, snarl: val }
                )
              }
            />

            <SliderNumericPair
              label="Cheek Puff"
              value={activeVisemeShape.cheekPuff ?? 0}
              min={-0.35}
              max={1}
              step={0.02}
              onChange={(cheekPuff) =>
                onUpdateVisemeOverride(visemeDef.id, { cheekPuff })
              }
            />

            <div className="grid grid-cols-2 gap-2">
              <SliderNumericPair
                label="Tongue Out"
                value={activeVisemeShape.tongueOut ?? 0}
                min={-1}
                max={1}
                step={0.02}
                onChange={(tongueOut) =>
                  onUpdateVisemeOverride(visemeDef.id, { tongueOut })
                }
              />
              <SliderNumericPair
                label="Tongue Up"
                value={activeVisemeShape.tongueLift ?? 0}
                min={-1}
                max={1}
                step={0.02}
                onChange={(tongueLift) =>
                  onUpdateVisemeOverride(visemeDef.id, { tongueLift })
                }
              />
            </div>

            <div className="pt-1 border-t border-[#365B43]/60">
              <SliderNumericPair
                label="Overall Intensity / Strength"
                value={sceneState.visemeStrength ?? 1.0}
                min={0.15}
                max={1.5}
                step={0.05}
                unit="x"
                onChange={onChangeVisemeStrength}
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  onResetVisemeOverride(visemeDef.id);
                  setSavedNotice('Reset to default');
                  setTimeout(() => setSavedNotice(null), 1500);
                }}
                className={`py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <RotateCcw size={11} />
                <span>Reset Viseme</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveVisemeOverride(visemeDef.id);
                  setSavedNotice('Saved');
                  setTimeout(() => setSavedNotice(null), 1500);
                }}
                className={`py-1.5 rounded-xl text-[11px] font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
              >
                {savedNotice ?? 'Save Override'}
              </button>
            </div>
          </div>
        )}

        {/* 5. PUPPET PART / JOINT MANIPULATION */}
        {resolvedContext?.kind === 'puppetPart' && (() => {
          const targetChar =
            sceneState.items.find((i) => i.id === resolvedContext.itemId) ?? activeCharacter;
          const partDef =
            STORY_PUPPET_PARTS.find((p) => p.id === resolvedContext.part) ??
            STORY_PUPPET_PARTS[0];
          const activeLayer = targetChar ? getActiveTargetLayer(targetChar) : null;
          const jointPose: StoryPuppetJointPose =
            activeLayer?.puppetPose?.[partDef.id] ?? EMPTY_PUPPET_JOINT_POSE;
          const clamped = targetChar?.puppetClamp ?? true;
          const rxBounds = clamped ? partDef.limitsDeg.rx : ([-180, 180] as [number, number]);
          const ryBounds = clamped ? partDef.limitsDeg.ry : ([-180, 180] as [number, number]);
          const rzBounds = clamped ? partDef.limitsDeg.rz : ([-180, 180] as [number, number]);

          if (!targetChar) {
            return (
              <div className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs text-slate-600 dark:text-[#9CB0A3]">
                Add or select a character to pose its body joints.
              </div>
            );
          }

          return (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {partDef.label}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#9CB0A3]">
                    {targetChar.name} · {targetChar.puppetMode ?? 'FK'} Mode
                  </div>
                </div>
              </div>

              {/* Axis-by-Axis Rotation Controls */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  <span>Target Axis Rotation (Deg)</span>
                  <span className="font-mono text-slate-500">Individual Reset</span>
                </div>

                {/* X Axis */}
                <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-500 text-[10px] font-black border border-rose-500/40">
                        X
                      </span>
                      <span>Tilt / Pitch</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                        {jointPose.rxDeg}°
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePuppetJoint(targetChar.id, partDef.id, { rxDeg: 0 })
                        }
                        className="px-1.5 py-0.5 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
                        title="Reset X to 0°"
                      >
                        0°
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={rxBounds[0]}
                    max={rxBounds[1]}
                    step={1}
                    value={jointPose.rxDeg}
                    onChange={(e) =>
                      onUpdatePuppetJoint(targetChar.id, partDef.id, {
                        rxDeg: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                  />
                </div>

                {/* Y Axis */}
                <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-500 text-[10px] font-black border border-emerald-500/40">
                        Y
                      </span>
                      <span>Twist / Yaw</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                        {jointPose.ryDeg}°
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePuppetJoint(targetChar.id, partDef.id, { ryDeg: 0 })
                        }
                        className="px-1.5 py-0.5 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
                        title="Reset Y to 0°"
                      >
                        0°
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={ryBounds[0]}
                    max={ryBounds[1]}
                    step={1}
                    value={jointPose.ryDeg}
                    onChange={(e) =>
                      onUpdatePuppetJoint(targetChar.id, partDef.id, {
                        ryDeg: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                  />
                </div>

                {/* Z Axis */}
                <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-500 text-[10px] font-black border border-sky-500/40">
                        Z
                      </span>
                      <span>Roll / Lean</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                        {jointPose.rzDeg}°
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePuppetJoint(targetChar.id, partDef.id, { rzDeg: 0 })
                        }
                        className="px-1.5 py-0.5 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
                        title="Reset Z to 0°"
                      >
                        0°
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={rzBounds[0]}
                    max={rzBounds[1]}
                    step={1}
                    value={jointPose.rzDeg}
                    onChange={(e) =>
                      onUpdatePuppetJoint(targetChar.id, partDef.id, {
                        rzDeg: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                  />
                </div>
              </div>

              {/* Axis-by-Axis Position Offset Controls */}
              <div className="space-y-2 pt-1 border-t border-[#365B43]/60">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  <span>Position Offset</span>
                  <span className="font-mono text-[10px]">Meters</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <div className="bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-1.5 rounded-lg border border-[#365B43]/70 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="text-rose-500 font-black">X</span>
                      <span className="font-mono text-[10px]">
                        {jointPose.offsetX.toFixed(2)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.35}
                      max={0.35}
                      step={0.01}
                      value={jointPose.offsetX}
                      onChange={(e) =>
                        onUpdatePuppetJoint(targetChar.id, partDef.id, {
                          offsetX: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                    />
                  </div>

                  <div className="bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-1.5 rounded-lg border border-[#365B43]/70 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="text-emerald-500 font-black">Y</span>
                      <span className="font-mono text-[10px]">
                        {jointPose.offsetY.toFixed(2)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.35}
                      max={0.35}
                      step={0.01}
                      value={jointPose.offsetY}
                      onChange={(e) =>
                        onUpdatePuppetJoint(targetChar.id, partDef.id, {
                          offsetY: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                    />
                  </div>

                  <div className="bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-1.5 rounded-lg border border-[#365B43]/70 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="text-sky-500 font-black">Z</span>
                      <span className="font-mono text-[10px]">
                        {jointPose.offsetZ.toFixed(2)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.35}
                      max={0.35}
                      step={0.01}
                      value={jointPose.offsetZ}
                      onChange={(e) =>
                        onUpdatePuppetJoint(targetChar.id, partDef.id, {
                          offsetZ: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                    />
                  </div>
                </div>
              </div>

              {/* Hand & Finger Controls (Triggered when Left Hand or Right Hand is selected) */}
              {(partDef.id === 'leftHand' || partDef.id === 'rightHand') && (() => {
                const side = partDef.id === 'leftHand' ? 'left' : 'right';
                const handSource = activeLayer?.handPoses ?? targetChar.handPoses;
                const handPose: StoryHandPose =
                  (side === 'left' ? handSource?.left : handSource?.right) ??
                  DEFAULT_HAND_POSE;

                return (
                  <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-[#FFF5C8] inline-flex items-center gap-1.5">
                        <Hand size={12} className="text-[#D99B26] dark:text-[#F3C454]" />
                        <span>{side === 'left' ? 'Left' : 'Right'} Hand &amp; Fingers</span>
                      </span>
                      <span className="text-[10px] font-mono text-[#D99B26] dark:text-[#F3C454]">
                        {Math.round(handPose.fingerBend * 100)}% Curl
                      </span>
                    </div>

                    {/* Presets */}
                    <div className="grid grid-cols-3 gap-1">
                      {STORY_HAND_GESTURE_PRESETS.map((gp) => {
                        const active = handPose.preset === gp.id;
                        return (
                          <button
                            key={gp.id}
                            type="button"
                            onClick={() => {
                              if (onUpdateHandPose) {
                                onUpdateHandPose(targetChar.id, side, { ...gp.pose });
                              }
                            }}
                            className={`py-1 px-1 rounded-lg text-[10px] font-black truncate border transition-colors ${
                              active
                                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                                : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                            }`}
                          >
                            {gp.shortLabel}
                          </button>
                        );
                      })}
                    </div>

                    {/* Global Curl */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>Global Curl</span>
                        <span className="font-mono text-xs text-[#D99B26] dark:text-[#F3C454]">
                          {Math.round(handPose.fingerBend * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={handPose.fingerBend}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (onUpdateHandPose) {
                            onUpdateHandPose(targetChar.id, side, {
                              fingerBend: v,
                              thumbBend: v,
                              indexBend: v,
                              middleBend: v,
                              ringBend: v,
                              pinkyBend: v,
                              preset: undefined,
                            });
                          }
                        }}
                        className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                      />
                    </div>

                    {/* Individual Fingers */}
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {/* Thumb */}
                      <div className="p-1.5 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#15251B]/80 border border-[#365B43]/70 space-y-0.5">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span>Thumb</span>
                          <span className="font-mono text-[10px] text-[#D99B26] dark:text-[#F3C454]">
                            {Math.round(handPose.thumbBend * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={handPose.thumbBend}
                          onChange={(e) => {
                            if (onUpdateHandPose) {
                              onUpdateHandPose(targetChar.id, side, {
                                thumbBend: Number(e.target.value),
                                preset: undefined,
                              });
                            }
                          }}
                          className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                        />
                      </div>

                      {/* Index */}
                      <div className="p-1.5 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#15251B]/80 border border-[#365B43]/70 space-y-0.5">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span>Index</span>
                          <span className="font-mono text-[10px] text-[#D99B26] dark:text-[#F3C454]">
                            {Math.round(handPose.indexBend * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={handPose.indexBend}
                          onChange={(e) => {
                            if (onUpdateHandPose) {
                              onUpdateHandPose(targetChar.id, side, {
                                indexBend: Number(e.target.value),
                                preset: undefined,
                              });
                            }
                          }}
                          className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                        />
                      </div>

                      {/* Middle */}
                      <div className="p-1.5 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#15251B]/80 border border-[#365B43]/70 space-y-0.5">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span>Middle</span>
                          <span className="font-mono text-[10px] text-[#D99B26] dark:text-[#F3C454]">
                            {Math.round(handPose.middleBend * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={handPose.middleBend}
                          onChange={(e) => {
                            if (onUpdateHandPose) {
                              onUpdateHandPose(targetChar.id, side, {
                                middleBend: Number(e.target.value),
                                preset: undefined,
                              });
                            }
                          }}
                          className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                        />
                      </div>

                      {/* Pinky */}
                      <div className="p-1.5 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#15251B]/80 border border-[#365B43]/70 space-y-0.5">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span>Pinky</span>
                          <span className="font-mono text-[10px] text-[#D99B26] dark:text-[#F3C454]">
                            {Math.round(handPose.pinkyBend * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={handPose.pinkyBend}
                          onChange={(e) => {
                            if (onUpdateHandPose) {
                              onUpdateHandPose(targetChar.id, side, {
                                pinkyBend: Number(e.target.value),
                                preset: undefined,
                              });
                            }
                          }}
                          className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-1.5 pt-1 border-t border-[#365B43]/60">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSceneItem(targetChar.id, { puppetClamp: !clamped })
                  }
                  className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    clamped ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  Rotation Limits / Clamp: {clamped ? 'On' : 'Off'}
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!partDef.oppositeId}
                    onClick={() =>
                      onUpdatePuppetJoint(targetChar.id, partDef.id, jointPose, true)
                    }
                    className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <FlipHorizontal2 size={11} />
                    <span>Mirror Side</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onResetPuppetJoint(targetChar.id, partDef.id)}
                    className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <RotateCcw size={11} />
                    <span>Reset Joint</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSceneItem(targetChar.id, {
                        keepFeetPlanted: !(targetChar.keepFeetPlanted ?? true),
                      })
                    }
                    className={`py-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      targetChar.keepFeetPlanted !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    Feet Planted: {targetChar.keepFeetPlanted !== false ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSceneItem(targetChar.id, {
                        autoBalance: !(targetChar.autoBalance ?? true),
                      })
                    }
                    className={`py-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      targetChar.autoBalance !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    Auto-Balance: {targetChar.autoBalance !== false ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 6. LIGHT */}
        {resolvedContext?.kind === 'light' && sceneLight && (
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Lightbulb size={13} className="text-[#F3C454] shrink-0" />
              <input
                type="text"
                value={sceneLight.name}
                onChange={(e) => onUpdateLight(sceneLight.id, { name: e.target.value })}
                className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onUpdateLight(sceneLight.id, { visible: !sceneLight.visible })}
                className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454]"
              >
                {sceneLight.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              <button
                type="button"
                onClick={() => onUpdateLight(sceneLight.id, { locked: !sceneLight.locked })}
                className={`p-1.5 rounded-lg border border-[#365B43] ${
                  sceneLight.locked
                    ? 'bg-[#3C2C0E] text-[#F3C454]'
                    : 'bg-[#15251B] text-[#9CB0A3]'
                }`}
              >
                {sceneLight.locked ? <Lock size={12} /> : <Unlock size={12} />}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                Light Color
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={sceneLight.color}
                  onChange={(e) => onUpdateLight(sceneLight.id, { color: e.target.value })}
                  className="w-7 h-7 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                />
                <span className="text-[11px] font-mono tabular-nums font-bold text-[#8B5E00] dark:text-[#F3C454]">
                  {sceneLight.color.toUpperCase()}
                </span>
              </div>
            </div>

            <SliderNumericPair
              label="Intensity"
              value={sceneLight.intensity}
              min={0}
              max={5}
              step={0.05}
              onChange={(intensity) => onUpdateLight(sceneLight.id, { intensity })}
            />

            <SliderNumericPair
              label="Softness"
              value={sceneLight.softness}
              min={0}
              max={1}
              step={0.05}
              onChange={(softness) => onUpdateLight(sceneLight.id, { softness })}
            />

            <button
              type="button"
              onClick={() => onUpdateLight(sceneLight.id, { castShadow: !sceneLight.castShadow })}
              className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                sceneLight.castShadow ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              Cast Shadow: {sceneLight.castShadow ? 'On' : 'Off'}
            </button>

            <Vec3Inputs
              label="Position"
              value={sceneLight.position}
              step={0.25}
              onSnapToGround={() =>
                onUpdateLight(sceneLight.id, {
                  position: [sceneLight.position[0], 0.5, sceneLight.position[2]],
                })
              }
              onChange={(position) => onUpdateLight(sceneLight.id, { position })}
            />
          </div>
        )}

        {/* 7. CAMERA */}
        {resolvedContext?.kind === 'camera' && sceneCamera && (
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <Camera size={13} className="text-[#F3C454] shrink-0" />
                <input
                  type="text"
                  value={sceneCamera.name}
                  onChange={(e) => onUpdateCamera(sceneCamera.id, { name: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateCamera(sceneCamera.id, { locked: !sceneCamera.locked })
                }
                title={sceneCamera.locked ? 'Unlock' : 'Lock'}
                className={`p-1.5 rounded-lg border border-[#365B43] ${
                  sceneCamera.locked
                    ? 'bg-[#3C2C0E] text-[#F3C454]'
                    : 'bg-[#15251B] text-[#9CB0A3]'
                }`}
              >
                {sceneCamera.locked ? <Lock size={12} /> : <Unlock size={12} />}
              </button>
              <button
                type="button"
                onClick={() => onSwitchToCamera(sceneCamera.id)}
                className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 shrink-0 ${EMBOSSED_TAB_BASE} ${
                  sceneState.activeCameraId === sceneCamera.id
                    ? EMBOSSED_TAB_YELLOW
                    : EMBOSSED_TAB_DARK
                }`}
              >
                <Video size={11} />
                <span>
                  {sceneState.activeCameraId === sceneCamera.id ? 'Viewing' : 'Look Through'}
                </span>
              </button>
            </div>

            <SliderNumericPair
              label="Field of View (FOV)"
              value={sceneCamera.fov}
              min={20}
              max={95}
              step={1}
              unit="°"
              onChange={(fov) => onUpdateCamera(sceneCamera.id, { fov })}
            />

            <button
              type="button"
              onClick={() =>
                onUpdateCamera(sceneCamera.id, { dofEnabled: !sceneCamera.dofEnabled })
              }
              className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                sceneCamera.dofEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              Depth of Field (DOF): {sceneCamera.dofEnabled ? 'On' : 'Off'}
            </button>

            <label className="block space-y-1 text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Look-At Target</span>
              <select
                value={sceneCamera.lookAtItemId ?? ''}
                onChange={(e) =>
                  onUpdateCamera(sceneCamera.id, {
                    lookAtItemId: e.target.value || null,
                  })
                }
                className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
              >
                <option value="">Manual Coordinates</option>
                {nonAudioTargets.map((item) => (
                  <option key={item.id} value={item.id}>
                    Track: {item.name}
                  </option>
                ))}
              </select>
            </label>

            <Vec3Inputs
              label="Camera Position"
              value={sceneCamera.position}
              step={0.2}
              onChange={(position) => onUpdateCamera(sceneCamera.id, { position })}
            />

            {!sceneCamera.lookAtItemId && (
              <Vec3Inputs
                label="Look Target"
                value={sceneCamera.target}
                step={0.2}
                onChange={(target) => onUpdateCamera(sceneCamera.id, { target })}
              />
            )}

            <button
              type="button"
              onClick={() => onMatchCameraToCurrentView(sceneCamera.id)}
              className={`w-full py-1.5 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              Snap Camera to Current View
            </button>
          </div>
        )}

        {/* 8. TIMELINE MOTION CLIP */}
        {resolvedContext?.kind === 'motionClip' && (() => {
          const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
          const step = item?.motionChain?.find((s) => s.id === resolvedContext.stepId);
          if (!item || !step) return null;
          const dur = Math.max(1, sceneState.duration);
          const startNorm = step.startTime ?? 0;
          const spanNorm = step.durationNorm ?? 0.25;
          return (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                {step.label}
              </div>
              <SliderNumericPair
                label="Speed (Time-Stretch)"
                value={step.speed}
                min={0.25}
                max={2.5}
                step={0.05}
                unit="x"
                onChange={(speed) => onUpdateMotionStep(item.id, step.id, { speed })}
              />
              <SliderNumericPair
                label="Clip Start"
                value={startNorm * dur}
                min={0}
                max={dur * (1 - spanNorm)}
                step={0.05}
                unit="s"
                onChange={(sec) =>
                  onUpdateMotionStep(item.id, step.id, {
                    startTime: clampNum(sec / dur, 0, 1 - spanNorm),
                  })
                }
              />
              <SliderNumericPair
                label="Clip Duration"
                value={spanNorm * dur}
                min={0.2}
                max={dur * (1 - startNorm)}
                step={0.05}
                unit="s"
                onChange={(sec) =>
                  onUpdateMotionStep(item.id, step.id, {
                    durationNorm: clampNum(sec / dur, 0.04, 1 - startNorm),
                  })
                }
              />
              <SliderNumericPair
                label="Blend In"
                value={step.blendIn}
                min={0}
                max={1}
                step={0.05}
                unit="s"
                onChange={(blendIn) => onUpdateMotionStep(item.id, step.id, { blendIn })}
              />
              <SliderNumericPair
                label="Blend Out"
                value={step.blendOut}
                min={0}
                max={1}
                step={0.05}
                unit="s"
                onChange={(blendOut) => onUpdateMotionStep(item.id, step.id, { blendOut })}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateMotionStep(item.id, step.id, { mirror: !step.mirror })}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    step.mirror ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                  }`}
                >
                  <FlipHorizontal2 size={11} />
                  <span>Mirror L/R</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateMotionStep(item.id, step.id, { loop: !step.loop })}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    step.loop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  <Repeat size={11} />
                  <span>Loop: {step.loop ? 'On' : 'Off'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateMotionStep(item.id, step.id, { holdPose: !step.holdPose })
                }
                className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                  step.holdPose ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                <Pin size={11} />
                <span>Hold Pose Across Span: {step.holdPose ? 'On' : 'Off'}</span>
              </button>
              <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#365B43]/60">
                <button
                  type="button"
                  onClick={() => onSplitMotionStep(item.id, step.id, playhead)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Scissors size={11} />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateMotionStep(item.id, step.id)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Copy size={11} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteMotionStep(item.id, step.id)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Trash2 size={11} />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* 9. TIMELINE KEYFRAME */}
        {resolvedContext?.kind === 'keyframe' && (() => {
          const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
          const activeLayer = item ? getActiveTargetLayer(item) : null;
          const kf =
            activeLayer?.keyframes.find((k) => k.id === resolvedContext.keyframeId) ??
            item?.keyframes.find((k) => k.id === resolvedContext.keyframeId);
          if (!item || !kf) return null;
          const dur = Math.max(1, sceneState.duration);
          const fps = sceneState.fps ?? 30;
          const curPreset: StoryCurveInterpolation = kf.holdPose
            ? 'stepped'
            : kf.curvePreset ?? 'linear';
          return (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                  <KeyRound size={13} className="text-[#F3C454]" />
                  <span>{formatFrameTimecode(kf.time, dur, fps)}</span>
                </div>
                <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-[#9CB0A3]">
                  {kf.kind ?? 'transform'}
                </span>
              </div>
              <SliderNumericPair
                label="Time Position"
                value={kf.time * dur}
                min={0}
                max={dur}
                step={0.02}
                unit="s"
                onChange={(sec) =>
                  onUpdateKeyframe(item.id, kf.id, {
                    time: clampNum(sec / dur, 0, 1),
                  })
                }
              />
              <div className="space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  Curve Interpolation
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'linear', label: 'Linear' },
                      { id: 'smooth', label: 'Smooth' },
                      { id: 'snappy', label: 'Snappy' },
                      { id: 'stepped', label: 'Step' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onUpdateKeyframe(item.id, kf.id, {
                          curvePreset: p.id,
                          holdPose: p.id === 'stepped',
                        })
                      }
                      className={`py-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        curPreset === p.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateKeyframe(item.id, kf.id, { holdPose: !kf.holdPose })}
                className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                  kf.holdPose ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                <Pin size={11} />
                <span>Hold Pose Until Next Key: {kf.holdPose ? 'On' : 'Off'}</span>
              </button>
              <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#365B43]/60">
                <button
                  type="button"
                  onClick={() => onJumpToTime(kf.time)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  Jump
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateKeyframe(item.id, kf.id)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Copy size={11} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteKeyframe(item.id, kf.id)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Trash2 size={11} />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* 10. CAMERA & LOOK CUE */}
        {resolvedContext?.kind === 'cameraLookCue' && (() => {
          const cue = (sceneState.cameraLookCues ?? []).find(
            (c) => c.id === resolvedContext.cueId
          );
          if (!cue) return null;
          const dur = Math.max(1, sceneState.duration);
          return (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center gap-1.5">
                {cue.kind === 'camera' ? (
                  <Camera size={13} className="text-[#38BDF8]" />
                ) : (
                  <Sun size={13} className="text-[#F3C454]" />
                )}
                <input
                  type="text"
                  value={cue.label}
                  onChange={(e) => onUpdateCameraLookCue(cue.id, { label: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
                />
              </div>
              <SliderNumericPair
                label="Cue Time"
                value={cue.time * dur}
                min={0}
                max={dur}
                step={0.05}
                unit="s"
                onChange={(sec) =>
                  onUpdateCameraLookCue(cue.id, { time: clampNum(sec / dur, 0, 1) })
                }
              />
              {cue.kind === 'camera' ? (
                <label className="block space-y-1 text-[10px] font-bold">
                  <span className="text-slate-600 dark:text-[#9CB0A3]">Cut to Camera</span>
                  <select
                    value={cue.cameraId ?? 'studio'}
                    onChange={(e) => {
                      const camId = e.target.value;
                      const camName =
                        camId === 'studio'
                          ? 'Studio Orbit'
                          : sceneState.cameras.find((c) => c.id === camId)?.name ?? 'Camera';
                      onUpdateCameraLookCue(cue.id, { cameraId: camId, label: camName });
                    }}
                    className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
                  >
                    <option value="studio">Studio Orbit</option>
                    {sceneState.cameras.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="block space-y-1 text-[10px] font-bold">
                  <span className="text-slate-600 dark:text-[#9CB0A3]">Switch Look Preset</span>
                  <select
                    value={cue.lookPresetId ?? sceneState.look.presetId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const lp = STORY_LOOK_PRESETS.find((p) => p.id === pid);
                      onUpdateCameraLookCue(cue.id, {
                        lookPresetId: pid,
                        label: lp?.label ?? pid,
                      });
                    }}
                    className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
                  >
                    {STORY_LOOK_PRESETS.map((lp) => (
                      <option key={lp.id} value={lp.id}>
                        {lp.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                onClick={() => onDeleteCameraLookCue(cue.id)}
                className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <Trash2 size={11} />
                <span>Delete Cue Marker</span>
              </button>
            </div>
          );
        })()}

        {/* 11. STORY BEAT MARKER */}
        {resolvedContext?.kind === 'beat' && (() => {
          const beat = (sceneState.beats ?? []).find((b) => b.id === resolvedContext.beatId);
          if (!beat) return null;
          const dur = Math.max(1, sceneState.duration);
          return (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Flag size={13} className="text-[#2BB673]" />
                <input
                  type="text"
                  value={beat.name}
                  onChange={(e) => onUpdateBeat(beat.id, { name: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
                />
              </div>
              <SliderNumericPair
                label="Beat Time"
                value={beat.time * dur}
                min={0}
                max={dur}
                step={0.05}
                unit="s"
                onChange={(sec) => onUpdateBeat(beat.id, { time: clampNum(sec / dur, 0, 1) })}
              />
              <label className="block space-y-1 text-[10px] font-bold">
                <span className="text-slate-600 dark:text-[#9CB0A3]">Assigned Camera</span>
                <select
                  value={beat.cameraId ?? ''}
                  onChange={(e) =>
                    onUpdateBeat(beat.id, { cameraId: e.target.value || null })
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
                >
                  <option value="">Keep Current Camera</option>
                  <option value="studio">Studio Orbit</option>
                  {sceneState.cameras.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onJumpToBeat(beat)}
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  Jump to Beat
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteBeat(beat.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Trash2 size={11} />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          );
        })()}
        {/* 12. ANIMATION LAYER */}
        {resolvedContext?.kind === 'animLayer' && (() => {
          const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
          if (!item) return null;
          const layers = getNormalizedItemLayers(item);
          const layer = layers.find((l) => l.id === resolvedContext.layerId) ?? layers[0];
          if (!layer) return null;
          const activeTarget = getActiveTargetLayer(item);
          const isTarget = activeTarget.id === layer.id;
          return (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <Layers size={13} className="text-[#F3C454] shrink-0" />
                  {layer.isBase ? (
                    <span className="text-xs font-extrabold truncate">{layer.name}</span>
                  ) : (
                    <input
                      type="text"
                      value={layer.name}
                      onChange={(e) =>
                        onUpdateAnimLayer(item.id, layer.id, { name: e.target.value })
                      }
                      className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
                    />
                  )}
                </div>
                {!isTarget && (
                  <button
                    type="button"
                    onClick={() => onSelectAnimLayer(item.id, layer.id)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                  >
                    Set Target
                  </button>
                )}
              </div>

              <SliderNumericPair
                label="Layer Weight / Strength"
                value={Math.round(layer.weight * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                onChange={(pct) =>
                  onUpdateAnimLayer(item.id, layer.id, {
                    weight: clampNum(pct / 100, 0, 1),
                  })
                }
              />

              {/* Blend Mode */}
              <div className="space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  Blend Mode
                </span>
                {layer.isBase ? (
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#E6F0E4]/60 dark:bg-[#15251B] border border-[#365B43]/70 text-[11px] font-bold text-slate-600 dark:text-[#9CB0A3]">
                    Base Layer (Core Override)
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAnimLayer(item.id, layer.id, { blendMode: 'override' })
                      }
                      className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        layer.blendMode === 'override'
                          ? EMBOSSED_TAB_YELLOW
                          : EMBOSSED_TAB_DARK
                      }`}
                    >
                      Override
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAnimLayer(item.id, layer.id, { blendMode: 'additive' })
                      }
                      className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        layer.blendMode === 'additive'
                          ? EMBOSSED_TAB_GREEN
                          : EMBOSSED_TAB_DARK
                      }`}
                    >
                      Additive
                    </button>
                  </div>
                )}
              </div>

              {/* Body-Part Mask */}
              <label className="block space-y-1 text-[10px] font-bold">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  Body-Part Mask
                </span>
                <select
                  value={layer.mask}
                  onChange={(e) =>
                    onUpdateAnimLayer(item.id, layer.id, {
                      mask: e.target.value as StoryAnimationLayer['mask'],
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
                >
                  {LAYER_MASK_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Fade In / Fade Out */}
              <div className="space-y-2 pt-1 border-t border-[#365B43]/60">
                <SliderNumericPair
                  label="Fade In"
                  value={layer.fadeIn}
                  min={0}
                  max={Math.min(5, Math.max(1, sceneState.duration * 0.5))}
                  step={0.05}
                  unit="s"
                  onChange={(fadeIn) => onUpdateAnimLayer(item.id, layer.id, { fadeIn })}
                />
                <SliderNumericPair
                  label="Fade Out"
                  value={layer.fadeOut}
                  min={0}
                  max={Math.min(5, Math.max(1, sceneState.duration * 0.5))}
                  step={0.05}
                  unit="s"
                  onChange={(fadeOut) => onUpdateAnimLayer(item.id, layer.id, { fadeOut })}
                />
              </div>

              {/* Visibility & Solo Sync */}
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#365B43]/60">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAnimLayer(item.id, layer.id, { visible: !layer.visible })
                  }
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    layer.visible ? EMBOSSED_TAB_DARK : EMBOSSED_TAB_YELLOW
                  }`}
                >
                  {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                  <span>{layer.visible ? 'Active' : 'Muted'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAnimLayer(item.id, layer.id, { solo: !layer.solo })
                  }
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    layer.solo ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                  }`}
                >
                  Solo: {layer.solo ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </aside>
  );
};
