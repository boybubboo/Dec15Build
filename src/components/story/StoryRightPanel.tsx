import React from 'react';
import { Camera, Eye, EyeOff, KeyRound, SlidersHorizontal, Video } from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  CustomClipSlot,
  StoryCameraItem,
  StorySceneItem,
  StorySceneState,
} from '../../types/maker';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { StoryAssetSquareViewer } from './StoryAssetSquareViewer';
import type { StoryAssetPreviewTarget } from './storyHelpers';

interface StoryRightPanelProps {
  store: MakerStore;
  sceneState: StorySceneState;
  selectedIds: string[];
  selectedAssetPreview: StoryAssetPreviewTarget | null;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onUpdateCamera: (id: string, patch: Partial<StoryCameraItem>) => void;
  onSwitchToCamera: (id: string) => void;
  onMatchCameraToCurrentView: (camId: string) => void;
  onAddKeyframeForSelected: () => void;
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

const Vec3Inputs: React.FC<{
  label: string;
  value: [number, number, number];
  step?: number;
  min?: number;
  max?: number;
  onChange: (next: [number, number, number]) => void;
}> = ({ label, value, step = 0.1, min, max, onChange }) => {
  const axes = ['X', 'Y', 'Z'] as const;
  return (
    <div className="space-y-1">
      <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
        {label}
      </div>
      <div className="grid grid-cols-3 gap-1">
        {axes.map((axis, idx) => (
          <label
            key={axis}
            className="flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0B1710] border border-[#365B43]"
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
                next[idx] = parsed;
                onChange(next);
              }}
              className="w-full min-w-0 bg-transparent text-[11px] font-mono font-bold focus:outline-none text-right"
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
  selectedAssetPreview,
  onAddAssetToScene,
  onUpdateSceneItem,
  onUpdateCamera,
  onSwitchToCamera,
  onMatchCameraToCurrentView,
  onAddKeyframeForSelected,
}) => {
  const primaryId = selectedIds[0] ?? null;
  const selectedSceneItem = primaryId
    ? sceneState.items.find((i) => i.id === primaryId) ?? null
    : null;
  const selectedCamera = primaryId
    ? sceneState.cameras.find((c) => c.id === primaryId) ?? null
    : null;

  return (
    <aside
      aria-label="Story Right Panel Viewer and Modify"
      className={`w-full lg:w-80 xl:w-[340px] shrink-0 min-h-0 flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3 space-y-3">
        {/* Square Asset / Animation Viewer */}
        <StoryAssetSquareViewer
          asset={selectedAssetPreview}
          project={store.currentProject}
          currentLevel={store.currentLevel}
          customAssets={store.customAssets}
          onAddAssetToScene={onAddAssetToScene}
        />

        <div className="border-t-2 border-[#365B43]" />

        {/* MODIFY Panel */}
        <section aria-label="Modify Selected Item" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <SlidersHorizontal size={13} />
              <span>MODIFY</span>
            </div>
            {selectedIds.length > 1 && (
              <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
                {selectedIds.length} selected (showing 1st)
              </span>
            )}
          </div>

          {!selectedSceneItem && !selectedCamera ? (
            <div className="p-3 rounded-xl bg-[#D1E2CE]/60 dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs text-slate-600 dark:text-[#9CB0A3] leading-relaxed">
              Click any character, object, audio item, or camera in the viewfinder or left SCENE tree to tweak its position, motion, or properties.
            </div>
          ) : selectedCamera ? (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Camera size={13} className="text-[#F3C454] shrink-0" />
                  <input
                    type="text"
                    value={selectedCamera.name}
                    onChange={(e) => onUpdateCamera(selectedCamera.id, { name: e.target.value })}
                    className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-transparent focus:border-[#F3C454] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onSwitchToCamera(selectedCamera.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 shrink-0 ${EMBOSSED_TAB_BASE} ${
                    sceneState.activeCameraId === selectedCamera.id
                      ? EMBOSSED_TAB_YELLOW
                      : EMBOSSED_TAB_DARK
                  }`}
                >
                  <Video size={11} />
                  <span>
                    {sceneState.activeCameraId === selectedCamera.id ? 'Viewing' : 'Look Through'}
                  </span>
                </button>
              </div>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span>Field of View (FOV)</span>
                  <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
                    {selectedCamera.fov}°
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={95}
                  step={1}
                  value={selectedCamera.fov}
                  onChange={(e) =>
                    onUpdateCamera(selectedCamera.id, { fov: Number(e.target.value) })
                  }
                  className="w-full accent-[#F3C454]"
                />
              </label>

              <Vec3Inputs
                label="Camera Position"
                value={selectedCamera.position}
                step={0.2}
                onChange={(pos) => onUpdateCamera(selectedCamera.id, { position: pos })}
              />

              <Vec3Inputs
                label="Look Target"
                value={selectedCamera.target}
                step={0.2}
                onChange={(target) => onUpdateCamera(selectedCamera.id, { target })}
              />

              <button
                type="button"
                onClick={() => onMatchCameraToCurrentView(selectedCamera.id)}
                className={`w-full py-1.5 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                Snap Camera to Current View
              </button>
            </div>
          ) : selectedSceneItem ? (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={selectedSceneItem.name}
                  onChange={(e) => onUpdateSceneItem(selectedSceneItem.id, { name: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-transparent focus:border-[#F3C454] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSceneItem(selectedSceneItem.id, {
                      visible: !selectedSceneItem.visible,
                    })
                  }
                  title={selectedSceneItem.visible ? 'Hide' : 'Show'}
                  className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454]"
                >
                  {selectedSceneItem.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
              </div>

              {selectedSceneItem.kind !== 'audio' && (
                <>
                  <Vec3Inputs
                    label="Position"
                    value={selectedSceneItem.position}
                    step={0.15}
                    onChange={(position) =>
                      onUpdateSceneItem(selectedSceneItem.id, { position })
                    }
                  />
                  <Vec3Inputs
                    label="Rotation (Deg)"
                    value={selectedSceneItem.rotationDeg}
                    step={5}
                    onChange={(rotationDeg) =>
                      onUpdateSceneItem(selectedSceneItem.id, { rotationDeg })
                    }
                  />
                  <Vec3Inputs
                    label="Scale"
                    value={selectedSceneItem.scale}
                    step={0.05}
                    min={0.05}
                    max={10}
                    onChange={(scale) => onUpdateSceneItem(selectedSceneItem.id, { scale })}
                  />
                </>
              )}

              {selectedSceneItem.kind === 'character' && (
                <div className="pt-1 border-t border-[#365B43]/60 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[10px] font-bold">
                      <span>Motion Clip</span>
                      <select
                        value={selectedSceneItem.animSlot}
                        onChange={(e) =>
                          onUpdateSceneItem(selectedSceneItem.id, {
                            animSlot: e.target.value as CustomClipSlot,
                          })
                        }
                        className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                      >
                        {MOTION_SLOTS.map((m) => (
                          <option key={m.slot} value={m.slot}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1 text-[10px] font-bold">
                      <div className="flex items-center justify-between">
                        <span>Speed</span>
                        <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
                          {selectedSceneItem.animSpeed.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        value={selectedSceneItem.animSpeed}
                        onChange={(e) =>
                          onUpdateSceneItem(selectedSceneItem.id, {
                            animSpeed: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#F3C454]"
                      />
                    </label>
                  </div>
                </div>
              )}

              {selectedSceneItem.kind === 'audio' && (
                <div className="space-y-2">
                  <label className="block space-y-1 text-[11px] font-bold">
                    <div className="flex items-center justify-between">
                      <span>Volume</span>
                      <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
                        {Math.round(selectedSceneItem.volume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedSceneItem.volume}
                      onChange={(e) =>
                        onUpdateSceneItem(selectedSceneItem.id, {
                          volume: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </div>
              )}

              {selectedSceneItem.kind !== 'audio' && (
                <button
                  type="button"
                  onClick={onAddKeyframeForSelected}
                  className={`w-full py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <KeyRound size={12} className="text-[#F3C454]" />
                  <span>Pin Keyframe at Playhead</span>
                </button>
              )}
            </div>
          ) : null}
        </section>
      </div>
    </aside>
  );
};
