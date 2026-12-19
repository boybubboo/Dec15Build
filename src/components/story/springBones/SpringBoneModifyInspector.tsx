import React from 'react';
import { Anchor, Eye, EyeOff, RotateCcw, Sparkles, Trash2, Wind } from 'lucide-react';
import type {
  StorySpringBoneChain,
  StorySpringFalloffCurve,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { SliderNumericPair } from '../rightPanel/StoryRightShared';
import {
  evaluateSpringFalloff,
  resampleSpringPolyline,
  SPRING_BONE_PRESETS,
} from './SpringBoneManager';

interface SpringBoneModifyInspectorProps {
  characterName: string;
  chain: StorySpringBoneChain;
  onUpdateChain: (patch: Partial<StorySpringBoneChain>) => void;
  onResetRestPose: () => void;
  onDeleteChain: () => void;
}

const FALLOFF_OPTIONS: { id: StorySpringFalloffCurve; label: string; desc: string }[] = [
  { id: 'linear', label: 'Linear', desc: 'Even softness root → tip' },
  { id: 'easeIn', label: 'Ease-In (Firm Base)', desc: 'Solid base, soft flowing tip' },
  { id: 'tipWhip', label: 'Tip Whip', desc: 'Firm mid, snappy whip tip' },
];

export const SpringBoneModifyInspector: React.FC<SpringBoneModifyInspectorProps> = ({
  characterName,
  chain,
  onUpdateChain,
  onResetRestPose,
  onDeleteChain,
}) => {
  const handleChangeSegments = (nextSegs: number) => {
    const clamped = Math.max(2, Math.min(12, Math.round(nextSegs)));
    if (clamped === chain.segments) return;
    const resampled = resampleSpringPolyline(chain.jointsLocal, clamped);
    onUpdateChain({
      segments: clamped,
      jointsLocal: resampled,
    });
  };

  // Build mini SVG curve polyline + shaded area for Root -> Tip falloff visualization
  const curveCoords = Array.from({ length: 17 }, (_, i) => {
    const u = i / 16;
    const yVal = evaluateSpringFalloff(u, chain.falloffCurve);
    const x = 6 + u * 108;
    const y = 34 - yVal * 26;
    return { x, y };
  });
  const svgPoints = curveCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const svgAreaPoints = `6,34 ${svgPoints} 114,34`;
  const tipY = curveCoords[curveCoords.length - 1].y;

  return (
    <div className="space-y-3">
      {/* Header & Chain Info */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wind size={13} className="text-[#38BDF8] shrink-0" />
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-900 dark:text-[#38BDF8] truncate">
              Spring Bone · {characterName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onUpdateChain({ visible: !chain.visible })}
            className="p-1 rounded bg-[#15251B] border border-[#365B43] text-[#9CB0A3] hover:text-white"
            title={chain.visible ? 'Hide chain overlay' : 'Show chain overlay'}
          >
            {chain.visible ? <Eye size={11} /> : <EyeOff size={11} />}
          </button>
        </div>

        <label className="block space-y-0.5 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Chain Name</span>
          <input
            type="text"
            value={chain.name}
            onChange={(e) => onUpdateChain({ name: e.target.value })}
            className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#38BDF8]"
          />
        </label>

        {chain.anchorBoneName && (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0B1710]/70 border border-[#365B43]/70 text-[10px] text-[#9CB0A3]">
            <Anchor size={10} className="text-[#F97316] shrink-0" />
            <span className="truncate">
              Anchored to <strong className="text-[#DCE8DC]">{chain.anchorBoneName}</strong>
            </span>
          </div>
        )}

        {/* Segments dynamic resampling stepper */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
            Segments ({chain.jointsLocal.length} joints)
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={chain.segments <= 2}
              onClick={() => handleChangeSegments(chain.segments - 1)}
              className="px-2 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-xs font-black text-[#9CB0A3] hover:text-white disabled:opacity-30"
              aria-label="Decrease segments"
            >
              -
            </button>
            <span className="w-7 text-center text-xs font-mono font-black text-[#F3C454]">
              {chain.segments}
            </span>
            <button
              type="button"
              disabled={chain.segments >= 12}
              onClick={() => handleChangeSegments(chain.segments + 1)}
              className="px-2 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-xs font-black text-[#9CB0A3] hover:text-white disabled:opacity-30"
              aria-label="Increase segments"
            >
              +
            </button>
          </div>
        </div>

        <SliderNumericPair
          label="Influence Radius"
          value={chain.influenceRadius}
          min={0.05}
          max={1.2}
          step={0.02}
          unit="m"
          onChange={(influenceRadius) => onUpdateChain({ influenceRadius })}
        />

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            onClick={onResetRestPose}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <RotateCcw size={10} />
            <span>Reset Rest Pose</span>
          </button>
          <button
            type="button"
            onClick={onDeleteChain}
            className="py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 bg-[#2A1B1B] border border-[#F2545B]/60 text-[#FCA5A5] hover:bg-[#3F2020]"
          >
            <Trash2 size={10} />
            <span>Delete Chain</span>
          </button>
        </div>
      </div>

      {/* Physics Presets */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <Sparkles size={11} />
          <span>Physics Presets</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {SPRING_BONE_PRESETS.map((preset) => {
            const active = chain.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onUpdateChain({
                    presetId: preset.id,
                    stiffness: preset.stiffness,
                    damping: preset.damping,
                    gravity: preset.gravity,
                    windDrag: preset.windDrag,
                    falloffCurve: preset.falloffCurve,
                    influenceRadius: preset.influenceRadius,
                  })
                }
                className={`py-1.5 px-2 rounded-lg text-[10px] font-black transition ${EMBOSSED_TAB_BASE} ${
                  active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Physics Controls */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          Physics (Root → Tip)
        </span>
        <SliderNumericPair
          label="Stiffness"
          value={chain.stiffness}
          min={0}
          max={1}
          step={0.02}
          onChange={(stiffness) => onUpdateChain({ stiffness, presetId: undefined })}
        />
        <SliderNumericPair
          label="Damping"
          value={chain.damping}
          min={0}
          max={1}
          step={0.02}
          onChange={(damping) => onUpdateChain({ damping, presetId: undefined })}
        />
        <SliderNumericPair
          label="Gravity"
          value={chain.gravity}
          min={-1}
          max={1}
          step={0.02}
          onChange={(gravity) => onUpdateChain({ gravity, presetId: undefined })}
        />
        <SliderNumericPair
          label="Wind / Drag"
          value={chain.windDrag}
          min={0}
          max={1}
          step={0.02}
          onChange={(windDrag) => onUpdateChain({ windDrag, presetId: undefined })}
        />
      </div>

      {/* Root-to-Tip Falloff Curve */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            Root → Tip Falloff
          </span>
          <span className="text-[9px] font-bold text-[#9CB0A3]">Firm Base → Free Tip</span>
        </div>

        <div className="rounded-lg bg-[#0B1710] border border-[#365B43]/70 p-1.5 space-y-1">
          <svg viewBox="0 0 120 40" className="w-full h-11 overflow-visible">
            <line
              x1="6"
              y1="34"
              x2="114"
              y2="34"
              stroke="#365B43"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <polygon points={svgAreaPoints} fill="#38BDF8" fillOpacity="0.14" />
            <polyline
              fill="none"
              stroke="#38BDF8"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={svgPoints}
            />
            <rect x="3.5" y="5.5" width="5" height="5" rx="1" fill="#F97316" />
            <circle cx="114" cy={tipY} r="2.8" fill="#38BDF8" />
          </svg>
          <div className="flex items-center justify-between text-[8.5px] font-bold px-1">
            <span className="text-[#F97316]">Root · Firm</span>
            <span className="text-[#7DD3FC]">Tip · Free Sway</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {FALLOFF_OPTIONS.map((opt) => {
            const active = chain.falloffCurve === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateChain({ falloffCurve: opt.id, presetId: undefined })}
                title={opt.desc}
                className={`py-1 px-1 rounded-lg text-[9px] font-black border leading-tight ${
                  active
                    ? 'bg-[#0C4A6E] text-[#7DD3FC] border-[#38BDF8]'
                    : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#9CB0A3] border-[#365B43]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <p className="text-[9px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
          Drag any cyan handle or the orange root cube in 3D, or click a handle to use the 3-axis translate gizmo after orbiting.
        </p>
      </div>
    </div>
  );
};
