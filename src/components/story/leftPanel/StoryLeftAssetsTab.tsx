import React, { useMemo, useRef, useState } from 'react';
import { Box, Mountain, Music, Plus, Search, Upload, User } from 'lucide-react';
import { listStudioActors } from '../../../three/animation/universalMotionAdapter';
import type { MakerStore } from '../../../store/useMakerStore';
import type { AudioClipMeta } from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  buildQuickSceneObjectDefaults,
  STORY_BACKDROPS,
  type StoryAssetPreviewTarget,
  type StoryModifyContext,
} from '../storyHelpers';
import type { AssetCategoryTab } from './StoryLeftShared';

export interface StoryLeftAssetsTabProps {
  store: MakerStore;
  audioClips: AudioClipMeta[];
  assetTab: AssetCategoryTab;
  onChangeAssetTab: (tab: AssetCategoryTab) => void;
  modifyContext: StoryModifyContext;
  importStatus: string | null;
  onImportFiles: (files: FileList | null, tieToSpeech?: boolean) => Promise<void>;
  onSelectAsset: (asset: StoryAssetPreviewTarget) => void;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget, position?: [number, number, number]) => void;
  onStartDragAsset: (asset: StoryAssetPreviewTarget) => void;
}

export const StoryLeftAssetsTab: React.FC<StoryLeftAssetsTabProps> = ({
  store,
  audioClips,
  assetTab,
  onChangeAssetTab,
  modifyContext,
  importStatus,
  onImportFiles,
  onSelectAsset,
  onAddAssetToScene,
  onStartDragAsset,
}) => {
  const { currentProject, currentLevel, customAssets } = store;
  const [assetQuery, setAssetQuery] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const studioActors = useMemo(
    () => listStudioActors(currentProject, currentLevel, customAssets),
    [currentProject, currentLevel, customAssets]
  );

  const characterAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      studioActors.map((actor) => ({
        kind: 'character',
        id: `char_${actor.id}`,
        name: actor.label,
        subtitle: actor.subtitle,
        actorTarget: actor.target,
        imported: actor.target.kind === 'customAsset',
      })),
    [studioActors]
  );

  const propAssets = useMemo<StoryAssetPreviewTarget[]>(() => {
    const customObjs: StoryAssetPreviewTarget[] = customAssets
      .filter((a) => a.category !== 'character')
      .map((a) => ({
        kind: 'object',
        id: `custom_obj_${a.id}`,
        name: a.name,
        subtitle: `Custom ${a.category}`,
        customAssetId: a.id,
        assetMeta: a,
        thumbnail: a.thumbnailDataUrl,
        imported:
          !a.objectRecipe &&
          !a.characterRecipe &&
          !a.treeRecipe &&
          !a.buildingBlock &&
          a.byteSize > 0,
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

  const backdropAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      STORY_BACKDROPS.map((b) => ({
        kind: 'backdrop',
        id: `backdrop_${b.id}`,
        name: b.name,
        subtitle: b.subtitle,
        backdropId: b.id,
        swatchTop: b.swatchTop,
        swatchBottom: b.swatchBottom,
      })),
    []
  );

  const audioAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      audioClips.map((clip: AudioClipMeta) => ({
        kind: 'audio',
        id: `audio_${clip.id}`,
        name: clip.name,
        subtitle: `${clip.kind === 'music' ? 'Music' : 'SFX'} · ${clip.durationSec.toFixed(1)}s`,
        audioClip: clip,
        imported: clip.source === 'uploaded',
      })),
    [audioClips]
  );

  const importAssets = useMemo<StoryAssetPreviewTarget[]>(() => {
    const isImported = (x: StoryAssetPreviewTarget) => 'imported' in x && Boolean(x.imported);
    return [
      ...characterAssets.filter(isImported),
      ...propAssets.filter(isImported),
      ...audioAssets.filter(isImported),
    ];
  }, [characterAssets, propAssets, audioAssets]);

  const filteredAssets = useMemo(() => {
    const pool =
      assetTab === 'character'
        ? characterAssets
        : assetTab === 'prop'
        ? propAssets
        : assetTab === 'backdrop'
        ? backdropAssets
        : assetTab === 'audio'
        ? audioAssets
        : assetTab === 'import'
        ? importAssets
        : [...characterAssets, ...propAssets, ...backdropAssets, ...audioAssets];
    const q = assetQuery.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter(
      (a) => a.name.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
    );
  }, [assetTab, assetQuery, characterAssets, propAssets, backdropAssets, audioAssets, importAssets]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          size={14}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-[#9CB0A3]"
        />
        <input
          type="text"
          value={assetQuery}
          onChange={(e) => setAssetQuery(e.target.value)}
          placeholder="Search characters, props, backdrops..."
          className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold focus:outline-none focus:border-[#F3C454]"
        />
      </div>

      <div className="flex flex-wrap gap-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'character', label: 'Characters' },
            { id: 'prop', label: 'Props' },
            { id: 'backdrop', label: 'Backdrops' },
            { id: 'audio', label: 'Audio' },
            { id: 'import', label: 'Imports' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeAssetTab(tab.id)}
            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
              assetTab === tab.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {assetTab === 'import' && (
        <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-dashed border-[#365B43] space-y-2 text-center">
          <input
            ref={importInputRef}
            type="file"
            multiple
            accept=".glb,.gltf,.zip,.mp3,.wav,.ogg,.m4a"
            className="hidden"
            onChange={(e) => void onImportFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className={`w-full py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Upload size={14} />
            <span>Upload .character.zip / .GLB / Audio</span>
          </button>
          {importStatus && (
            <div className="text-[11px] font-semibold text-emerald-900 dark:text-[#F3C454]">
              {importStatus}
            </div>
          )}
        </div>
      )}

      {filteredAssets.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/60 border border-dashed border-[#365B43] text-center text-xs text-slate-600 dark:text-[#9CB0A3]">
          {assetTab === 'import'
            ? 'No uploaded imports yet. Use the upload button above.'
            : 'No matching assets found.'}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredAssets.map((asset) => {
            const isSelected =
              modifyContext?.kind === 'asset' && modifyContext.asset.id === asset.id;
            return (
              <div
                key={asset.id}
                draggable
                onDragStart={(e) => {
                  onStartDragAsset(asset);
                  e.dataTransfer.setData('application/x-story-asset-id', asset.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onSelectAsset(asset)}
                onDoubleClick={() => onAddAssetToScene(asset)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onSelectAsset(asset);
                }}
                title={`${asset.name} — Click to preview, drag onto viewport or + to add`}
                className={`group rounded-xl border-2 overflow-hidden flex flex-col cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#F3C454]/20 border-[#F3C454]'
                    : 'bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/70'
                }`}
              >
                {/* Clean Square Thumbnail */}
                <div className="relative aspect-square w-full bg-[#0A1F13] flex items-center justify-center overflow-hidden">
                  {asset.kind === 'backdrop' ? (
                    <div
                      className="w-full h-full flex items-center justify-center"
                      style={{
                        background: `linear-gradient(180deg, ${asset.swatchTop}, ${asset.swatchBottom})`,
                      }}
                    >
                      <Mountain size={26} className="text-[#F4EFE4]/85" />
                    </div>
                  ) : 'thumbnail' in asset && asset.thumbnail ? (
                    <img
                      src={asset.thumbnail}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : asset.kind === 'character' ? (
                    <div className="w-12 h-12 rounded-2xl bg-[#152D1E] border border-[#365B43] flex items-center justify-center text-[#F3C454]">
                      <User size={24} />
                    </div>
                  ) : asset.kind === 'audio' ? (
                    <div className="w-12 h-12 rounded-2xl bg-[#152D1E] border border-[#365B43] flex items-center justify-center text-[#2BB673]">
                      <Music size={24} />
                    </div>
                  ) : (
                    <div
                      className="w-12 h-12 rounded-2xl bg-[#152D1E] border border-[#365B43] flex items-center justify-center"
                      style={{ color: asset.styleTint ?? '#F3C454' }}
                    >
                      <Box size={24} />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAsset(asset);
                      onAddAssetToScene(asset);
                    }}
                    title={`Add ${asset.name}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-[#2BB673] border border-[#171C18] text-white flex items-center justify-center shadow"
                  >
                    <Plus size={13} strokeWidth={3} />
                  </button>
                </div>

                <div className="p-2 space-y-0.5">
                  <div className="text-xs font-extrabold truncate leading-tight">
                    {asset.name}
                  </div>
                  <div className="text-[10px] font-medium text-slate-600 dark:text-[#9CB0A3] truncate leading-tight">
                    {asset.subtitle}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
