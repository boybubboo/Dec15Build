import React, { useState } from 'react';
import {
  Camera,
  Film,
  Loader2,
  Play,
  Sparkles,
  Square,
  User,
} from 'lucide-react';
import type {
  StorySceneItem,
  StorySceneState,
  StoryStoryboardShot,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  STORY_EXPRESSION_PRESETS,
  STORY_MOTION_PRESETS,
} from '../storyHelpers';
import { PIN_LOCOMOTION_OPTIONS } from '../storyPinPathPlanner';
import { refineStoryboardShot } from '../storyStoryboarder';
import { SliderNumericPair } from './StoryRightShared';

interface StoryRightStoryboardShotSectionProps {
  sceneState: StorySceneState;
  shot: StoryStoryboardShot;
  characters: StorySceneItem[];
  isPreviewingShot: boolean;
  onTogglePreviewShot: () => void;
  onCaptureShotThumb: (shotId: string) => void;
  onUpdateShot: (shotId: string, patch: Partial<StoryStoryboardShot>) => void;
}

export const StoryRightStoryboardShotSection: React.FC<
  StoryRightStoryboardShotSectionProps
> = ({
  sceneState,
  shot,
  characters,
  isPreviewingShot,
  onTogglePreviewShot,
  onCaptureShotThumb,
  onUpdateShot,
}) => {
  const [refineText, setRefineText] = useState('');
  const [isRefining, setIsRefining] = useState(false);

  const isLoco =
    shot.motionPresetId === 'mot_walk' ||
    shot.motionPresetId === 'mot_walk_brisk' ||
    shot.motionPresetId === 'mot_run' ||
    shot.motionPresetId === 'mot_sprint';

  const handleRefine = async () => {
    const instr = refineText.trim();
    if (!instr) return;
    setIsRefining(true);
    try {
      const updated = await refineStoryboardShot(shot, instr, sceneState);
      onUpdateShot(shot.id, updated);
      setRefineText('');
    } finally {
      setIsRefining(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Shot Header + Preview + Capture Thumb */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] flex items-center gap-1.5">
            <Film size={12} />
            <span>Shot Breakdown</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onCaptureShotThumb(shot.id)}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              title="Snapshot current 3D viewport onto this shot card"
            >
              <Camera size={10} />
              <span>Thumb</span>
            </button>
            <button
              type="button"
              onClick={onTogglePreviewShot}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
                isPreviewingShot ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
              }`}
              title="Preview this shot's motion & framing in the 3D viewport"
            >
              {isPreviewingShot ? <Square size={10} /> : <Play size={10} />}
              <span>{isPreviewingShot ? 'Stop' : 'Preview'}</span>
            </button>
          </div>
        </div>

        <input
          type="text"
          value={shot.title}
          onChange={(e) => onUpdateShot(shot.id, { title: e.target.value })}
          className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-extrabold focus:outline-none focus:border-[#F3C454]"
        />

        <textarea
          rows={2}
          value={shot.beatSummary}
          onChange={(e) => onUpdateShot(shot.id, { beatSummary: e.target.value })}
          className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-[11px] font-medium resize-none focus:outline-none"
        />

        <SliderNumericPair
          label="Shot Duration"
          value={shot.durationSec}
          min={1}
          max={15}
          step={0.1}
          unit="s"
          onChange={(durationSec) => onUpdateShot(shot.id, { durationSec })}
        />
      </div>

      {/* Camera Setup */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="text-[11px] font-black uppercase tracking-wider text-sky-900 dark:text-[#7DD3FC] flex items-center gap-1.5">
          <Camera size={12} />
          <span>Camera Setup</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Framing</span>
            <select
              value={shot.cameraFraming}
              onChange={(e) =>
                onUpdateShot(shot.id, {
                  cameraFraming: e.target.value as StoryStoryboardShot['cameraFraming'],
                })
              }
              className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
            >
              <option value="wide">Wide</option>
              <option value="medium">Medium</option>
              <option value="closeup">Close-Up</option>
              <option value="lowAngle">Low Angle</option>
            </select>
          </label>

          <label className="space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Angle</span>
            <select
              value={shot.cameraSide}
              onChange={(e) =>
                onUpdateShot(shot.id, {
                  cameraSide: e.target.value as StoryStoryboardShot['cameraSide'],
                })
              }
              className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
            >
              <option value="front">Front</option>
              <option value="threeQuarter">3/4 Angle</option>
              <option value="side">Side Profile</option>
              <option value="behind">Behind / OTS</option>
            </select>
          </label>
        </div>

        <label className="flex items-center justify-between gap-2 text-[10px] font-bold cursor-pointer">
          <span className="text-slate-700 dark:text-[#DCE8DC]">Follow Moving Character</span>
          <input
            type="checkbox"
            checked={shot.cameraFollow}
            onChange={(e) => onUpdateShot(shot.id, { cameraFollow: e.target.checked })}
            className="accent-[#38BDF8]"
          />
        </label>
      </div>

      {/* Actor Motion, Emotion & Dialogue */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#86EFAC] flex items-center gap-1.5">
          <User size={12} />
          <span>Acting &amp; Emotion</span>
        </div>

        {characters.length > 0 && (
          <label className="block space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Character</span>
            <select
              value={shot.characterId ?? characters[0].id}
              onChange={(e) => {
                const c = characters.find((ch) => ch.id === e.target.value);
                onUpdateShot(shot.id, {
                  characterId: c?.id ?? null,
                  characterName: c?.name ?? 'Character',
                });
              }}
              className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {sceneState.items.some((i) => i.kind === 'object' && i.visible) && (
          <div className="space-y-2">
            <label className="block space-y-1 text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Target Prop (Walk To / Sit On)</span>
              <select
                value={shot.targetPropId ?? ''}
                onChange={(e) => {
                  const p = sceneState.items.find((it) => it.id === e.target.value);
                  const isSit = shot.motionPresetId === 'mot_sit';
                  onUpdateShot(shot.id, {
                    targetPropId: p?.id ?? null,
                    targetPropName: p?.name ?? null,
                    propSide: p ? (shot.propSide ?? (isSit ? 'onTop' : 'front')) : undefined,
                  });
                }}
                className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
              >
                <option value="">None (In Place)</option>
                {sceneState.items
                  .filter((i) => i.kind === 'object' && i.visible)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>

            {shot.targetPropId && (
              <div className="p-2 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#15251B]/70 border border-[#365B43]/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
                    Prop Placement
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateShot(shot.id, { propOffset: [0, 0, 0] })}
                    className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#D7E6D5] dark:bg-[#1E3527] text-slate-700 dark:text-[#B9D1C2] hover:opacity-90"
                  >
                    Reset Offset
                  </button>
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      ['onTop', 'On Top'],
                      ['front', 'Front'],
                      ['behind', 'Behind'],
                      ['left', 'Left'],
                      ['right', 'Right'],
                    ] as const
                  ).map(([side, label]) => {
                    const active = (shot.propSide ?? (shot.motionPresetId === 'mot_sit' ? 'onTop' : 'front')) === side;
                    return (
                      <button
                        key={side}
                        type="button"
                        onClick={() => onUpdateShot(shot.id, { propSide: side })}
                        className={`px-1 py-1 rounded text-[9px] font-bold border transition ${
                          active
                            ? 'bg-[#2E7D52] text-white border-[#1E5638]'
                            : 'bg-[#F3F8F1] dark:bg-[#0F1B14] text-slate-700 dark:text-[#9CB0A3] border-[#365B43]/50'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <SliderNumericPair
                    label="Height (Y)"
                    value={shot.propOffset?.[1] ?? 0}
                    min={-1}
                    max={1}
                    step={0.02}
                    onChange={(y) => {
                      const prev = shot.propOffset ?? [0, 0, 0];
                      onUpdateShot(shot.id, { propOffset: [prev[0], y, prev[2]] });
                    }}
                  />
                  <SliderNumericPair
                    label="Fwd / Back (Z)"
                    value={shot.propOffset?.[2] ?? 0}
                    min={-1}
                    max={1}
                    step={0.02}
                    onChange={(z) => {
                      const prev = shot.propOffset ?? [0, 0, 0];
                      onUpdateShot(shot.id, { propOffset: [prev[0], prev[1], z] });
                    }}
                  />
                  <SliderNumericPair
                    label="Left / Right (X)"
                    value={shot.propOffset?.[0] ?? 0}
                    min={-1}
                    max={1}
                    step={0.02}
                    onChange={(x) => {
                      const prev = shot.propOffset ?? [0, 0, 0];
                      onUpdateShot(shot.id, { propOffset: [x, prev[1], prev[2]] });
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Motion</span>
            <select
              value={shot.motionPresetId}
              onChange={(e) => onUpdateShot(shot.id, { motionPresetId: e.target.value })}
              className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
            >
              {STORY_MOTION_PRESETS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Emotion</span>
            <select
              value={shot.expressionId}
              onChange={(e) => onUpdateShot(shot.id, { expressionId: e.target.value })}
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

        {isLoco && (
          <label className="block space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Walk Style</span>
            <select
              value={shot.walkStyle ?? 'casual'}
              onChange={(e) => onUpdateShot(shot.id, { walkStyle: e.target.value })}
              className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
            >
              {PIN_LOCOMOTION_OPTIONS.filter((o) => o.slot === 'walk').map((g) => (
                <option key={g.id} value={g.gaitId ?? g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <SliderNumericPair
          label="Motion Speed"
          value={shot.motionSpeed}
          min={0.5}
          max={1.8}
          step={0.05}
          unit="x"
          onChange={(motionSpeed) => onUpdateShot(shot.id, { motionSpeed })}
        />

        <div className="grid grid-cols-2 gap-2">
          <SliderNumericPair
            label="Head Tilt L/R"
            value={shot.headTiltLRDeg ?? 0}
            min={-40}
            max={40}
            step={1}
            unit="°"
            onChange={(headTiltLRDeg) => onUpdateShot(shot.id, { headTiltLRDeg })}
          />
          <SliderNumericPair
            label="Head Turn L/R"
            value={shot.headTurnLRDeg ?? 0}
            min={-65}
            max={65}
            step={1}
            unit="°"
            onChange={(headTurnLRDeg) => onUpdateShot(shot.id, { headTurnLRDeg })}
          />
        </div>

        <label className="block space-y-1 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Dialogue Line</span>
          <input
            type="text"
            value={shot.dialogueText ?? ''}
            onChange={(e) => onUpdateShot(shot.id, { dialogueText: e.target.value })}
            placeholder="Optional spoken line..."
            className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-medium focus:outline-none"
          />
        </label>
      </div>

      {/* Per-Shot AI Refine */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-1.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-[#F3C454] flex items-center gap-1">
          <Sparkles size={11} />
          <span>Refine This Shot (AI)</span>
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={refineText}
            onChange={(e) => setRefineText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleRefine();
            }}
            placeholder="e.g. Low angle, smirk, slower walk..."
            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-[11px] focus:outline-none"
          />
          <button
            type="button"
            disabled={isRefining || !refineText.trim()}
            onClick={() => void handleRefine()}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            {isRefining ? <Loader2 size={11} className="animate-spin" /> : <span>Refine</span>}
          </button>
        </div>
      </div>
    </div>
  );
};
