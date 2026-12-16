import React, { useRef, useState } from 'react';
import {
  Box,
  GripHorizontal,
  KeyRound,
  Music,
  Pause,
  Play,
  Repeat,
  Square,
  Trash2,
  User,
} from 'lucide-react';
import type { StorySceneItem, StorySceneState } from '../../types/maker';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { clampNum } from './storyHelpers';

interface StoryTimelineProps {
  sceneState: StorySceneState;
  selectedIds: string[];
  isPlaying: boolean;
  playhead: number; // 0..1
  onTogglePlay: () => void;
  onStop: () => void;
  onScrub: (timeNorm: number) => void;
  onToggleLoop: () => void;
  onChangeDuration: (durationSec: number) => void;
  onAddKeyframeForSelected: () => void;
  onMoveKeyframe: (itemId: string, keyframeId: string, nextTimeNorm: number) => void;
  onDeleteKeyframe: (itemId: string, keyframeId: string) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
}

const WAVEFORM_BARS = [38, 65, 92, 54, 78, 42, 88, 95, 62, 74, 48, 86, 70, 52, 90, 60, 44, 80, 66, 40];

export const StoryTimeline: React.FC<StoryTimelineProps> = ({
  sceneState,
  selectedIds,
  isPlaying,
  playhead,
  onTogglePlay,
  onStop,
  onScrub,
  onToggleLoop,
  onChangeDuration,
  onAddKeyframeForSelected,
  onMoveKeyframe,
  onDeleteKeyframe,
  onUpdateSceneItem,
}) => {
  const [heightPx, setHeightPx] = useState(176);
  const resizeDragRef = useRef<{ startY: number; startH: number } | null>(null);
  const tracksContainerRef = useRef<HTMLDivElement | null>(null);
  const kfDragRef = useRef<{ itemId: string; kfId: string; startX: number; moved: boolean } | null>(
    null
  );

  const selectedTrackItems = selectedIds
    .map((id) => sceneState.items.find((item) => item.id === id))
    .filter((item): item is StorySceneItem => Boolean(item));

  const scrubFromClientX = (el: HTMLElement, clientX: number) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    onScrub(clampNum((clientX - rect.left) / rect.width, 0, 1));
  };

  return (
    <section
      aria-label="Story Multi-Track Timeline"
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
          const delta = st.startY - e.clientY;
          setHeightPx(clampNum(st.startH + delta, 126, 420));
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          resizeDragRef.current = null;
        }}
        className="shrink-0 h-3 bg-[#9AB695] dark:bg-[#0D1A12] border-b border-[#365B43] flex items-center justify-center cursor-ns-resize hover:bg-[#F3C454]/25 transition-colors touch-none"
      >
        <GripHorizontal size={14} className="text-[#365B43] dark:text-[#6EE7B7]/60" />
      </div>

      {/* Transport Bar (Styled after Motion Maker Timeline) */}
      <div className="shrink-0 px-3 py-1.5 bg-[#D3E3D0] dark:bg-[#111F16] border-b-2 border-[#365B43] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className={`min-w-[88px] px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
              isPlaying ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
            }`}
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onStop}
            title="Stop & Rewind to 0.00s"
            className={`px-2.5 py-1 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Square size={11} />
            <span>Stop</span>
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            className={`px-2.5 py-1 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 border-2 ${
              sceneState.loop
                ? 'bg-[#2BB673]/20 border-[#2BB673] text-[#15803D] dark:text-[#6EE7B7]'
                : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#A4BFA9]'
            }`}
          >
            <Repeat size={11} />
            <span>{sceneState.loop ? 'Loop' : 'Once'}</span>
          </button>

          <button
            type="button"
            disabled={selectedTrackItems.every((i) => i.kind === 'audio')}
            onClick={onAddKeyframeForSelected}
            className={`px-3 py-1 rounded-xl text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <KeyRound size={12} className="text-[#F3C454]" />
            <span>+ Pin Keyframe</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[11px] font-bold text-slate-600 dark:text-[#9CB0A3] hidden sm:inline">
            {selectedTrackItems.length > 0
              ? `${selectedTrackItems.length} track${selectedTrackItems.length === 1 ? '' : 's'} stacked`
              : 'No track selected'}
          </span>

          <label className="inline-flex items-center gap-1 text-xs font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Length</span>
            <input
              type="number"
              min={1}
              max={60}
              step={0.5}
              value={sceneState.duration}
              onChange={(e) => onChangeDuration(clampNum(Number(e.target.value) || 8, 1, 60))}
              className="w-12 px-1 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] font-mono text-center text-xs"
            />
            <span className="text-slate-600 dark:text-[#9CB0A3]">s</span>
          </label>

          <span className="font-mono text-xs font-extrabold tabular-nums text-[#17281E] dark:text-[#F3C454]">
            {(playhead * sceneState.duration).toFixed(2)}s / {sceneState.duration.toFixed(1)}s
          </span>
        </div>
      </div>

      {/* Stacked Selection Tracks Area */}
      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-2 space-y-1.5 bg-[#E6F0E4] dark:bg-[#15251B]">
        {selectedTrackItems.length === 0 ? (
          <div
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubFromClientX(e.currentTarget, e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              scrubFromClientX(e.currentTarget, e.clientX);
            }}
            className="relative h-full min-h-[56px] rounded-xl bg-[#D1E2CE] dark:bg-[#0B1710] border-2 border-[#365B43] flex items-center justify-center px-4 text-center cursor-ew-resize select-none touch-none overflow-hidden"
          >
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((pct) => (
              <div
                key={pct}
                style={{ left: `${pct}%` }}
                className="absolute top-0 bottom-0 w-px bg-[#365B43]/25 pointer-events-none"
              />
            ))}
            <span className="text-xs font-bold text-slate-600 dark:text-[#9CB0A3] z-10 pointer-events-none">
              Select characters, objects, or audio in the viewport or SCENE list to display and stack their timelines here.
            </span>
            <div
              style={{ left: `${playhead * 100}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#F3C454] -translate-x-1/2 pointer-events-none z-20"
            >
              <div className="w-3 h-3 rounded-full bg-[#F3C454] border-2 border-[#171C18] -translate-x-[5px] -translate-y-0.5" />
            </div>
          </div>
        ) : (
          <div ref={tracksContainerRef} className="space-y-1.5">
            {selectedTrackItems.map((item) => {
              const Icon =
                item.kind === 'character'
                  ? User
                  : item.kind === 'audio'
                  ? Music
                  : Box;
              const barColorClass =
                item.kind === 'character'
                  ? 'bg-[#2BB673]/25 border-[#2BB673]'
                  : item.kind === 'audio'
                  ? 'bg-[#F3C454]/22 border-[#F3C454]'
                  : 'bg-[#38BDF8]/22 border-[#38BDF8]';

              return (
                <div
                  key={item.id}
                  className="flex items-stretch gap-2 rounded-xl bg-[#D1E2CE]/60 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden"
                >
                  {/* Track Header */}
                  <div className="w-40 sm:w-48 shrink-0 px-2.5 py-1.5 bg-[#D3E3D0] dark:bg-[#14251B] border-r-2 border-[#365B43] flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#0B1710] border border-[#365B43] flex items-center justify-center text-[#F3C454] shrink-0">
                      <Icon size={12} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold truncate">{item.name}</div>
                      <div className="text-[9px] font-bold uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3] truncate">
                        {item.kind === 'character'
                          ? `${item.animSlot} · ${item.keyframes.length} kf`
                          : item.kind === 'audio'
                          ? `Audio · ${Math.round(item.volume * 100)}%`
                          : `Object · ${item.keyframes.length} kf`}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Track Scrubber & Pins */}
                  <div
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      scrubFromClientX(e.currentTarget, e.clientX);
                    }}
                    onPointerMove={(e) => {
                      if (e.buttons !== 1 || kfDragRef.current) return;
                      scrubFromClientX(e.currentTarget, e.clientX);
                    }}
                    className="relative flex-1 min-w-0 h-12 bg-[#D1E2CE] dark:bg-[#0B1710] cursor-ew-resize select-none touch-none overflow-hidden"
                  >
                    {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((pct) => (
                      <div
                        key={pct}
                        style={{ left: `${pct}%` }}
                        className={`absolute top-0 bottom-0 w-px pointer-events-none ${
                          pct === 50 ? 'bg-[#365B43]/60' : 'bg-[#365B43]/25'
                        }`}
                      />
                    ))}

                    {/* Playhead Elapsed Fill */}
                    <div
                      style={{ width: `${playhead * 100}%` }}
                      className="absolute top-0 bottom-0 left-0 bg-[#F3C454]/14 pointer-events-none"
                    />

                    {/* Clip Span Bar */}
                    <div
                      style={{
                        left: `${item.clipStart * 100}%`,
                        width: `${Math.min(100 - item.clipStart * 100, item.clipDuration * 100)}%`,
                      }}
                      className={`absolute top-1.5 bottom-1.5 rounded-lg border flex items-center px-2 gap-1.5 overflow-hidden ${barColorClass}`}
                    >
                      {item.kind === 'audio' ? (
                        <div className="flex items-center gap-0.5 h-full w-full opacity-75 pointer-events-none">
                          {WAVEFORM_BARS.map((h, i) => (
                            <span
                              key={i}
                              style={{ height: `${Math.round(h * Math.max(0.25, item.volume))}%` }}
                              className="flex-1 rounded-full bg-[#F3C454]"
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="text-[10px] font-black uppercase tracking-wide truncate opacity-85 pointer-events-none">
                          {item.kind === 'character' ? `${item.animSlot} (${item.animSpeed.toFixed(1)}x)` : item.name}
                        </span>
                      )}

                      {item.kind === 'audio' && (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateSceneItem(item.id, {
                              clipStart: playhead,
                            });
                          }}
                          title="Align audio start to playhead"
                          className="ml-auto px-1.5 py-0.5 rounded bg-[#0B1710]/80 text-[9px] font-bold text-[#F3C454] shrink-0"
                        >
                          Snap Start
                        </button>
                      )}
                    </div>

                    {/* Keyframe Diamond Pins */}
                    {item.keyframes.map((kf, idx) => (
                      <div
                        key={kf.id}
                        style={{ left: `${kf.time * 100}%` }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          kfDragRef.current = {
                            itemId: item.id,
                            kfId: kf.id,
                            startX: e.clientX,
                            moved: false,
                          };
                        }}
                        onPointerMove={(e) => {
                          const st = kfDragRef.current;
                          if (!st || st.kfId !== kf.id || e.buttons !== 1) return;
                          if (Math.abs(e.clientX - st.startX) >= 3) st.moved = true;
                          const trackEl = e.currentTarget.parentElement;
                          if (st.moved && trackEl) {
                            const rect = trackEl.getBoundingClientRect();
                            if (rect.width > 0) {
                              const nextTime = clampNum((e.clientX - rect.left) / rect.width, 0, 1);
                              onMoveKeyframe(item.id, kf.id, nextTime);
                            }
                          }
                        }}
                        onPointerUp={(e) => {
                          e.stopPropagation();
                          const st = kfDragRef.current;
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                          if (st && st.kfId === kf.id) {
                            if (!st.moved) onScrub(kf.time);
                            kfDragRef.current = null;
                          }
                        }}
                        title={`Keyframe ${idx + 1} (${(kf.time * sceneState.duration).toFixed(2)}s) — drag to move`}
                        className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center z-10 cursor-grab active:cursor-grabbing"
                      >
                        <span className="w-3.5 h-3.5 rotate-45 rounded-[2px] bg-[#F3C454] border-2 border-[#171C18] shadow group-hover:scale-125 transition-transform" />
                        {item.keyframes.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteKeyframe(item.id, kf.id);
                            }}
                            title="Delete keyframe"
                            className="opacity-0 group-hover:opacity-100 absolute -top-3.5 p-0.5 rounded bg-[#0B1710] text-[#F2545B] border border-[#F2545B]/50"
                          >
                            <Trash2 size={8} />
                          </button>
                        )}
                      </div>
                    ))}

                    {/* Vertical Playhead */}
                    <div
                      style={{ left: `${playhead * 100}%` }}
                      className="absolute top-0 bottom-0 w-0.5 bg-[#F3C454] -translate-x-1/2 pointer-events-none z-20"
                    >
                      <div className="w-3 h-3 rounded-full bg-[#F3C454] border-2 border-[#171C18] -translate-x-[5px] -translate-y-0.5" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
