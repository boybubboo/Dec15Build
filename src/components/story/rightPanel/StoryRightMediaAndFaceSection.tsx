import React, { useEffect, useMemo, useState } from 'react';
import { FlipHorizontal2, Plus, RotateCcw, Sparkles } from 'lucide-react';
import type { MakerStore } from '../../../store/useMakerStore';
import {
  getPhoneme,
  NEUTRAL_MOUTH,
  type MouthShape,
} from '../../../three/animation/voiceDirector';
import type {
  StoryAnimLayerMask,
  StoryMotionChainStep,
  StorySceneItem,
  StorySceneState,
  StoryWalkGaitSettings,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { StoryAssetSquareViewer } from '../StoryAssetSquareViewer';
import {
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryMotionPresetDef,
} from '../storyHelpers';
import { LAYER_MASK_OPTIONS } from '../storyLayerCurveHelpers';
import { DEFAULT_STORY_WALK_GAIT, isLocomotionSlot } from '../storyWalkGait';
import { SliderNumericPair } from './StoryRightShared';
import { StoryWalkGaitControls } from './StoryWalkGaitControls';

interface StoryRightMotionPresetSectionProps {
  store: MakerStore;
  preset: StoryMotionPresetDef;
  previewTargetForMotion: StoryAssetPreviewTarget;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onApplyMotionToCharacter: (preset: StoryMotionPresetDef, speed: number, mirror: boolean) => void;
  onAddMotionToChain: (step: StoryMotionChainStep) => void;
}

export const StoryRightMotionPresetSection: React.FC<StoryRightMotionPresetSectionProps> = ({
  store,
  preset,
  previewTargetForMotion,
  onAddAssetToScene,
  onApplyMotionToCharacter,
  onAddMotionToChain,
}) => {
  const [presetSpeed, setPresetSpeed] = useState(preset.defaultSpeed);
  const [presetBlendIn, setPresetBlendIn] = useState(0.28);
  const [presetBlendOut, setPresetBlendOut] = useState(0.25);
  const [presetMirror, setPresetMirror] = useState(false);
  const [presetLoop, setPresetLoop] = useState(true);
  const [presetMask, setPresetMask] = useState<StoryAnimLayerMask>('fullBody');
  const [presetAutoTravel, setPresetAutoTravel] = useState(true);
  const [presetWalkGait, setPresetWalkGait] = useState<StoryWalkGaitSettings>({
    ...DEFAULT_STORY_WALK_GAIT,
  });
  const isLocoPreset = isLocomotionSlot(preset.slot);

  useEffect(() => {
    setPresetSpeed(preset.defaultSpeed);
    setPresetBlendIn(0.28);
    setPresetBlendOut(0.25);
    setPresetMirror(false);
    setPresetLoop(true);
    setPresetMask('fullBody');
    setPresetAutoTravel(true);
    setPresetWalkGait({ ...DEFAULT_STORY_WALK_GAIT });
  }, [preset.id, preset.defaultSpeed]);

  return (
    <div className="space-y-3">
      <StoryAssetSquareViewer
        asset={previewTargetForMotion}
        project={store.currentProject}
        currentLevel={store.currentLevel}
        customAssets={store.customAssets}
        onAddAssetToScene={onAddAssetToScene}
        forcedSlot={preset.slot}
        forcedSpeed={presetSpeed}
        forcedMirror={presetMirror}
        forcedWalkGait={isLocoPreset ? presetWalkGait : null}
        hideInlineControls
        hideHeader
      />

      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div>
          <div className="text-xs font-extrabold text-slate-900 dark:text-white">
            {preset.label}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-[#9CB0A3]">
            {preset.category} · {preset.summary}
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

        <label className="space-y-1 text-[10px] font-bold block">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Apply to Body Mask</span>
          <select
            value={presetMask}
            onChange={(e) => setPresetMask(e.target.value as StoryAnimLayerMask)}
            className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
          >
            {LAYER_MASK_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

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

        {isLocoPreset && (
          <StoryWalkGaitControls
            autoTravel={presetAutoTravel}
            gait={presetWalkGait}
            onChangeAutoTravel={setPresetAutoTravel}
            onChangeGait={(nextGait, recSpeed) => {
              setPresetWalkGait(nextGait);
              if (recSpeed !== undefined) setPresetSpeed(recSpeed);
            }}
          />
        )}

        <div className="space-y-1.5 pt-1">
          <button
            type="button"
            onClick={() =>
              onAddMotionToChain({
                id: `chain_${uid()}`,
                presetId: preset.id,
                label: preset.label,
                slot: preset.slot,
                speed: presetSpeed,
                blendIn: presetBlendIn,
                blendOut: presetBlendOut,
                mirror: presetMirror,
                loop: presetLoop,
                bodyMask: presetMask,
                autoTravel: isLocoPreset ? presetAutoTravel : undefined,
                walkGait: isLocoPreset ? { ...presetWalkGait } : undefined,
              })
            }
            className={`w-full py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            <Plus size={13} />
            <span>Add to Motion Chain</span>
          </button>
          <button
            type="button"
            onClick={() => onApplyMotionToCharacter(preset, presetSpeed, presetMirror)}
            className={`w-full py-1.5 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            Set as Active Character Motion
          </button>
        </div>
      </div>
    </div>
  );
};

interface StoryRightAssetPreviewSectionProps {
  store: MakerStore;
  previewAsset: StoryAssetPreviewTarget;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onApplyBackdrop: (backdropId: string) => void;
}

export const StoryRightAssetPreviewSection: React.FC<StoryRightAssetPreviewSectionProps> = ({
  store,
  previewAsset,
  onAddAssetToScene,
  onApplyBackdrop,
}) => (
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

interface StoryRightVisemeSectionProps {
  sceneState: StorySceneState;
  visemeId: string;
  activeCharacter: StorySceneItem | null;
  onUpdateVisemeOverride: (visemeId: string, patch: Partial<MouthShape>) => void;
  onResetVisemeOverride: (visemeId: string) => void;
  onChangeVisemeStrength: (strength: number) => void;
  onSaveVisemeOverride: (visemeId: string) => void;
}

export const StoryRightVisemeSection: React.FC<StoryRightVisemeSectionProps> = ({
  sceneState,
  visemeId,
  activeCharacter,
  onUpdateVisemeOverride,
  onResetVisemeOverride,
  onChangeVisemeStrength,
  onSaveVisemeOverride,
}) => {
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const visemeDef =
    STORY_VISEME_CHART.find((v) => v.id === visemeId) ?? STORY_VISEME_CHART[0];

  const activeVisemeShape = useMemo<MouthShape>(() => {
    const base = getPhoneme(visemeDef.phonemeId).shape;
    const override = sceneState.customVisemeOverrides?.[visemeDef.id] ?? {};
    return { ...NEUTRAL_MOUTH, ...base, ...override };
  }, [visemeDef, sceneState.customVisemeOverrides]);

  return (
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
  );
};
