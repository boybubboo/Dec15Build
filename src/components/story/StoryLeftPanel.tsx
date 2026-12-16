import React, { useMemo, useState } from 'react';
import {
  Box,
  Camera,
  Check,
  Clapperboard,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Music,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  User,
  Video,
} from 'lucide-react';
import { listStudioActors } from '../../three/animation/universalMotionAdapter';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  AudioClipMeta,
  CustomClipSlot,
  StoryLeftTab,
  StorySceneState,
} from '../../types/maker';
import { useAudioLibrary } from '../../utils/audio/useAudioLibrary';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import {
  buildQuickSceneObjectDefaults,
  type StoryAssetPreviewTarget,
} from './storyHelpers';

interface StoryLeftPanelProps {
  store: MakerStore;
  activeTab: StoryLeftTab;
  onChangeTab: (tab: StoryLeftTab) => void;
  sceneState: StorySceneState;
  selectedIds: string[]; // scene item ids OR camera ids (e.g. 'cam_main')
  onSelectIds: (ids: string[]) => void;
  onToggleItemVisibility: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onSwitchToCamera: (camId: string) => void;
  selectedAssetPreview: StoryAssetPreviewTarget | null;
  onSelectAssetPreview: (asset: StoryAssetPreviewTarget) => void;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onApplySlotToSelected: (slot: CustomClipSlot) => void;
  studioLightIntensity: number;
  onChangeStudioLightIntensity: (val: number) => void;
  studioAmbientWarmth: number;
  onChangeStudioAmbientWarmth: (val: number) => void;
}

const LEFT_TABS: { id: StoryLeftTab; label: string }[] = [
  { id: 'scene', label: 'SCENE' },
  { id: 'assets', label: 'ASSETS' },
  { id: 'animate', label: 'ANIMATE' },
  { id: 'look', label: 'LOOK' },
];

const QUICK_SLOTS: { slot: CustomClipSlot; label: string }[] = [
  { slot: 'idle', label: 'Idle' },
  { slot: 'walk', label: 'Walk' },
  { slot: 'run', label: 'Run' },
  { slot: 'jump', label: 'Jump' },
  { slot: 'wave', label: 'Wave' },
  { slot: 'talk', label: 'Talk' },
  { slot: 'attack', label: 'Action' },
  { slot: 'dance', label: 'Dance' },
];

