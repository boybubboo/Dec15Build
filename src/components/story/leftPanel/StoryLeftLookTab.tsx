import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Camera, Crop, Image as ImageIcon, Sparkles, Sun } from 'lucide-react';
import type { StoryLookSettings, StoryRenderStyle, StorySceneState } from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  resolveStoryFrameAspect,
  STORY_ASPECT_PRESETS,
  STORY_INSTAGRAM_VARIANTS,
  STORY_LOOK_PRESETS,
  type StoryCameraFramingPreset,
} from '../storyHelpers';
import { CompactSliderRow } from './StoryLeftShared';

export interface StoryLeftLookTabProps {
  sceneState: StorySceneState;
  activeViewportFov: number;
  onApplyLookPreset: (presetId: string) => void;
  onUpdateLook: (patch: Partial<StoryLookSettings>) => void;
  onApplyCameraFraming: (preset: StoryCameraFramingPreset) => void;
  onChangeActiveFov: (fov: number) => void;
}

export const StoryLeftLookTab: React.FC<StoryLeftLookTabProps> = ({
  sceneState,
  activeViewportFov,
  onApplyLookPreset,
  onUpdateLook,
  onApplyCameraFraming,
  onChangeActiveFov,
}) => {
  const customW = sceneState.look.customAspectWidth ?? 16;
  const customH = sceneState.look.customAspectHeight ?? 9;
  const [customWDraft, setCustomWDraft] = useState(String(customW));
  const [customHDraft, setCustomHDraft] = useState(String(customH));

  useEffect(() => {
    setCustomWDraft(String(customW));
  }, [customW]);

  useEffect(() => {
    setCustomHDraft(String(customH));
  }, [customH]);

  return (
  <div className="space-y-4">
    {/* Lighting & Atmosphere Presets */}
    <section className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <Sun size={13} />
        <span>Lighting &amp; Atmosphere Presets</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {STORY_LOOK_PRESETS.map((preset) => {
          const active = sceneState.look.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyLookPreset(preset.id)}
              className={`p-2 rounded-xl border-2 text-left space-y-1.5 transition-colors ${
                active
                  ? 'bg-[#F3C454]/20 border-[#F3C454]'
                  : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/70'
              }`}
            >
              <div
                className="h-5 w-full rounded-lg border border-[#365B43]"
                style={{
                  background: `linear-gradient(120deg, ${preset.swatchA}, ${preset.swatchB})`,
                }}
              />
              <div>
                <div className="text-xs font-extrabold leading-tight">{preset.label}</div>
                <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] truncate">
                  {preset.summary}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>

    {/* Quick Environment Controls */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        Environment Controls
      </div>
      <CompactSliderRow
        label="Sun / Key Angle"
        value={sceneState.look.sunAngleDeg}
        min={0}
        max={360}
        step={2}
        unit="°"
        onChange={(sunAngleDeg) => onUpdateLook({ sunAngleDeg })}
      />
      <CompactSliderRow
        label="Exposure / Brightness"
        value={sceneState.look.exposure}
        min={0.4}
        max={2.2}
        step={0.05}
        onChange={(exposure) => onUpdateLook({ exposure })}
      />
      <CompactSliderRow
        label="Ambient Fill"
        value={sceneState.look.ambientFill}
        min={0.1}
        max={2.0}
        step={0.05}
        onChange={(ambientFill) => onUpdateLook({ ambientFill })}
      />
      <CompactSliderRow
        label="Fog / Depth"
        value={sceneState.look.fogDensity}
        min={0}
        max={1}
        step={0.02}
        onChange={(fogDensity) => onUpdateLook({ fogDensity })}
      />
    </section>

    {/* Volumetric Sun Shafts, Bloom & Vignette */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <Sparkles size={13} />
        <span>Atmosphere &amp; Glow</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onUpdateLook({ godRaysEnabled: !(sceneState.look.godRaysEnabled ?? false) })
          }
          className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            sceneState.look.godRaysEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          Sun Shafts: {sceneState.look.godRaysEnabled ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateLook({ bloomEnabled: !(sceneState.look.bloomEnabled ?? false) })
          }
          className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            sceneState.look.bloomEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          Bloom Glow: {sceneState.look.bloomEnabled ? 'On' : 'Off'}
        </button>
      </div>

      {sceneState.look.godRaysEnabled && (
        <CompactSliderRow
          label="Shaft Intensity"
          value={sceneState.look.godRaysIntensity ?? 0.85}
          min={0.1}
          max={1.5}
          step={0.05}
          onChange={(godRaysIntensity) => onUpdateLook({ godRaysIntensity })}
        />
      )}

      {sceneState.look.bloomEnabled && (
        <CompactSliderRow
          label="Bloom Strength"
          value={sceneState.look.bloomIntensity ?? 0.35}
          min={0.05}
          max={1.2}
          step={0.05}
          onChange={(bloomIntensity) => onUpdateLook({ bloomIntensity })}
        />
      )}

      <button
        type="button"
        onClick={() =>
          onUpdateLook({ vignetteEnabled: !(sceneState.look.vignetteEnabled ?? true) })
        }
        className={`w-full py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
          sceneState.look.vignetteEnabled !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
        }`}
      >
        Cinematic Vignette: {sceneState.look.vignetteEnabled !== false ? 'On' : 'Off'}
      </button>
    </section>

    {/* Camera & Framing */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <Camera size={13} />
        <span>Camera Framing Helpers</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            { id: 'wide', label: 'Wide' },
            { id: 'medium', label: 'Medium' },
            { id: 'closeup', label: 'Close-Up' },
            { id: 'lowAngle', label: 'Low Angle' },
          ] as const
        ).map((cam) => (
          <button
            key={cam.id}
            type="button"
            onClick={() => onApplyCameraFraming(cam.id)}
            className={`py-1.5 px-2 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            {cam.label}
          </button>
        ))}
      </div>
      <CompactSliderRow
        label="Field of View (FOV)"
        value={activeViewportFov}
        min={20}
        max={90}
        step={1}
        unit="°"
        onChange={onChangeActiveFov}
      />

      {/* Aspect Framing */}
      {(() => {
        const activeAspect = sceneState.look.aspectPreset ?? 'free';
        const activeIgVariant = sceneState.look.instagramVariant ?? '4:5';
        const resolved = resolveStoryFrameAspect(sceneState.look);
        const isSolidMatte = (sceneState.look.framingMatteOpacity ?? 0.72) >= 0.95;

        return (
          <div className="pt-2.5 border-t border-[#365B43]/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                <Crop size={12} />
                <span>Framing</span>
              </div>
              <span className="text-[10px] font-mono font-extrabold text-emerald-900/80 dark:text-[#9CB0A3] tabular-nums">
                {resolved.label}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {STORY_ASPECT_PRESETS.map((preset) => {
                const isSelected = activeAspect === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.hint}
                    onClick={() => onUpdateLook({ aspectPreset: preset.id })}
                    className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      isSelected ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {activeAspect === 'instagram' && (
              <div className="grid grid-cols-3 gap-1">
                {STORY_INSTAGRAM_VARIANTS.map((variant) => {
                  const isSelected = activeIgVariant === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() =>
                        onUpdateLook({
                          aspectPreset: 'instagram',
                          instagramVariant: variant.id,
                        })
                      }
                      className={`py-1 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        isSelected ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                      }`}
                    >
                      {variant.label}
                    </button>
                  );
                })}
              </div>
            )}

            {activeAspect === 'custom' && (
              <div className="flex items-center gap-1.5">
                <label className="flex-1 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E4EFE2] dark:bg-[#0B1510] border border-[#365B43]">
                  <span className="text-[10px] font-black text-emerald-900/80 dark:text-[#9CB0A3]">
                    W
                  </span>
                  <input
                    type="number"
                    min={0.1}
                    max={9999}
                    step="any"
                    aria-label="Custom frame width ratio"
                    value={customWDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setCustomWDraft(raw);
                      const val = parseFloat(raw);
                      if (Number.isFinite(val) && val > 0) {
                        onUpdateLook({ customAspectWidth: val });
                      }
                    }}
                    onBlur={() => {
                      const val = parseFloat(customWDraft);
                      if (!Number.isFinite(val) || val <= 0) {
                        setCustomWDraft(String(customW));
                      }
                    }}
                    className="w-full min-w-0 bg-transparent text-xs font-extrabold tabular-nums text-emerald-950 dark:text-[#F3F5FA] focus:outline-none"
                  />
                </label>
                <span className="text-xs font-black text-emerald-900/70 dark:text-[#9CB0A3]">:</span>
                <label className="flex-1 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E4EFE2] dark:bg-[#0B1510] border border-[#365B43]">
                  <span className="text-[10px] font-black text-emerald-900/80 dark:text-[#9CB0A3]">
                    H
                  </span>
                  <input
                    type="number"
                    min={0.1}
                    max={9999}
                    step="any"
                    aria-label="Custom frame height ratio"
                    value={customHDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setCustomHDraft(raw);
                      const val = parseFloat(raw);
                      if (Number.isFinite(val) && val > 0) {
                        onUpdateLook({ customAspectHeight: val });
                      }
                    }}
                    onBlur={() => {
                      const val = parseFloat(customHDraft);
                      if (!Number.isFinite(val) || val <= 0) {
                        setCustomHDraft(String(customH));
                      }
                    }}
                    className="w-full min-w-0 bg-transparent text-xs font-extrabold tabular-nums text-emerald-950 dark:text-[#F3F5FA] focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  title="Swap width and height"
                  aria-label="Swap custom framing orientation"
                  onClick={() =>
                    onUpdateLook({
                      customAspectWidth: customH,
                      customAspectHeight: customW,
                    })
                  }
                  className={`p-1.5 rounded-lg ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <ArrowLeftRight size={12} />
                </button>
              </div>
            )}

            {activeAspect !== 'free' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLook({
                      framingRuleOfThirds: !(sceneState.look.framingRuleOfThirds ?? false),
                    })
                  }
                  className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    sceneState.look.framingRuleOfThirds ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  Thirds: {sceneState.look.framingRuleOfThirds ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLook({
                      framingMatteOpacity: isSolidMatte ? 0.72 : 1.0,
                    })
                  }
                  className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    isSolidMatte ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  Matte: {isSolidMatte ? 'Solid' : 'Dim'}
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </section>

    {/* Render / Surface Look */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <ImageIcon size={13} />
        <span>Render / Surface Look</span>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {(
          [
            { id: 'pbr', label: 'Standard PBR' },
            { id: 'matte', label: 'Soft / Matte' },
            { id: 'stylized', label: 'Stylized' },
          ] as { id: StoryRenderStyle; label: string }[]
        ).map((style) => (
          <button
            key={style.id}
            type="button"
            onClick={() => onUpdateLook({ renderStyle: style.id })}
            className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              sceneState.look.renderStyle === style.id
                ? EMBOSSED_TAB_YELLOW
                : EMBOSSED_TAB_DARKER
            }`}
          >
            {style.label}
          </button>
        ))}
      </div>
      <CompactSliderRow
        label="Shadow / Contrast"
        value={sceneState.look.contrast}
        min={0.5}
        max={1.6}
        step={0.05}
        onChange={(contrast) => onUpdateLook({ contrast })}
      />
    </section>
  </div>
  );
};
