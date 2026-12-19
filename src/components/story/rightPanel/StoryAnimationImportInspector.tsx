import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
  Copy,
  FlipHorizontal2,
  Layers,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { inferMotionCategory } from '../../../data/motionLibrary';
import type { MakerStore } from '../../../store/useMakerStore';
import {
  MOTION_LIBRARY_CATEGORIES,
  type CustomMotionPreset,
  type HandPoseState,
  type MotionImportCalibration,
  type MotionLibraryCategory,
  type MotionUpAxisFix,
  type StoryAnimationFormatBadge,
  type StoryAnimLayerMask,
  type StorySceneItem,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { getFormatBadgeStyle } from '../storyHelpers';
import { LAYER_MASK_OPTIONS } from '../storyLayerCurveHelpers';
import {
  normalizeStoryHandGripValue,
  StoryHandGripControllerCard,
} from './StoryHandGripControllerCard';
import { SliderNumericPair } from './StoryRightShared';

export interface StoryAnimPreviewState {
  active: boolean;
  characterId: string;
  preset: CustomMotionPreset;
  calibration: MotionImportCalibration;
  playing: boolean;
  timeNorm: number;
  loop: boolean;
}

const JOINT_OFFSET_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'rightUpperArm', label: 'Right Upper Arm' },
  { id: 'rightLowerArm', label: 'Right Forearm' },
  { id: 'rightHand', label: 'Right Hand / Weapon' },
  { id: 'rightShoulder', label: 'Right Shoulder' },
  { id: 'leftUpperArm', label: 'Left Upper Arm' },
  { id: 'leftLowerArm', label: 'Left Forearm' },
  { id: 'leftHand', label: 'Left Hand' },
  { id: 'leftShoulder', label: 'Left Shoulder' },
  { id: 'spine', label: 'Spine' },
  { id: 'chest', label: 'Chest' },
  { id: 'neck', label: 'Neck' },
  { id: 'head', label: 'Head' },
  { id: 'hips', label: 'Hips / Pelvis' },
  { id: 'rightUpperLeg', label: 'Right Thigh' },
  { id: 'rightLowerLeg', label: 'Right Shin' },
  { id: 'leftUpperLeg', label: 'Left Thigh' },
  { id: 'leftLowerLeg', label: 'Left Shin' },
];

const UP_AXIS_OPTIONS: Array<{ id: MotionUpAxisFix; label: string }> = [
  { id: 'yUp', label: 'Y-Up' },
  { id: 'zUpNeg90', label: 'Z-Up -90°' },
  { id: 'zUpPos90', label: 'Z-Up +90°' },
  { id: 'flip180', label: 'Flip 180°' },
];

interface StoryAnimationImportInspectorProps {
  store: MakerStore;
  preset: CustomMotionPreset;
  formatBadge: StoryAnimationFormatBadge;
  sourceAssetId?: string;
  characters: StorySceneItem[];
  activeCharacter?: StorySceneItem | null;
  previewState: StoryAnimPreviewState | null;
  onChangePreviewState: (next: StoryAnimPreviewState | null) => void;
  onRequestAutoGround: (
    characterId: string,
    preset: CustomMotionPreset,
    calibration: MotionImportCalibration
  ) => number | null;
  onCommitToTimeline: (
    characterId: string,
    preset: CustomMotionPreset,
    calibration: MotionImportCalibration,
    bodyMask: StoryAnimLayerMask
  ) => void;
  onPresetSaved: (
    updated: CustomMotionPreset,
    formatBadge: StoryAnimationFormatBadge,
    sourceAssetId?: string
  ) => void;
  onPresetDeleted?: (presetId: string) => void;
  onOpenMixer?: (
    preset: CustomMotionPreset,
    formatBadge: StoryAnimationFormatBadge,
    sourceAssetId?: string
  ) => void;
}

