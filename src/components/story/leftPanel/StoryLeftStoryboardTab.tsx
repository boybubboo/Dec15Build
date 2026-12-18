import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Clapperboard,
  FileText,
  Film,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  StorySceneState,
  StoryStoryboardDraft,
  StoryStoryboardShot,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { STORY_EXPRESSION_PRESETS, STORY_MOTION_PRESETS } from '../storyHelpers';
import { generateStoryboardFromScript } from '../storyStoryboarder';

interface StoryLeftStoryboardTabProps {
  sceneState: StorySceneState;
  draft: StoryStoryboardDraft;
  selectedShotId: string | null;
  onUpdateDraft: (next: StoryStoryboardDraft) => void;
  onSelectShot: (shotId: string) => void;
  onAndAction: () => void;
}

const SAMPLE_SCRIPT = `Our hero strolls into the clearing, looking around with a curious smirk.
Suddenly he spots something shiny and gasps in surprise!
He laughs, waves warmly toward the camera, and says: "Well, that wasn't part of the plan!"`;

export const StoryLeftStoryboardTab: React.FC<StoryLeftStoryboardTabProps> = ({
  sceneState,
  draft,
  selectedShotId,
  onUpdateDraft,
  onSelectShot,
  onAndAction,
}) => {
  const [subTab, setSubTab] = useState<'script' | 'board'>(
    draft.shots.length > 0 ? 'board' : 'script'
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleGenerateStoryboard = async () => {
    const trimmed = draft.scriptText.trim();
    if (!trimmed) return;
    setIsGenerating(true);
    setStatusNote(null);
    try {
      const res = await generateStoryboardFromScript(trimmed, sceneState);
      onUpdateDraft({
        scriptText: draft.scriptText,
        shots: res.shots,
      });
      setStatusNote(res.note ?? null);
      setSubTab('board');
      if (res.shots[0]) {
        onSelectShot(res.shots[0].id);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const moveShot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.shots.length) return;
    const next = [...draft.shots];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed);
    onUpdateDraft({ ...draft, shots: next });
  };

  const deleteShot = (shotId: string) => {
    const next = draft.shots.filter((s) => s.id !== shotId);
    onUpdateDraft({ ...draft, shots: next });
  };

  const addBlankShot = () => {
    const chars = sceneState.items.filter((i) => i.kind === 'character');
    const c = chars[0] ?? null;
    const newShot: StoryStoryboardShot = {
      id: `shot_${uid()}`,
      title: `Shot ${draft.shots.length + 1} · New Beat`,
      beatSummary: 'Character reacts and holds pose',
      durationSec: 2.5,
      characterId: c?.id ?? null,
      characterName: c?.name ?? 'Character',
      motionPresetId: 'mot_idle',
      motionSpeed: 1.0,
      expressionId: 'neutral',
      cameraFraming: 'medium',
      cameraSide: 'front',
      cameraFollow: false,
      lookAtTargetName: 'camera',
    };
    onUpdateDraft({ ...draft, shots: [...draft.shots, newShot] });
    onSelectShot(newShot.id);
  };

  const clearShot = (idx: number) => {
    const prev = idx > 0 ? draft.shots[idx - 1] : null;
    const cur = draft.shots[idx];
    if (!cur) return;
    const cleared: StoryStoryboardShot = {
      id: cur.id,
      title: `Shot ${idx + 1} · Manual`,
      beatSummary: cur.beatSummary,
      durationSec: cur.durationSec,
      characterId: prev?.characterId ?? cur.characterId,
      characterName: prev?.characterName ?? cur.characterName,
      targetPropId: prev?.targetPropId ?? cur.targetPropId ?? null,
      targetPropName: prev?.targetPropName ?? cur.targetPropName ?? null,
      propSide: prev?.propSide ?? 'front',
      propOffset: prev?.propOffset ? [...prev.propOffset] : [0, 0, 0],
      motionPresetId: prev?.motionPresetId === 'mot_sit' ? 'mot_sit' : 'mot_idle',
      walkDirection: 'forward',
      walkGait: undefined,
      stepOverLeft: 0,
      stepOverRight: 0,
      autoSyncWalkPace: true,
      sitBlendStart: prev?.motionPresetId === 'mot_sit' ? 1 : 0,
      sitBlendEnd: prev?.motionPresetId === 'mot_sit' ? 1 : 0,
      shotKeys: [],
      motionSpeed: 1.0,
      expressionId: 'neutral',
      headTiltLRDeg: 0,
      headTiltFBDeg: 0,
      headTurnLRDeg: 0,
      dialogueText: cur.dialogueText,
      cameraFraming: prev?.cameraFraming ?? cur.cameraFraming,
      cameraSide: prev?.cameraSide ?? cur.cameraSide,
      cameraFollow: false,
      lookAtTargetName: prev?.lookAtTargetName ?? cur.lookAtTargetName ?? 'camera',
    };
    const next = [...draft.shots];
    next[idx] = cleared;
    onUpdateDraft({ ...draft, shots: next });
    onSelectShot(cleared.id);
  };

  const totalSec = draft.shots.reduce((sum, s) => sum + s.durationSec, 0);

  return (
    <div className="space-y-3">
      {/* Top Sub-Tabs: 1. Script | 2. Storyboard */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0B1710] border border-[#365B43]">
        <button
          type="button"
          onClick={() => setSubTab('script')}
          className={`py-1.5 px-2 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 ${
            subTab === 'script'
              ? 'bg-[#F3C454] text-[#07140C]'
              : 'text-[#9CB0A3] hover:text-white'
          }`}
        >
          <FileText size={11} />
          <span>1. Script</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('board')}
          className={`py-1.5 px-2 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 ${
            subTab === 'board'
              ? 'bg-[#2BB673] text-[#07140C]'
              : 'text-[#9CB0A3] hover:text-white'
          }`}
        >
          <Film size={11} />
          <span>2. Board ({draft.shots.length})</span>
        </button>
      </div>

      {subTab === 'script' ? (
        <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Story Script (Narrative &amp; Dialogue)
            </span>
            {!draft.scriptText.trim() && (
              <button
                type="button"
                onClick={() => onUpdateDraft({ ...draft, scriptText: SAMPLE_SCRIPT })}
                className="text-[9px] font-extrabold text-[#129A45] dark:text-[#4ADE80] hover:underline"
              >
                Load Sample
              </button>
            )}
          </div>

          <p className="text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
            Write pure story, actions, or dialogue—no camera jargon needed. AI breaks it into
            editable shot cards.
          </p>

          <textarea
            rows={10}
            value={draft.scriptText}
            onChange={(e) => onUpdateDraft({ ...draft, scriptText: e.target.value })}
            placeholder="Write your scene script here...&#10;&#10;Example:&#10;He creeps into the glade, peeks around a rock, then grins and waves at the camera..."
            className="w-full px-2.5 py-2 rounded-xl bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-medium leading-relaxed resize-y focus:outline-none focus:border-[#F3C454]"
          />

          <button
            type="button"
            disabled={isGenerating || !draft.scriptText.trim()}
            onClick={() => void handleGenerateStoryboard()}
            className={`w-full py-2.5 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
              isGenerating || !draft.scriptText.trim()
                ? EMBOSSED_TAB_DARKER
                : EMBOSSED_TAB_YELLOW
            }`}
          >
            {isGenerating ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Breaking Down Shots...</span>
              </>
            ) : (
              <>
                <Sparkles size={14} />
                <span>Generate Storyboard</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {statusNote && (
            <div className="px-2.5 py-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[10px] text-[#9CB0A3]">
              {statusNote}
            </div>
          )}

          {draft.shots.length === 0 ? (
            <div className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs text-slate-600 dark:text-[#9CB0A3] space-y-2">
              <p>No shots yet. Write a script in Tab 1 and click Generate Storyboard, or add a blank shot.</p>
              <button
                type="button"
                onClick={addBlankShot}
                className={`w-full py-1.5 rounded-lg text-[11px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <Plus size={12} />
                <span>Add Shot Manually</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {draft.shots.map((shot, idx) => {
                const isSel = selectedShotId === shot.id;
                const motionLabel =
                  STORY_MOTION_PRESETS.find((m) => m.id === shot.motionPresetId)?.label ??
                  shot.motionPresetId;
                const expLabel =
                  STORY_EXPRESSION_PRESETS.find((e) => e.id === shot.expressionId)?.label ??
                  shot.expressionId;
                return (
                  <div
                    key={shot.id}
                    onClick={() => onSelectShot(shot.id)}
                    className={`p-2 rounded-xl border-2 cursor-pointer transition-all space-y-1.5 ${
                      isSel
                        ? 'bg-[#F3C454]/15 border-[#F3C454] shadow-md'
                        : 'bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-[#365B43] hover:border-[#4ADE80]/70'
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-black text-[#F3C454] shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="text-[11px] font-extrabold truncate text-slate-900 dark:text-white">
                          {shot.title}
                        </span>
                      </div>
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-[9px] font-mono font-bold text-[#4ADE80] mr-1">
                          {shot.durationSec.toFixed(1)}s
                        </span>
                        <button
                          type="button"
                          onClick={() => moveShot(idx, -1)}
                          disabled={idx === 0}
                          className="p-0.5 rounded text-[#9CB0A3] hover:text-white disabled:opacity-30"
                          title="Move shot up"
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveShot(idx, 1)}
                          disabled={idx === draft.shots.length - 1}
                          className="p-0.5 rounded text-[#9CB0A3] hover:text-white disabled:opacity-30"
                          title="Move shot down"
                        >
                          <ArrowDown size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => clearShot(idx)}
                          className="p-0.5 rounded text-[#9CB0A3] hover:text-[#F3C454]"
                          title="Clear shot (keep slot & inherit previous state)"
                        >
                          <RotateCcw size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteShot(shot.id)}
                          className="p-0.5 rounded text-[#9CB0A3] hover:text-[#F2545B]"
                          title="Delete shot"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>

                    {/* Thumbnail + Beat Summary */}
                    <div className="flex gap-2 items-start">
                      {shot.thumbnailUrl && (
                        <img
                          src={shot.thumbnailUrl}
                          alt={shot.title}
                          className="w-14 h-10 rounded object-cover border border-[#365B43] shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-[10px] text-slate-700 dark:text-[#C4D6CA] line-clamp-2 leading-snug">
                          {shot.beatSummary}
                        </p>
                        {shot.dialogueText && (
                          <p className="text-[10px] italic text-amber-800 dark:text-[#FDE68A] truncate">
                            &ldquo;{shot.dialogueText}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Tagged Pills: Camera, Motion, Emotion */}
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      <span className="px-1.5 py-0.5 rounded bg-[#0E2838] border border-[#38BDF8]/50 text-[9px] font-bold text-[#7DD3FC] inline-flex items-center gap-0.5">
                        <Camera size={9} />
                        <span>
                          {shot.cameraFraming} · {shot.cameraSide}
                        </span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#0E2619] border border-[#2BB673]/50 text-[9px] font-bold text-[#86EFAC]">
                        {motionLabel}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#2E1324] border border-[#F472B6]/50 text-[9px] font-bold text-[#F9A8D4]">
                        {expLabel}
                      </span>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addBlankShot}
                className={`w-full py-1.5 rounded-xl text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <Plus size={11} />
                <span>Add Shot</span>
              </button>
            </div>
          )}

          {draft.shots.length > 0 && (
            <div className="pt-1 border-t border-[#365B43]/70 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 dark:text-[#9CB0A3]">
                <span>{draft.shots.length} shots</span>
                <span>Total: {totalSec.toFixed(1)}s</span>
              </div>
              <button
                type="button"
                onClick={onAndAction}
                className={`w-full py-2.5 px-3 rounded-xl text-xs font-black tracking-wide uppercase inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                <Clapperboard size={14} />
                <span>AND ACTION! (Send to Timeline)</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
