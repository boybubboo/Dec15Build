import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Lightbulb,
  Link2,
  Lock,
  Move,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Unlock,
  Video,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import {
  getPhoneme,
  NEUTRAL_MOUTH,
  type MouthShape,
} from '../../three/animation/voiceDirector';
import type {
  CustomClipSlot,
  StoryAttachJoint,
  StoryCameraItem,
  StoryLightItem,
  StoryMaterialFinish,
  StoryMotionChainStep,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
  StorySceneState,
} from '../../types/maker';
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
  EMPTY_PUPPET_JOINT_POSE,
  STORY_ATTACH_JOINTS,
  STORY_EXPRESSION_PRESETS,
  STORY_PUPPET_PARTS,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryModifyContext,
  type StoryMotionPresetDef,
} from './storyHelpers';

interface StoryRightPanelProps {
  store: MakerStore;
  sceneState: StorySceneState;
  selectedIds: string[];
  modifyContext: StoryModifyContext;
  activeCharacter: StorySceneItem | null;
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
  onUpdateVisemeOverride: (visemeId: string, patch: Partial<MouthShape>) => void;
  onResetVisemeOverride: (visemeId: string) => void;
  onChangeVisemeStrength: (strength: number) => void;
  onSaveVisemeOverride: (visemeId: string) => void;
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
  onUpdateVisemeOverride,
  onResetVisemeOverride,
  onChangeVisemeStrength,
  onSaveVisemeOverride,
}) => {
  // Local tuning controls when previewing a Motion Preset before adding to chain
  const [presetSpeed, setPresetSpeed] = useState(1.0);
  const [presetBlendIn, setPresetBlendIn] = useState(0.2);
  const [presetBlendOut, setPresetBlendOut] = useState(0.2);
  const [presetMirror, setPresetMirror] = useState(false);
  const [presetLoop, setPresetLoop] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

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
    }
  }, [resolvedContext, sceneItem, sceneLight, sceneCamera]);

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
              </>
            )}

            {/* Character Motion & Appearance */}
            {sceneItem.kind === 'character' && (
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
            )}

            {/* Audio Item */}
            {sceneItem.kind === 'audio' && (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <SliderNumericPair
                  label="Clip Volume"
                  value={Math.round(sceneItem.volume * 100)}
                  min={0}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(v) => onUpdateSceneItem(sceneItem.id, { volume: v / 100 })}
                />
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
          const jointPose: StoryPuppetJointPose =
            targetChar?.puppetPose?.[partDef.id] ?? EMPTY_PUPPET_JOINT_POSE;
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

              <div className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  Joint Rotation (Deg)
                </div>
                <SliderNumericPair
                  label="Tilt / Pitch (X)"
                  value={jointPose.rxDeg}
                  min={rxBounds[0]}
                  max={rxBounds[1]}
                  step={1}
                  unit="°"
                  onChange={(rxDeg) => onUpdatePuppetJoint(targetChar.id, partDef.id, { rxDeg })}
                />
                <SliderNumericPair
                  label="Turn / Twist (Y)"
                  value={jointPose.ryDeg}
                  min={ryBounds[0]}
                  max={ryBounds[1]}
                  step={1}
                  unit="°"
                  onChange={(ryDeg) => onUpdatePuppetJoint(targetChar.id, partDef.id, { ryDeg })}
                />
                <SliderNumericPair
                  label="Roll / Side (Z)"
                  value={jointPose.rzDeg}
                  min={rzBounds[0]}
                  max={rzBounds[1]}
                  step={1}
                  unit="°"
                  onChange={(rzDeg) => onUpdatePuppetJoint(targetChar.id, partDef.id, { rzDeg })}
                />
              </div>

              <div className="space-y-2 pt-1 border-t border-[#365B43]/60">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  Position / Offset
                </div>
                <SliderNumericPair
                  label="Offset X"
                  value={jointPose.offsetX}
                  min={-0.35}
                  max={0.35}
                  step={0.01}
                  unit="m"
                  onChange={(offsetX) =>
                    onUpdatePuppetJoint(targetChar.id, partDef.id, { offsetX })
                  }
                />
                <SliderNumericPair
                  label="Offset Y"
                  value={jointPose.offsetY}
                  min={-0.35}
                  max={0.35}
                  step={0.01}
                  unit="m"
                  onChange={(offsetY) =>
                    onUpdatePuppetJoint(targetChar.id, partDef.id, { offsetY })
                  }
                />
                <SliderNumericPair
                  label="Offset Z"
                  value={jointPose.offsetZ}
                  min={-0.35}
                  max={0.35}
                  step={0.01}
                  unit="m"
                  onChange={(offsetZ) =>
                    onUpdatePuppetJoint(targetChar.id, partDef.id, { offsetZ })
                  }
                />
              </div>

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
      </div>
    </aside>
  );
};