export const StoryLeftPanel: React.FC<StoryLeftPanelProps> = ({
  store,
  activeTab,
  onChangeTab,
  sceneState,
  selectedIds,
  onSelectIds,
  onToggleItemVisibility,
  onDeleteItem,
  onSwitchToCamera,
  selectedAssetPreview,
  onSelectAssetPreview,
  onAddAssetToScene,
  onApplySlotToSelected,
  studioLightIntensity,
  onChangeStudioLightIntensity,
  studioAmbientWarmth,
  onChangeStudioAmbientWarmth,
}) => {
  const { currentProject, currentLevel, customAssets } = store;
  const { clips: audioClips } = useAudioLibrary();
  const [assetFilter, setAssetFilter] = useState<'all' | 'character' | 'object' | 'audio'>('all');
  const [assetQuery, setAssetQuery] = useState('');

  const studioActors = useMemo(
    () => listStudioActors(currentProject, currentLevel, customAssets),
    [currentProject, currentLevel, customAssets]
  );

  const objectAssets = useMemo<StoryAssetPreviewTarget[]>(() => {
    const customObjs: StoryAssetPreviewTarget[] = customAssets
      .filter((a) => a.category !== 'character')
      .map((a) => ({
        kind: 'object',
        id: `custom_obj_${a.id}`,
        name: a.name,
        subtitle: `Custom ${a.category}`,
        customAssetId: a.id,
        assetMeta: a,
      }));
    const builtinObjs: StoryAssetPreviewTarget[] = buildQuickSceneObjectDefaults().map((o) => ({
      kind: 'object',
      id: o.id,
      name: o.name,
      subtitle: o.subtitle,
      entityKind: o.entityKind,
      styleTint: o.styleTint,
    }));
    return [...customObjs, ...builtinObjs];
  }, [customAssets]);

  const characterAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      studioActors.map((actor) => ({
        kind: 'character',
        id: `char_${actor.id}`,
        name: actor.label,
        subtitle: actor.subtitle,
        actorTarget: actor.target,
      })),
    [studioActors]
  );

  const audioAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      audioClips.map((clip: AudioClipMeta) => ({
        kind: 'audio',
        id: `audio_${clip.id}`,
        name: clip.name,
        subtitle: `${clip.kind === 'music' ? 'Music' : 'SFX'} · ${clip.durationSec.toFixed(1)}s`,
        audioClip: clip,
      })),
    [audioClips]
  );

  const filteredAssets = useMemo(() => {
    const pool =
      assetFilter === 'character'
        ? characterAssets
        : assetFilter === 'object'
        ? objectAssets
        : assetFilter === 'audio'
        ? audioAssets
        : [...characterAssets, ...objectAssets, ...audioAssets];
    const q = assetQuery.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter(
      (a) => a.name.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
    );
  }, [assetFilter, assetQuery, characterAssets, objectAssets, audioAssets]);

  const handleSceneRowClick = (id: string, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      if (selectedIds.includes(id)) {
        onSelectIds(selectedIds.filter((x) => x !== id));
      } else {
        onSelectIds([...selectedIds, id]);
      }
      return;
    }
    onSelectIds([id]);
  };

  const toggleMultiCheckbox = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedIds.includes(id)) {
      onSelectIds(selectedIds.filter((x) => x !== id));
    } else {
      onSelectIds([...selectedIds, id]);
    }
  };

  const characters = sceneState.items.filter((i) => i.kind === 'character');
  const objects = sceneState.items.filter((i) => i.kind === 'object');
  const audios = sceneState.items.filter((i) => i.kind === 'audio');

  const renderSceneRow = (
    id: string,
    label: string,
    sub: string,
    icon: React.ReactNode,
    visible: boolean,
    canDelete = true
  ) => {
    const isSelected = selectedIds.includes(id);
    return (
      <div
        key={id}
        onClick={(e) => handleSceneRowClick(id, e)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onSelectIds([id]);
        }}
        className={`group px-2 py-1.5 rounded-xl border-2 flex items-center gap-2 cursor-pointer transition-colors ${
          isSelected
            ? 'bg-[#F3C454]/20 border-[#F3C454] text-slate-900 dark:text-[#FFF5C8]'
            : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/60'
        }`}
      >
        <button
          type="button"
          onClick={(e) => toggleMultiCheckbox(id, e)}
          title="Toggle multi-select (stack timeline tracks)"
          aria-label={`Multi-select ${label}`}
          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
            isSelected
              ? 'bg-[#F3C454] border-[#171C18] text-[#171C18]'
              : 'bg-[#0B1710]/50 border-[#365B43] text-transparent hover:border-[#F3C454]'
          }`}
        >
          <Check size={10} strokeWidth={3} />
        </button>

        <span className="shrink-0 text-[#D99B26] dark:text-[#F3C454]">{icon}</span>

        <div className="min-w-0 flex-1">
          <div className="text-xs font-extrabold truncate leading-tight">{label}</div>
          <div className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3] truncate leading-tight">
            {sub}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleItemVisibility(id);
            }}
            title={visible ? 'Hide in scene' : 'Show in scene'}
            className="p-1 rounded-md text-slate-500 dark:text-[#9CB0A3] hover:text-[#F3C454]"
          >
            {visible ? <Eye size={12} /> : <EyeOff size={12} className="opacity-50" />}
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteItem(id);
              }}
              title="Remove from scene"
              className="p-1 rounded-md text-slate-500 dark:text-[#9CB0A3] hover:text-[#F2545B]"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Story Left Studio Panel"
      className={`w-full lg:w-72 xl:w-80 shrink-0 min-h-0 flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      {/* 4 Left Panel Tabs: SCENE, ASSETS, ANIMATE, LOOK */}
      <div className="shrink-0 p-2 bg-[#D3E3D0] dark:bg-[#0F1C14] border-b-2 border-[#365B43] grid grid-cols-4 gap-1">
        {LEFT_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`py-1.5 px-1 rounded-xl text-[10px] sm:text-[11px] font-black tracking-wide uppercase text-center transition-all ${EMBOSSED_TAB_BASE} ${
                active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-2.5 space-y-3">
        {activeTab === 'scene' && (
          <>
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                Scene Hierarchy
              </span>
              <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
                {selectedIds.length} selected
              </span>
            </div>

            {/* World Root */}
            <div className="space-y-1">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#8FA597] px-1">
                World Layer
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-2 border-[#365B43] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Globe
                    size={14}
                    className={
                      sceneState.worldImported ? 'text-[#2BB673] shrink-0' : 'text-slate-500 shrink-0'
                    }
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">
                      {currentLevel?.name ?? 'Blank Canvas'}
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3]">
                      {sceneState.worldImported ? 'World visible in viewfinder' : 'Click Globe above to load'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cameras */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#8FA597] px-1">
                Cameras ({sceneState.cameras.length + 1})
              </div>

              <button
                type="button"
                onClick={() => onSwitchToCamera('studio')}
                className={`w-full px-2.5 py-1.5 rounded-xl border-2 flex items-center justify-between gap-2 text-left transition-colors ${
                  sceneState.activeCameraId === 'studio'
                    ? 'bg-[#2BB673]/20 border-[#2BB673]'
                    : 'bg-[#D1E2CE]/50 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/60'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Video size={13} className="text-[#2BB673] shrink-0" />
                  <span className="text-xs font-extrabold truncate">Studio Orbit</span>
                </div>
                {sceneState.activeCameraId === 'studio' && (
                  <span className="text-[9px] font-black uppercase text-[#2BB673]">Active</span>
                )}
              </button>

              {sceneState.cameras.map((cam) => {
                const isSelected = selectedIds.includes(cam.id);
                const isActiveView = sceneState.activeCameraId === cam.id;
                return (
                  <div
                    key={cam.id}
                    onClick={(e) => handleSceneRowClick(cam.id, e)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onSelectIds([cam.id]);
                    }}
                    className={`px-2 py-1.5 rounded-xl border-2 flex items-center gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#F3C454]/20 border-[#F3C454]'
                        : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/60'
                    }`}
                  >
                    <Camera size={13} className="text-[#F3C454] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold truncate">{cam.name}</div>
                      <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3]">
                        FOV {cam.fov}°
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSwitchToCamera(cam.id);
                      }}
                      title="Look through this camera"
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                        isActiveView
                          ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                          : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                      }`}
                    >
                      {isActiveView ? 'Live' : 'View'}
                    </button>
                    {sceneState.cameras.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteItem(cam.id);
                        }}
                        title="Delete camera"
                        className="p-1 rounded-md text-slate-500 dark:text-[#9CB0A3] hover:text-[#F2545B]"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Characters */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#8FA597]">
                  Characters ({characters.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onChangeTab('assets');
                    setAssetFilter('character');
                  }}
                  className="text-[10px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] hover:underline"
                >
                  + Add
                </button>
              </div>
              {characters.length === 0 ? (
                <div className="px-2.5 py-2 rounded-xl bg-[#D1E2CE]/40 dark:bg-[#0F1C14]/60 border border-dashed border-[#365B43] text-[11px] text-slate-600 dark:text-[#9CB0A3]">
                  Add a character from ASSETS to animate it here.
                </div>
              ) : (
                characters.map((item) =>
                  renderSceneRow(
                    item.id,
                    item.name,
                    `Motion: ${item.animSlot}`,
                    <User size={13} />,
                    item.visible
                  )
                )
              )}
            </div>

            {/* Objects & Audio */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#8FA597]">
                  Objects &amp; Audio ({objects.length + audios.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onChangeTab('assets');
                    setAssetFilter('object');
                  }}
                  className="text-[10px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] hover:underline"
                >
                  + Add
                </button>
              </div>
              {objects.map((item) =>
                renderSceneRow(
                  item.id,
                  item.name,
                  item.subtitle ?? 'Scene object',
                  <Box size={13} />,
                  item.visible
                )
              )}
              {audios.map((item) =>
                renderSceneRow(
                  item.id,
                  item.name,
                  `Audio track · ${Math.round(item.volume * 100)}%`,
                  <Music size={13} />,
                  item.visible
                )
              )}
            </div>

            <div className="px-2 py-1.5 rounded-xl bg-[#0B1710]/30 border border-[#365B43]/60 text-[10px] text-slate-600 dark:text-[#9CB0A3]">
              Tip: Hold Ctrl/Shift or tick checkboxes to select multiple items and stack their timelines below.
            </div>
          </>
        )}

        {activeTab === 'assets' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-[#9CB0A3]"
              />
              <input
                type="text"
                value={assetQuery}
                onChange={(e) => setAssetQuery(e.target.value)}
                placeholder="Search characters, props, audio..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold focus:outline-none focus:border-[#F3C454]"
              />
            </div>

            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'character', label: 'Chars' },
                  { id: 'object', label: 'Props' },
                  { id: 'audio', label: 'Audio' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAssetFilter(f.id)}
                  className={`py-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    assetFilter === f.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              {filteredAssets.map((asset) => {
                const isPreviewing = selectedAssetPreview?.id === asset.id;
                const Icon =
                  asset.kind === 'character'
                    ? User
                    : asset.kind === 'audio'
                    ? Music
                    : Box;
                return (
                  <div
                    key={asset.id}
                    onClick={() => onSelectAssetPreview(asset)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onSelectAssetPreview(asset);
                    }}
                    className={`px-2.5 py-2 rounded-xl border-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isPreviewing
                        ? 'bg-[#F3C454]/20 border-[#F3C454]'
                        : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="w-7 h-7 rounded-lg bg-[#15251B] border border-[#365B43] flex items-center justify-center text-[#F3C454] shrink-0">
                        <Icon size={13} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{asset.name}</div>
                        <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] truncate">
                          {asset.subtitle}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAssetPreview(asset);
                        onAddAssetToScene(asset);
                      }}
                      title={`Add ${asset.name} to Story Scene`}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    >
                      <Plus size={11} />
                      <span>Add</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'animate' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-900 dark:text-[#F3C454]">
                <Clapperboard size={14} />
                <span>ANIMATE Workspace (Alpha)</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-700 dark:text-[#AFC3B4]">
                Keyframe curve layers, IK blend weights, and multi-actor choreography controls will expand here. Apply quick motion clips to your selected actor below:
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#8FA597] px-1">
                Quick Action Clip for Selected
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {QUICK_SLOTS.map((item) => (
                  <button
                    key={item.slot}
                    type="button"
                    onClick={() => onApplySlotToSelected(item.slot)}
                    className={`py-2 px-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <Sparkles size={11} className="text-[#F3C454]" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'look' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-900 dark:text-[#F3C454]">
                <Sun size={14} />
                <span>LOOK &amp; Stage Lighting (Alpha)</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-700 dark:text-[#AFC3B4]">
                Depth-of-field lenses, volumetric studio spotlights, and color grading presets are planned here. Adjust studio stage lighting below:
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Key Light Intensity</span>
                  <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
                    {studioLightIntensity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={3.0}
                  step={0.05}
                  value={studioLightIntensity}
                  onChange={(e) => onChangeStudioLightIntensity(Number(e.target.value))}
                  className="w-full accent-[#F3C454]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Ambient Fill Balance</span>
                  <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
                    {studioAmbientWarmth.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  value={studioAmbientWarmth}
                  onChange={(e) => onChangeStudioAmbientWarmth(Number(e.target.value))}
                  className="w-full accent-[#2BB673]"
                />
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/60 border border-[#365B43] flex items-center gap-2 text-[11px] text-slate-600 dark:text-[#9CB0A3]">
              <Layers size={13} className="shrink-0 text-[#F3C454]" />
              <span>Camera lens &amp; post-FX stack coming soon.</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
