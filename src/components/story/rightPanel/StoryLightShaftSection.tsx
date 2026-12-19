import React from 'react';
import {
  ArrowUpDown,
  Crosshair,
  Plus,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type { StoryLightShaft, StorySceneItem } from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { SliderNumericPair, Vec3Inputs } from './StoryRightShared';

const SHAFT_COLOR_SWATCHES = [
  { hex: '#FFE6A8', label: 'Warm Sun' },
  { hex: '#FFBE76', label: 'Golden Hour' },
  { hex: '#C7E2FF', label: 'Cool Window' },
  { hex: '#A8C4FF', label: 'Moonlight' },
  { hex: '#B8F2C8', label: 'Forest Glade' },
  { hex: '#FFD090', label: 'Lamp / Bulb' },
];

export interface StoryShaftDrawState {
  shaftId: string;
  step: 'target' | 'source';
  targetPos?: [number, number, number];
}

interface StoryLightShaftSectionProps {
  characterItem: StorySceneItem;
  shafts: StoryLightShaft[];
  shaftDrawState: StoryShaftDrawState | null;
  onAddShaftForCharacter: (charId: string) => void;
  onUpdateShaft: (id: string, patch: Partial<StoryLightShaft>) => void;
  onDeleteShaft: (id: string) => void;
  onStartDrawShaft: (shaftId: string) => void;
  onCancelDrawShaft: () => void;
}

export const StoryLightShaftSection: React.FC<StoryLightShaftSectionProps> = ({
  characterItem,
  shafts,
  shaftDrawState,
  onAddShaftForCharacter,
  onUpdateShaft,
  onDeleteShaft,
  onStartDrawShaft,
  onCancelDrawShaft,
}) => {
  const charShafts = shafts.filter((s) => s.anchorItemId === characterItem.id);

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <Sparkles size={12} />
          <span>Light Shaft &amp; Dust</span>
        </div>
        <button
          type="button"
          onClick={() => onAddShaftForCharacter(characterItem.id)}
          className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
        >
          <Plus size={11} />
          <span>{charShafts.length === 0 ? 'Add Shaft' : 'Add Another'}</span>
        </button>
      </div>

      {charShafts.length === 0 ? (
        <p className="text-[11px] leading-snug text-slate-600 dark:text-[#9CB0A3]">
          Add a shaped volumetric light shaft for <span className="font-bold text-slate-900 dark:text-white">{characterItem.name}</span>—follow the sun or draw a custom beam from target up to any window or lamp.
        </p>
      ) : (
        <div className="space-y-2.5">
          {charShafts.map((shaft) => {
            const isDrawingThis = shaftDrawState?.shaftId === shaft.id;
            return (
              <div
                key={shaft.id}
                className="p-2 rounded-lg bg-[#C4D9C1]/70 dark:bg-[#132319] border border-[#365B43] space-y-2"
              >
                {/* Header */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={shaft.name}
                    onChange={(e) => onUpdateShaft(shaft.id, { name: e.target.value })}
                    className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateShaft(shaft.id, { enabled: !shaft.enabled })}
                    className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
                      shaft.enabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    {shaft.enabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteShaft(shaft.id)}
                    title="Delete light shaft"
                    aria-label="Delete light shaft"
                    className="p-1 rounded border border-[#8A3A3A]/70 bg-[#3C1B1B]/60 text-[#FF9B9B] hover:text-white"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>

                {/* Source Mode */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (isDrawingThis) onCancelDrawShaft();
                      onUpdateShaft(shaft.id, { sourceMode: 'sun' });
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                      shaft.sourceMode === 'sun' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                    }`}
                  >
                    <Sun size={11} />
                    <span>Follow Sun</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShaft(shaft.id, { sourceMode: 'customLine' })
                    }
                    className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                      shaft.sourceMode === 'customLine' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                    }`}
                  >
                    <Crosshair size={11} />
                    <span>Custom Line</span>
                  </button>
                </div>

                {/* Custom Line Draw Controls */}
                {shaft.sourceMode === 'customLine' && (
                  <div className="space-y-2 p-2 rounded-lg bg-[#D6E5D3]/70 dark:bg-[#0B1610] border border-[#365B43]/80">
                    {isDrawingThis ? (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-black text-amber-950 dark:text-[#F3C454]">
                          {shaftDrawState.step === 'target'
                            ? 'Step 1: Click where the light lands (Target)'
                            : 'Step 2: Click up where the light comes from (Source)'}
                        </div>
                        <button
                          type="button"
                          onClick={onCancelDrawShaft}
                          className={`w-full py-1.5 rounded-lg text-[10px] font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                        >
                          Cancel Drawing
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onStartDrawShaft(shaft.id)}
                          className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                        >
                          <Crosshair size={11} />
                          <span>Draw Shaft Line</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateShaft(shaft.id, {
                              targetPos: shaft.sourcePos,
                              sourcePos: shaft.targetPos,
                            })
                          }
                          className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                        >
                          <ArrowUpDown size={11} />
                          <span>Swap Ends</span>
                        </button>
                      </div>
                    )}

                    <Vec3Inputs
                      label="Target (Lands Here)"
                      value={shaft.targetPos}
                      step={0.2}
                      onChange={(targetPos) => onUpdateShaft(shaft.id, { targetPos })}
                    />
                    <Vec3Inputs
                      label="Source (Comes From)"
                      value={shaft.sourcePos}
                      step={0.2}
                      onChange={(sourcePos) => onUpdateShaft(shaft.id, { sourcePos })}
                    />
                  </div>
                )}

                {/* Color Picker + Swatches */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                    Shaft Color
                  </span>
                  <div className="flex items-center gap-1">
                    {SHAFT_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        aria-label={`Set shaft color to ${sw.label}`}
                        onClick={() => onUpdateShaft(shaft.id, { color: sw.hex })}
                        className={`w-4 h-4 rounded border transition-transform hover:scale-110 ${
                          shaft.color.toLowerCase() === sw.hex.toLowerCase()
                            ? 'border-[#F3C454] scale-110'
                            : 'border-[#365B43]'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom shaft color"
                      value={shaft.color}
                      onChange={(e) => onUpdateShaft(shaft.id, { color: e.target.value })}
                      className="w-6 h-5 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                    />
                  </div>
                </div>

                {/* Shape & Intensity */}
                <SliderNumericPair
                  label="Strength"
                  value={shaft.intensity}
                  min={0.05}
                  max={2.0}
                  step={0.05}
                  onChange={(intensity) => onUpdateShaft(shaft.id, { intensity })}
                />
                <SliderNumericPair
                  label="Source Size"
                  value={shaft.sourceRadius}
                  min={0.06}
                  max={4.5}
                  step={0.05}
                  unit="m"
                  onChange={(sourceRadius) => onUpdateShaft(shaft.id, { sourceRadius })}
                />
                <SliderNumericPair
                  label="Target Size"
                  value={shaft.targetRadius}
                  min={0.15}
                  max={8.0}
                  step={0.05}
                  unit="m"
                  onChange={(targetRadius) => onUpdateShaft(shaft.id, { targetRadius })}
                />
                {shaft.sourceMode === 'sun' && (
                  <SliderNumericPair
                    label="Length"
                    value={shaft.length}
                    min={2}
                    max={28}
                    step={0.5}
                    unit="m"
                    onChange={(length) => onUpdateShaft(shaft.id, { length })}
                  />
                )}
                <SliderNumericPair
                  label="Falloff"
                  value={shaft.falloff}
                  min={0.25}
                  max={2.8}
                  step={0.05}
                  onChange={(falloff) => onUpdateShaft(shaft.id, { falloff })}
                />
                <SliderNumericPair
                  label="Edge Softness"
                  value={shaft.edgeSoftness}
                  min={0.6}
                  max={4.0}
                  step={0.05}
                  onChange={(edgeSoftness) => onUpdateShaft(shaft.id, { edgeSoftness })}
                />

                {/* Dapple, Randomness & Cluster */}
                <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
                  <SliderNumericPair
                    label="Dapple"
                    value={shaft.dappleAmount}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(dappleAmount) => onUpdateShaft(shaft.id, { dappleAmount })}
                  />
                  <SliderNumericPair
                    label="Dapple Detail"
                    value={shaft.dappleScale}
                    min={1}
                    max={12}
                    step={1}
                    onChange={(dappleScale) => onUpdateShaft(shaft.id, { dappleScale })}
                  />
                  <SliderNumericPair
                    label="Randomness"
                    value={shaft.randomness}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(randomness) => onUpdateShaft(shaft.id, { randomness })}
                  />
                  <SliderNumericPair
                    label="Shaft Cluster"
                    value={shaft.shaftCount}
                    min={1}
                    max={7}
                    step={1}
                    onChange={(shaftCount) => onUpdateShaft(shaft.id, { shaftCount })}
                  />
                </div>

                {/* Dust Motes */}
                <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
                  <button
                    type="button"
                    onClick={() => onUpdateShaft(shaft.id, { dustEnabled: !shaft.dustEnabled })}
                    className={`w-full py-1.5 px-2 rounded-lg text-[10px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                      shaft.dustEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    <span>Dust Motes</span>
                    <span>{shaft.dustEnabled ? 'On' : 'Off'}</span>
                  </button>

                  {shaft.dustEnabled && (
                    <div className="space-y-2">
                      <SliderNumericPair
                        label="Dust Amount"
                        value={shaft.dustDensity}
                        min={0.05}
                        max={2.0}
                        step={0.05}
                        onChange={(dustDensity) => onUpdateShaft(shaft.id, { dustDensity })}
                      />
                      <SliderNumericPair
                        label="Dust Size (Fine ↔ Thick)"
                        value={shaft.dustSize}
                        min={0.12}
                        max={1.8}
                        step={0.02}
                        onChange={(dustSize) => onUpdateShaft(shaft.id, { dustSize })}
                      />
                      <SliderNumericPair
                        label="Flight Speed"
                        value={shaft.dustSpeed}
                        min={0}
                        max={2.5}
                        step={0.05}
                        onChange={(dustSpeed) => onUpdateShaft(shaft.id, { dustSpeed })}
                      />
                      <SliderNumericPair
                        label="Random Drift"
                        value={shaft.dustRandomness}
                        min={0}
                        max={2.0}
                        step={0.05}
                        onChange={(dustRandomness) => onUpdateShaft(shaft.id, { dustRandomness })}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShaft(shaft.id, {
                            dustConfineToShaft: !shaft.dustConfineToShaft,
                          })
                        }
                        className={`w-full py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                          shaft.dustConfineToShaft ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                        }`}
                      >
                        Keep Dust Inside Shaft: {shaft.dustConfineToShaft ? 'On' : 'Off'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