export const StoryAnimationImportInspector: React.FC<StoryAnimationImportInspectorProps> = ({
  store,
  preset,
  formatBadge,
  sourceAssetId,
  characters,
  activeCharacter,
  previewState,
  onChangePreviewState,
  onRequestAutoGround,
  onCommitToTimeline,
  onPresetSaved,
  onPresetDeleted,
  onOpenMixer,
}) => {
  const [name, setName] = useState(preset.name);
  const [category, setCategory] = useState<MotionLibraryCategory>(
    preset.category ?? inferMotionCategory(preset.slot, preset.name)
  );
  const [targetCharId, setTargetCharId] = useState<string>(
    previewState?.characterId ?? activeCharacter?.id ?? characters[0]?.id ?? ''
  );
  const [defaultMask, setDefaultMask] = useState<StoryAnimLayerMask>(
    preset.defaultBodyMask ?? (preset.upperBodyFriendly ? 'upperBody' : 'fullBody')
  );
  const [loop, setLoop] = useState<boolean>(preset.loop);
  const [cal, setCal] = useState<MotionImportCalibration>(() => ({ ...(preset.calibration ?? {}) }));
  const [selectedJoint, setSelectedJoint] = useState<string>('rightUpperArm');
  const [openJoints, setOpenJoints] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Keep local state in sync when user clicks a different animation thumbnail
  const [lastPresetId, setLastPresetId] = useState(preset.id);
  if (preset.id !== lastPresetId) {
    setLastPresetId(preset.id);
    setName(preset.name);
    setCategory(preset.category ?? inferMotionCategory(preset.slot, preset.name));
    setDefaultMask(preset.defaultBodyMask ?? (preset.upperBodyFriendly ? 'upperBody' : 'fullBody'));
    setLoop(preset.loop);
    setCal({ ...(preset.calibration ?? {}) });
    setStatusMsg(null);
  }

  const resolvedCharId =
    characters.some((c) => c.id === targetCharId)
      ? targetCharId
      : activeCharacter?.id ?? characters[0]?.id ?? '';
  const targetChar = characters.find((c) => c.id === resolvedCharId) ?? null;
  const isPreviewingThis = Boolean(
    previewState?.active && previewState.preset.id === preset.id
  );

  const pushPreview = (
    nextCal: MotionImportCalibration,
    opts?: { playing?: boolean; timeNorm?: number; loop?: boolean; charId?: string; active?: boolean }
  ) => {
    const cid = opts?.charId ?? resolvedCharId;
    if (!cid) return;
    const isActive = opts?.active ?? isPreviewingThis;
    if (!isActive) return;
    onChangePreviewState({
      active: true,
      characterId: cid,
      preset: { ...preset, name, loop, defaultBodyMask: defaultMask },
      calibration: nextCal,
      playing: opts?.playing ?? previewState?.playing ?? true,
      timeNorm: opts?.timeNorm ?? previewState?.timeNorm ?? 0,
      loop: opts?.loop ?? loop,
    });
  };

  const patchCal = (patch: Partial<MotionImportCalibration>) => {
    const next = { ...cal, ...patch };
    setCal(next);
    pushPreview(next);
  };

  const jointRot = cal.jointOffsets?.[selectedJoint] ?? [0, 0, 0];
  const jointPos = cal.jointPosOffsets?.[selectedJoint] ?? [0, 0, 0];

  const setJointRotAxis = (axisIdx: 0 | 1 | 2, deg: number) => {
    const cur: [number, number, number] = [...jointRot];
    cur[axisIdx] = deg;
    const nextOffsets = { ...(cal.jointOffsets ?? {}) };
    if (Math.abs(cur[0]) < 0.05 && Math.abs(cur[1]) < 0.05 && Math.abs(cur[2]) < 0.05) {
      delete nextOffsets[selectedJoint];
    } else {
      nextOffsets[selectedJoint] = cur;
    }
    patchCal({ jointOffsets: Object.keys(nextOffsets).length > 0 ? nextOffsets : undefined });
  };

  const setJointPosAxis = (axisIdx: 0 | 1 | 2, meters: number) => {
    const cur: [number, number, number] = [...jointPos];
    cur[axisIdx] = meters;
    const nextOffsets = { ...(cal.jointPosOffsets ?? {}) };
    if (Math.abs(cur[0]) < 0.001 && Math.abs(cur[1]) < 0.001 && Math.abs(cur[2]) < 0.001) {
      delete nextOffsets[selectedJoint];
    } else {
      nextOffsets[selectedJoint] = cur;
    }
    patchCal({ jointPosOffsets: Object.keys(nextOffsets).length > 0 ? nextOffsets : undefined });
  };

  const modifiedJointKeys = useMemo(() => {
    const s = new Set<string>();
    for (const k of Object.keys(cal.jointOffsets ?? {})) s.add(k);
    for (const k of Object.keys(cal.jointPosOffsets ?? {})) s.add(k);
    return Array.from(s);
  }, [cal.jointOffsets, cal.jointPosOffsets]);

  const buildResolvedUpdatedPreset = (
    asCopy: boolean,
    categoryOverride?: MotionLibraryCategory
  ): CustomMotionPreset => {
    const cleanCal = { ...cal };
    return {
      ...preset,
      id: asCopy ? uid() : preset.id,
      name: asCopy ? `${name.trim() || preset.name} (Tuned)` : name.trim() || preset.name,
      category: categoryOverride ?? category,
      loop,
      autoCloseLoop: loop,
      defaultBodyMask: defaultMask,
      upperBodyFriendly:
        defaultMask === 'upperBody' || defaultMask === 'armsOnly' || preset.upperBodyFriendly,
      sourceFormat:
        preset.sourceFormat ??
        (formatBadge === 'MIXED'
          ? 'mixed'
          : formatBadge === 'FBX'
          ? 'fbx'
          : formatBadge === 'GLTF'
          ? 'gltf'
          : formatBadge === 'GLB'
          ? 'glb'
          : preset.sourceType === 'mixamo'
          ? 'mixamo'
          : 'builtin'),
      calibration: Object.keys(cleanCal).length > 0 ? cleanCal : undefined,
      updatedAt: new Date().toISOString(),
    };
  };

  const persistPreset = async (updated: CustomMotionPreset) => {
    const charTarget = targetChar?.actorTarget;
    const assetMeta =
      charTarget?.kind === 'customAsset'
        ? store.customAssets.find((a) => a.id === charTarget.assetId)
        : sourceAssetId
        ? store.customAssets.find((a) => a.id === sourceAssetId)
        : undefined;
    const actorTarget =
      charTarget ??
      (assetMeta
        ? {
            kind: 'customAsset' as const,
            category: 'hero' as const,
            assetId: assetMeta.id,
            label: assetMeta.name,
          }
        : {
            kind: 'standardHumanoid' as const,
            category: 'hero' as const,
            label: 'Standard Humanoid',
          });

    await store.saveUniversalMotionPreset(updated, actorTarget, assetMeta);
    onPresetSaved(updated, formatBadge, assetMeta?.id ?? sourceAssetId);
  };

  const handleSaveDefault = async (asCopy: boolean) => {
    const updated = buildResolvedUpdatedPreset(asCopy);
    await persistPreset(updated);
    setStatusMsg(asCopy ? `Saved copy "${updated.name}".` : `Saved default tweaks for "${updated.name}".`);
  };

  const handleSelectCategory = async (nextCategory: MotionLibraryCategory) => {
    setCategory(nextCategory);
    const updated = buildResolvedUpdatedPreset(false, nextCategory);
    await persistPreset(updated);
    const catMeta = MOTION_LIBRARY_CATEGORIES.find((c) => c.id === nextCategory);
    setStatusMsg(`Categorized as ${catMeta?.label ?? nextCategory}.`);
  };

  const handleAutoGround = () => {
    if (!resolvedCharId) return;
    const y = onRequestAutoGround(resolvedCharId, preset, cal);
    if (y === null) {
      setStatusMsg('Start Preview on a character in the scene to measure foot height.');
      return;
    }
    const next = { ...cal, groundOffsetY: y };
    setCal(next);
    pushPreview(next, { active: true });
    setStatusMsg(`Auto-grounded feet (Y offset ${y >= 0 ? '+' : ''}${y.toFixed(3)}m).`);
  };

  const handleDelete = async () => {
    if (formatBadge === 'NATIVE') return;
    const charTarget = targetChar?.actorTarget;
    const meta =
      sourceAssetId
        ? store.customAssets.find((a) => a.id === sourceAssetId)
        : charTarget?.kind === 'customAsset'
        ? store.customAssets.find((a) => a.id === charTarget.assetId)
        : undefined;
    if (meta?.customAnimations?.some((p) => p.id === preset.id)) {
      await store.updateCustomAssetMeta({
        ...meta,
        customAnimations: meta.customAnimations.filter((p) => p.id !== preset.id),
      });
    }
    if (isPreviewingThis) onChangePreviewState(null);
    onPresetDeleted?.(preset.id);
    setStatusMsg('Removed animation from character.');
  };

  const canDelete = formatBadge !== 'NATIVE';

  return (
    <div className="space-y-3">
      {/* Header Card */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center gap-2">
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border shrink-0 ${getFormatBadgeStyle(
              formatBadge
            )}`}
          >
            {formatBadge}
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
          />
          {onOpenMixer && (
            <button
              type="button"
              onClick={() => onOpenMixer(buildResolvedUpdatedPreset(false), formatBadge, sourceAssetId)}
              title="Open Motion Mixer to blend body parts with another animation"
              className="px-2 py-1 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white border border-[#7DD3FC]/70 text-[10px] font-black inline-flex items-center gap-1 shadow-sm shrink-0"
            >
              <Layers size={11} />
              <span>Mix</span>
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              title="Remove animation"
              aria-label="Remove animation"
              className="p-1 rounded border border-[#8A3A3A]/70 bg-[#3C1B1B]/60 text-[#FF9B9B] hover:text-white shrink-0"
            >
              <Trash2 size={11} />
            </button>
          )}
        </div>
        <div className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3]">
          {preset.duration.toFixed(2)}s · {preset.keyframes.length} keys · slot <span className="font-bold text-slate-800 dark:text-[#DCE8DC]">{preset.slot}</span>
        </div>

        {/* Category Picker */}
        <div className="space-y-1 pt-1 border-t border-[#365B43]/40">
          <div className="text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
            Category
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MOTION_LIBRARY_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => void handleSelectCategory(cat.id)}
                  className={`py-1 px-1.5 rounded text-[9px] font-extrabold border inline-flex items-center justify-center gap-1 transition-colors ${
                    active
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                      : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.accent }}
                  />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {characters.length > 0 && (
          <label className="block space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Test / Target Character</span>
            <select
              value={resolvedCharId}
              onChange={(e) => {
                setTargetCharId(e.target.value);
                if (isPreviewingThis) pushPreview(cal, { charId: e.target.value });
              }}
              className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Live Preview Transport */}
        <div className="space-y-2 pt-1 border-t border-[#365B43]/50">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!resolvedCharId}
              onClick={() => {
                if (isPreviewingThis) {
                  onChangePreviewState(null);
                } else {
                  pushPreview(cal, { active: true, playing: true, timeNorm: 0 });
                }
              }}
              className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                isPreviewingThis ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
              } ${!resolvedCharId ? 'opacity-50' : ''}`}
            >
              {isPreviewingThis ? <Pause size={11} /> : <Play size={11} />}
              <span>{isPreviewingThis ? 'Stop Preview' : 'Preview Live'}</span>
            </button>
            <button
              type="button"
              disabled={!isPreviewingThis}
              onClick={() =>
                pushPreview(cal, {
                  active: true,
                  playing: !(previewState?.playing ?? true),
                })
              }
              className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} ${
                !isPreviewingThis ? 'opacity-50' : ''
              }`}
            >
              {previewState?.playing ? <Pause size={11} /> : <Play size={11} />}
              <span>{previewState?.playing ? 'Pause' : 'Play'}</span>
            </button>
          </div>

          {isPreviewingThis && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[9px] font-bold text-slate-600 dark:text-[#9CB0A3]">
                <span>Scrub Preview</span>
                <span className="tabular-nums font-mono">
                  {((previewState?.timeNorm ?? 0) * preset.duration).toFixed(2)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={previewState?.timeNorm ?? 0}
                onChange={(e) =>
                  pushPreview(cal, {
                    active: true,
                    playing: false,
                    timeNorm: Number(e.target.value),
                  })
                }
                className="w-full accent-[#F3C454] h-1.5"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                const nextLoop = !loop;
                setLoop(nextLoop);
                if (isPreviewingThis) pushPreview(cal, { loop: nextLoop });
              }}
              className={`py-1 rounded text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                loop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              <Repeat size={10} />
              <span>Loop: {loop ? 'On' : 'Off'}</span>
            </button>
            <button
              type="button"
              onClick={() => patchCal({ mirror: !cal.mirror })}
              className={`py-1 rounded text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                cal.mirror ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
            >
              <FlipHorizontal2 size={10} />
              <span>Mirror L/R</span>
            </button>
          </div>
          <SliderNumericPair
            label="Speed"
            value={cal.speed ?? 1}
            min={0.25}
            max={2.5}
            step={0.05}
            unit="x"
            onChange={(speed) => patchCal({ speed })}
          />
        </div>
      </div>

      {/* Axis & Orientation Fixer */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          Axis &amp; Orientation Fix
        </div>
        <div className="grid grid-cols-4 gap-1">
          {UP_AXIS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => patchCal({ upAxisMode: opt.id })}
              className={`py-1 px-0.5 rounded text-[9px] font-extrabold leading-tight ${EMBOSSED_TAB_BASE} ${
                (cal.upAxisMode ?? 'yUp') === opt.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {[0, 90, 180, -90].map((deg) => (
            <button
              key={deg}
              type="button"
              onClick={() => patchCal({ facingYawDeg: deg })}
              className={`py-1 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                Math.abs((cal.facingYawDeg ?? 0) - deg) < 1 ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              Face {deg}°
            </button>
          ))}
        </div>
        <SliderNumericPair
          label="Facing Rotation"
          value={cal.facingYawDeg ?? 0}
          min={-180}
          max={180}
          step={1}
          unit="°"
          onChange={(facingYawDeg) => patchCal({ facingYawDeg })}
        />
      </div>

      {/* Grounding & Root Motion Fixer */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Anchor size={11} />
            <span>Grounding &amp; Root Motion</span>
          </div>
          <button
            type="button"
            onClick={handleAutoGround}
            className={`px-2 py-0.5 rounded text-[9px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <ArrowDownToLine size={10} />
            <span>Auto-Ground</span>
          </button>
        </div>
        <SliderNumericPair
          label="Ground / Height Offset"
          value={cal.groundOffsetY ?? 0}
          min={-1.5}
          max={1.5}
          step={0.01}
          unit="m"
          onChange={(groundOffsetY) => patchCal({ groundOffsetY })}
        />
        <SliderNumericPair
          label="Vertical Bob Scale"
          value={Math.round((cal.bobScale ?? 1) * 100)}
          min={0}
          max={200}
          step={5}
          unit="%"
          onChange={(pct) => patchCal({ bobScale: pct / 100 })}
        />
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => patchCal({ lockRootXZ: !cal.lockRootXZ })}
            className={`py-1 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              cal.lockRootXZ ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            Lock Travel XZ: {cal.lockRootXZ ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => patchCal({ lockRootY: !cal.lockRootY })}
            className={`py-1 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              cal.lockRootY ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            Lock Height Y: {cal.lockRootY ? 'On' : 'Off'}
          </button>
        </div>
        <SliderNumericPair
          label="Hip Rotation"
          value={Math.round((cal.hipRotationWeight ?? 1) * 100)}
          min={0}
          max={100}
          step={5}
          unit="%"
          onChange={(pct) => patchCal({ hipRotationWeight: pct / 100 })}
        />
      </div>

      {/* Arm Clearance, Stance & Weapon Fit */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            Arm Clearance &amp; Stance
          </span>
          <button
            type="button"
            onClick={() => setCal({})}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-[#1C3325] text-[#B7D0BE] border border-[#365B43] hover:text-white"
          >
            <RotateCcw size={9} />
            <span>Reset All</span>
          </button>
        </div>
        <SliderNumericPair
          label="Both Arms Out"
          value={cal.armSpreadDeg ?? 0}
          min={-25}
          max={45}
          step={1}
          unit="°"
          onChange={(armSpreadDeg) => patchCal({ armSpreadDeg })}
        />
        <SliderNumericPair
          label="Right Arm Out (Weapon)"
          value={cal.rightArmOutDeg ?? 0}
          min={-35}
          max={65}
          step={1}
          unit="°"
          onChange={(rightArmOutDeg) => patchCal({ rightArmOutDeg })}
        />
        <SliderNumericPair
          label="Right Arm Fwd / Back"
          value={cal.rightArmFwdDeg ?? 0}
          min={-45}
          max={45}
          step={1}
          unit="°"
          onChange={(rightArmFwdDeg) => patchCal({ rightArmFwdDeg })}
        />
        <SliderNumericPair
          label="Left Arm Out"
          value={cal.leftArmOutDeg ?? 0}
          min={-35}
          max={65}
          step={1}
          unit="°"
          onChange={(leftArmOutDeg) => patchCal({ leftArmOutDeg })}
        />
        <SliderNumericPair
          label="Left Arm Fwd / Back"
          value={cal.leftArmFwdDeg ?? 0}
          min={-45}
          max={45}
          step={1}
          unit="°"
          onChange={(leftArmFwdDeg) => patchCal({ leftArmFwdDeg })}
        />
        <SliderNumericPair
          label="Shoulder Spread"
          value={cal.shoulderSpreadDeg ?? 0}
          min={-25}
          max={35}
          step={1}
          unit="°"
          onChange={(shoulderSpreadDeg) => patchCal({ shoulderSpreadDeg })}
        />
        <SliderNumericPair
          label="Torso Lean"
          value={cal.torsoLeanDeg ?? 0}
          min={-30}
          max={35}
          step={1}
          unit="°"
          onChange={(torsoLeanDeg) => patchCal({ torsoLeanDeg })}
        />
        <SliderNumericPair
          label="Head Tilt"
          value={cal.headTiltDeg ?? 0}
          min={-30}
          max={30}
          step={1}
          unit="°"
          onChange={(headTiltDeg) => patchCal({ headTiltDeg })}
        />
        <SliderNumericPair
          label="Motion Strength"
          value={Math.round((cal.intensity ?? 1) * 100)}
          min={0}
          max={200}
          step={5}
          unit="%"
          onChange={(pct) => patchCal({ intensity: pct / 100 })}
        />
      </div>

      {/* Hand & Grip Controller */}
      {(() => {
        const leftVal = normalizeStoryHandGripValue({
          ...(cal.handPoses?.left ?? {}),
          wristBendDeg: cal.leftWristBendDeg ?? 0,
          wristRotateDeg: cal.leftWristRotateDeg ?? 0,
        });
        const rightVal = normalizeStoryHandGripValue({
          ...(cal.handPoses?.right ?? {}),
          wristBendDeg: cal.rightWristBendDeg ?? 0,
          wristRotateDeg: cal.rightWristRotateDeg ?? 0,
        });

        const toCalHandState = (val: ReturnType<typeof normalizeStoryHandGripValue>): HandPoseState => ({
          fingerBend: val.fingerBend,
          thumbBend: val.thumbBend,
          indexBend: val.indexBend,
          middleBend: val.middleBend,
          ringBend: val.ringBend,
          pinkyBend: val.pinkyBend,
          preset: val.preset,
        });

        const hasFingerChange = (patch: Partial<ReturnType<typeof normalizeStoryHandGripValue>>) =>
          patch.fingerBend !== undefined ||
          patch.thumbBend !== undefined ||
          patch.indexBend !== undefined ||
          patch.middleBend !== undefined ||
          patch.ringBend !== undefined ||
          patch.pinkyBend !== undefined;

        return (
          <StoryHandGripControllerCard
            left={leftVal}
            right={rightVal}
            collapsible
            defaultOpen
            subtitle="Wrist bend, twist, grip & fingers"
            onUpdateSide={(targetSide, patch) => {
              const nextCal: Partial<MotionImportCalibration> = {};
              const nextHands = { ...(cal.handPoses ?? {}) };
              if (targetSide === 'left' || targetSide === 'both') {
                const merged = normalizeStoryHandGripValue({ ...leftVal, ...patch });
                if (patch.wristBendDeg !== undefined) {
                  nextCal.leftWristBendDeg = Math.abs(merged.wristBendDeg) < 0.05 ? undefined : merged.wristBendDeg;
                }
                if (patch.wristRotateDeg !== undefined) {
                  nextCal.leftWristRotateDeg = Math.abs(merged.wristRotateDeg) < 0.05 ? undefined : merged.wristRotateDeg;
                }
                if (hasFingerChange(patch) || cal.handPoses?.left) {
                  nextHands.left = toCalHandState(merged);
                }
              }
              if (targetSide === 'right' || targetSide === 'both') {
                const merged = normalizeStoryHandGripValue({ ...rightVal, ...patch });
                if (patch.wristBendDeg !== undefined) {
                  nextCal.rightWristBendDeg = Math.abs(merged.wristBendDeg) < 0.05 ? undefined : merged.wristBendDeg;
                }
                if (patch.wristRotateDeg !== undefined) {
                  nextCal.rightWristRotateDeg = Math.abs(merged.wristRotateDeg) < 0.05 ? undefined : merged.wristRotateDeg;
                }
                if (hasFingerChange(patch) || cal.handPoses?.right) {
                  nextHands.right = toCalHandState(merged);
                }
              }
              nextCal.handPoses = Object.keys(nextHands).length > 0 ? nextHands : undefined;
              patchCal(nextCal);
            }}
            onCopyToOpposite={(fromSide) => {
              const src = fromSide === 'left' ? leftVal : rightVal;
              const opp = fromSide === 'left' ? 'right' : 'left';
              const nextHands = { ...(cal.handPoses ?? {}), [opp]: toCalHandState(src) };
              patchCal({
                ...(opp === 'left'
                  ? {
                      leftWristBendDeg: Math.abs(src.wristBendDeg) < 0.05 ? undefined : src.wristBendDeg,
                      leftWristRotateDeg: Math.abs(src.wristRotateDeg) < 0.05 ? undefined : src.wristRotateDeg,
                    }
                  : {
                      rightWristBendDeg: Math.abs(src.wristBendDeg) < 0.05 ? undefined : src.wristBendDeg,
                      rightWristRotateDeg: Math.abs(src.wristRotateDeg) < 0.05 ? undefined : src.wristRotateDeg,
                    }),
                handPoses: nextHands,
              });
            }}
            onResetSide={(targetSide) => {
              const nextHands = { ...(cal.handPoses ?? {}) };
              const nextCal: Partial<MotionImportCalibration> = {};
              if (targetSide === 'left' || targetSide === 'both') {
                nextCal.leftWristBendDeg = undefined;
                nextCal.leftWristRotateDeg = undefined;
                delete nextHands.left;
              }
              if (targetSide === 'right' || targetSide === 'both') {
                nextCal.rightWristBendDeg = undefined;
                nextCal.rightWristRotateDeg = undefined;
                delete nextHands.right;
              }
              nextCal.handPoses = Object.keys(nextHands).length > 0 ? nextHands : undefined;
              patchCal(nextCal);
            }}
          />
        );
      })()}

      {/* Per-Joint Rotation & Positional Push Tweaker */}
      <div className="rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenJoints((v) => !v)}
          className="w-full px-2.5 py-2 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]"
        >
          <span>Per-Joint Offset ({modifiedJointKeys.length} tweaked)</span>
          {openJoints ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        {openJoints && (
          <div className="px-2.5 pb-2.5 pt-1 border-t border-[#365B43]/50 space-y-2">
            <select
              value={selectedJoint}
              onChange={(e) => setSelectedJoint(e.target.value)}
              className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
            >
              {JOINT_OFFSET_OPTIONS.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.label}
                </option>
              ))}
            </select>

            <div className="text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
              Rotate Offset (deg)
            </div>
            <SliderNumericPair label="Pitch X" value={jointRot[0]} min={-90} max={90} step={1} unit="°" onChange={(v) => setJointRotAxis(0, v)} />
            <SliderNumericPair label="Yaw Y" value={jointRot[1]} min={-90} max={90} step={1} unit="°" onChange={(v) => setJointRotAxis(1, v)} />
            <SliderNumericPair label="Roll Z" value={jointRot[2]} min={-90} max={90} step={1} unit="°" onChange={(v) => setJointRotAxis(2, v)} />

            <div className="text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3] pt-1">
              Push Joint Position (m)
            </div>
            <SliderNumericPair label="Push X (Side)" value={jointPos[0]} min={-0.6} max={0.6} step={0.01} unit="m" onChange={(v) => setJointPosAxis(0, v)} />
            <SliderNumericPair label="Push Y (Up/Down)" value={jointPos[1]} min={-0.6} max={0.6} step={0.01} unit="m" onChange={(v) => setJointPosAxis(1, v)} />
            <SliderNumericPair label="Push Z (Fwd/Back)" value={jointPos[2]} min={-0.6} max={0.6} step={0.01} unit="m" onChange={(v) => setJointPosAxis(2, v)} />

            {modifiedJointKeys.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {modifiedJointKeys.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSelectedJoint(k)}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                      selectedJoint === k
                        ? 'bg-[#F3C454] text-[#111] border-[#F3C454]'
                        : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Trim & Timeline Default Mask */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          Trim &amp; Timeline Defaults
        </div>
        <SliderNumericPair
          label="Trim Start"
          value={Math.round((cal.trimStartNorm ?? 0) * 100)}
          min={0}
          max={90}
          step={1}
          unit="%"
          onChange={(pct) =>
            patchCal({
              trimStartNorm: Math.min((cal.trimEndNorm ?? 1) - 0.05, pct / 100),
            })
          }
        />
        <SliderNumericPair
          label="Trim End"
          value={Math.round((cal.trimEndNorm ?? 1) * 100)}
          min={10}
          max={100}
          step={1}
          unit="%"
          onChange={(pct) =>
            patchCal({
              trimEndNorm: Math.max((cal.trimStartNorm ?? 0) + 0.05, pct / 100),
            })
          }
        />
        <label className="block space-y-1 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Default Body Layer Mask</span>
          <select
            value={defaultMask}
            onChange={(e) => setDefaultMask(e.target.value as StoryAnimLayerMask)}
            className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
          >
            {LAYER_MASK_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Commit / Save Buttons */}
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => void handleSaveDefault(false)}
          className={`w-full py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
        >
          <Save size={13} />
          <span>Save as Character Default</span>
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void handleSaveDefault(true)}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Copy size={11} />
            <span>Save As Copy</span>
          </button>
          <button
            type="button"
            disabled={!resolvedCharId}
            onClick={() =>
              resolvedCharId &&
              onCommitToTimeline(
                resolvedCharId,
                { ...preset, name, loop, defaultBodyMask: defaultMask },
                cal,
                defaultMask
              )
            }
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN} ${
              !resolvedCharId ? 'opacity-50' : ''
            }`}
          >
            <Plus size={11} />
            <span>Add to Timeline</span>
          </button>
        </div>
        {statusMsg && (
          <div className="text-[11px] font-semibold text-emerald-900 dark:text-[#F3C454] text-center">
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
};
