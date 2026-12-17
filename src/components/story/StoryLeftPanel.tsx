import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  FlipHorizontal2,
  GripVertical,
  Hand,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  Lock,
  Mic,
  Mountain,
  Music,
  Play,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Square,
  Sun,
  Trash2,
  Unlock,
  Upload,
  User,
  Video,
} from 'lucide-react';
import { listStudioActors } from '../../three/animation/universalMotionAdapter';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  AudioClipMeta,
  StoryAnimationLayer,
  StoryAttachJoint,
  StoryBeatMarker,
  StoryHandPose,
  StoryLeftTab,
  StoryLookSettings,
  StoryMotionChainStep,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StoryRenderStyle,
  StorySceneItem,
  StorySceneState,
  StoryTransformTool,
} from '../../types/maker';
import { StoryLayersPanel } from './StoryLayersPanel';
import { StoryMannequinPoser } from './StoryMannequinPoser';
import { BASE_LAYER_ID, getActiveTargetLayer } from './storyLayerCurveHelpers';
import { useAudioLibrary } from '../../utils/audio/useAudioLibrary';
import { analyzeUploadedAudio, saveAudioRecord } from '../../utils/audio/audioVault';
import { uid } from '../../utils/terrain';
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
  formatFrameTimecode,
  STORY_ATTACH_JOINTS,
  STORY_BACKDROPS,
  STORY_EXPRESSION_PRESETS,
  STORY_LOOK_PRESETS,
  STORY_MOTION_PRESETS,
  STORY_PUPPET_PARTS,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryCameraFramingPreset,
  type StoryModifyContext,
  type StoryMotionPresetDef,
} from './storyHelpers';

interface StoryLeftPanelProps {
  store: MakerStore;
  activeTab: StoryLeftTab;
  onChangeTab: (tab: StoryLeftTab) => void;
  sceneState: StorySceneState;
  selectedIds: string[];
  modifyContext: StoryModifyContext;
  activeCharacter: StorySceneItem | null;
  transformTool: StoryTransformTool;
  onSelectTransformTool: (tool: StoryTransformTool) => void;
  onSelectAndFocus: (id: string, kind: 'sceneItem' | 'light' | 'camera') => void;
  onToggleVisibility: (id: string, kind: 'sceneItem' | 'light') => void;
  onToggleLock: (id: string, kind: 'sceneItem' | 'light' | 'camera') => void;
  onDeleteSceneEntity: (id: string, kind: 'sceneItem' | 'light' | 'camera') => void;
  onAttachPropToParent: (
    propId: string,
    parentItemId: string | null,
    attachJoint?: StoryAttachJoint
  ) => void;
  onAddLight: () => void;
  onAddCamera: () => void;
  onSwitchToCamera: (camId: string) => void;
  onSelectAsset: (asset: StoryAssetPreviewTarget) => void;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget, position?: [number, number, number]) => void;
  onStartDragAsset: (asset: StoryAssetPreviewTarget) => void;
  onSelectMotionPreset: (preset: StoryMotionPresetDef) => void;
  onReorderMotionChain: (fromIdx: number, toIdx: number) => void;
  onRemoveMotionChainStep: (stepId: string) => void;
  onToggleMotionChainLoop: () => void;
  isPlayingChain: boolean;
  onTogglePlayMotionChain: () => void;
  onSelectExpression: (expressionId: string) => void;
  onSelectViseme: (visemeId: string) => void;
  onChangeDialogueText: (text: string) => void;
  onChangeSpeechAudioClip: (clipId: string) => void;
  onPreviewSpeech: () => void;
  isSpeakingPreview: boolean;
  onSelectPuppetPart: (part: StoryPuppetPartId | null) => void;
  onTogglePuppetMode: () => void;
  onTogglePuppetSymmetry: () => void;
  onToggleKeepFeetPlanted: () => void;
  onToggleAutoBalance: () => void;
  onResetPuppetPose: () => void;
  onUpdatePuppetJoint?: (
    charId: string,
    partId: StoryPuppetPartId,
    pose: Partial<StoryPuppetJointPose>,
    mirrorOpposite?: boolean
  ) => void;
  onResetPuppetJoint?: (charId: string, partId: StoryPuppetPartId) => void;
  onUpdateHandPose?: (
    charId: string,
    side: 'left' | 'right',
    pose: Partial<StoryHandPose>,
    mirrorOpposite?: boolean
  ) => void;
  onApplyLookPreset: (presetId: string) => void;
  onUpdateLook: (patch: Partial<StoryLookSettings>) => void;
  onApplyCameraFraming: (preset: StoryCameraFramingPreset) => void;
  onChangeActiveFov: (fov: number) => void;
  activeViewportFov: number;
  onAddBeatAtPlayhead: () => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onSelectBeat: (beatId: string) => void;
  onSelectAnimLayer: (itemId: string, layerId: string) => void;
  onAddAnimLayer: (itemId: string) => void;
  onDuplicateAnimLayer: (itemId: string, layerId: string) => void;
  onMergeAnimLayerDown: (itemId: string, layerId: string) => void;
  onFlattenAllAnimLayers: (itemId: string) => void;
  onDeleteAnimLayer: (itemId: string, layerId: string) => void;
  onUpdateAnimLayer: (itemId: string, layerId: string, patch: Partial<StoryAnimationLayer>) => void;
  onReorderAnimLayers: (itemId: string, fromUpperIdx: number, toUpperIdx: number) => void;
}

const LEFT_TABS: { id: StoryLeftTab; label: string }[] = [
  { id: 'scene', label: 'SCENE' },
  { id: 'assets', label: 'ASSETS' },
  { id: 'animate', label: 'ANIMATE' },
  { id: 'layers', label: 'LAYERS' },
  { id: 'look', label: 'LOOK' },
];

type SceneFilterKind = 'all' | 'character' | 'prop' | 'light' | 'camera';
type AssetCategoryTab = 'all' | 'character' | 'prop' | 'backdrop' | 'audio' | 'import';
type MotionCategoryFilter = 'All' | 'Idles' | 'Walks' | 'Runs' | 'Reactions' | 'Gestures';

const CompactSliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
      <span className="text-slate-700 dark:text-[#DCE8DC] truncate">{label}</span>
      <div className="flex items-center gap-0.5 shrink-0">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={Number(value.toFixed(2))}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) onChange(Math.min(max, Math.max(min, parsed)));
          }}
          className="w-14 px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-right font-mono tabular-nums text-[11px] text-[#8B5E00] dark:text-[#F3C454] focus:outline-none focus:border-[#F3C454]"
        />
        {unit && <span className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">{unit}</span>}
      </div>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#F3C454]"
    />
  </div>
);

const VisemeMouthGlyph: React.FC<{
  width: number;
  height: number;
  roundness: number;
}> = ({ width, height, roundness }) => {
  const rx = 14 * width;
  const ry = Math.max(1.2, 9 * height);
  const cornerR = ry * roundness;
  return (
    <svg width="36" height="22" viewBox="0 0 36 22" fill="none" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="34"
        height="20"
        rx="6"
        fill="#0B1710"
        stroke="#365B43"
        strokeWidth="1.2"
      />
      <rect
        x={18 - rx}
        y={11 - ry}
        width={rx * 2}
        height={ry * 2}
        rx={Math.max(1.2, cornerR)}
        fill="#8E2936"
        stroke="#F3C454"
        strokeWidth="1.2"
      />
      {height > 0.25 && (
        <line
          x1={18 - rx * 0.65}
          y1={11 - ry * 0.55}
          x2={18 + rx * 0.65}
          y2={11 - ry * 0.55}
          stroke="#F4EFE4"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};

const PlantedFeetIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5.5 16.5v-4.5a2 2 0 0 1 2-2h.8a2 2 0 0 1 1.9 1.4l.7 2.6a1.6 1.6 0 0 1-1.5 2H5.5Z" />
    <path d="M18.5 16.5v-4.5a2 2 0 0 0-2-2h-.8a2 2 0 0 0-1.9 1.4l-.7 2.6a1.6 1.6 0 0 0 1.5 2h3.9Z" />
    <line x1="2.5" y1="20" x2="21.5" y2="20" strokeWidth="2.4" />
  </svg>
);

export const StoryLeftPanel: React.FC<StoryLeftPanelProps> = ({
  store,
  activeTab,
  onChangeTab,
  sceneState,
  selectedIds,
  modifyContext,
  activeCharacter,
  transformTool: _transformTool,
  onSelectTransformTool: _onSelectTransformTool,
  onSelectAndFocus,
  onToggleVisibility,
  onToggleLock,
  onDeleteSceneEntity,
  onAttachPropToParent,
  onAddLight,
  onAddCamera,
  onSwitchToCamera,
  onSelectAsset,
  onAddAssetToScene,
  onStartDragAsset,
  onSelectMotionPreset,
  onReorderMotionChain,
  onRemoveMotionChainStep,
  onToggleMotionChainLoop,
  isPlayingChain,
  onTogglePlayMotionChain,
  onSelectExpression,
  onSelectViseme,
  onChangeDialogueText,
  onChangeSpeechAudioClip,
  onPreviewSpeech,
  isSpeakingPreview,
  onSelectPuppetPart,
  onTogglePuppetMode,
  onTogglePuppetSymmetry,
  onToggleKeepFeetPlanted,
  onToggleAutoBalance,
  onResetPuppetPose,
  onUpdatePuppetJoint,
  onResetPuppetJoint,
  onUpdateHandPose,
  onApplyLookPreset,
  onUpdateLook,
  onApplyCameraFraming,
  onChangeActiveFov,
  activeViewportFov,
  onAddBeatAtPlayhead,
  onJumpToBeat,
  onSelectBeat,
  onSelectAnimLayer,
  onAddAnimLayer,
  onDuplicateAnimLayer,
  onMergeAnimLayerDown,
  onFlattenAllAnimLayers,
  onDeleteAnimLayer,
  onUpdateAnimLayer,
  onReorderAnimLayers,
}) => {
  const { currentProject, currentLevel, customAssets } = store;
  const { clips: audioClips } = useAudioLibrary();

  // SCENE tab local state
  const [sceneFilter, setSceneFilter] = useState<SceneFilterKind>('all');
  const [sceneSearch, setSceneSearch] = useState('');
  const [dragPropId, setDragPropId] = useState<string | null>(null);
  const [dropCharId, setDropCharId] = useState<string | null>(null);

  // ASSETS tab local state
  const [assetTab, setAssetTab] = useState<AssetCategoryTab>('all');
  const [assetQuery, setAssetQuery] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const speechAudioInputRef = useRef<HTMLInputElement | null>(null);

  // ANIMATE tab local state
  const [openPoseMotion, setOpenPoseMotion] = useState(false);
  const [openFaceSpeech, setOpenFaceSpeech] = useState(false);
  const [openPuppet, setOpenPuppet] = useState(true);
  const [poserSubTab, setPoserSubTab] = useState<'body' | 'hands'>('body');
  const [motionCat, setMotionCat] = useState<MotionCategoryFilter>('All');
  const [dragChainIdx, setDragChainIdx] = useState<number | null>(null);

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

  const handleImportFiles = async (files: FileList | null, tieToSpeech = false) => {
    if (!files || files.length === 0) return;
    setImportStatus('Importing...');
    try {
      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
          const isCharHint = /char|hero|human|avatar|rig|person|npc/i.test(lower);
          const meta = await store.uploadCustomGlb(file, isCharHint ? 'character' : 'prop');
          setImportStatus(`Imported ${meta.name}`);
        } else if (/\.(mp3|wav|ogg|m4a|webm)$/i.test(lower) || file.type.startsWith('audio/')) {
          const buf = await file.arrayBuffer();
          const info = await analyzeUploadedAudio(buf, file.type || 'audio/mpeg');
          const clipId = `audio_${uid()}`;
          const meta: AudioClipMeta = {
            id: clipId,
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'sfx',
            category: 'custom',
            source: 'uploaded',
            mimeType: file.type || 'audio/mpeg',
            byteSize: buf.byteLength,
            durationSec: info.durationSec || 1.5,
            loop: false,
            waveformPeaks: info.peaks,
            createdAt: new Date().toISOString(),
          };
          await saveAudioRecord(meta, buf, true);
          if (tieToSpeech) {
            onChangeSpeechAudioClip(clipId);
          }
          setImportStatus(`Imported ${meta.name}`);
        } else {
          setImportStatus('Unsupported file. Use .glb, .gltf, .mp3, .wav, or .ogg.');
        }
      }
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Import failed');
    }
  };

  // Filtered SCENE hierarchy items
  const sceneQ = sceneSearch.trim().toLowerCase();
  const characters = useMemo(
    () =>
      sceneState.items.filter(
        (i) =>
          i.kind === 'character' &&
          (!sceneQ || i.name.toLowerCase().includes(sceneQ))
      ),
    [sceneState.items, sceneQ]
  );

  const props = useMemo(
    () =>
      sceneState.items.filter(
        (i) =>
          i.kind === 'object' &&
          (!sceneQ || i.name.toLowerCase().includes(sceneQ))
      ),
    [sceneState.items, sceneQ]
  );

  const unattachedProps = useMemo(
    () => props.filter((p) => !p.parentItemId),
    [props]
  );

  const lights = useMemo(
    () =>
      (sceneState.lights ?? []).filter(
        (l) => !sceneQ || l.name.toLowerCase().includes(sceneQ)
      ),
    [sceneState.lights, sceneQ]
  );

  const cameras = useMemo(
    () =>
      sceneState.cameras.filter(
        (c) => !sceneQ || c.name.toLowerCase().includes(sceneQ)
      ),
    [sceneState.cameras, sceneQ]
  );

  const filteredMotionPresets = useMemo(
    () =>
      motionCat === 'All'
        ? STORY_MOTION_PRESETS
        : STORY_MOTION_PRESETS.filter((p) => p.category === motionCat),
    [motionCat]
  );

  const activeAnimLayer = useMemo(
    () => (activeCharacter ? getActiveTargetLayer(activeCharacter) : null),
    [activeCharacter]
  );

  const activeCharacterForLayer = useMemo((): StorySceneItem | null => {
    if (!activeCharacter || !activeAnimLayer || activeAnimLayer.isBase) {
      return activeCharacter;
    }
    return {
      ...activeCharacter,
      puppetPose: activeAnimLayer.puppetPose,
      handPoses: activeAnimLayer.handPoses,
      expressionId: activeAnimLayer.expressionId ?? activeCharacter.expressionId,
      visemeId: activeAnimLayer.visemeId ?? activeCharacter.visemeId,
    };
  }, [activeCharacter, activeAnimLayer]);

  const layerTargetItem = useMemo(() => {
    const picked = selectedIds
      .map((id) => sceneState.items.find((i) => i.id === id))
      .find((i) => i && i.kind !== 'audio');
    return picked ?? activeCharacter ?? null;
  }, [selectedIds, sceneState.items, activeCharacter]);

  const activeChain: StoryMotionChainStep[] = activeCharacter?.motionChain ?? [];
  const activeExpressionId = activeCharacterForLayer?.expressionId ?? 'neutral';
  const activeVisemeId =
    modifyContext?.kind === 'viseme'
      ? modifyContext.visemeId
      : activeCharacterForLayer?.visemeId ?? 'rest';
  const activePuppetPart: StoryPuppetPartId | null =
    modifyContext?.kind === 'puppetPart' ? modifyContext.part : null;

  const renderItemRow = (
    id: string,
    kind: 'sceneItem' | 'light' | 'camera',
    label: string,
    sub: string,
    icon: React.ReactNode,
    visible: boolean,
    locked: boolean,
    opts?: {
      indented?: boolean;
      canDelete?: boolean;
      isCharacterDropTarget?: boolean;
      propItem?: StorySceneItem;
      camIsLive?: boolean;
      onCamView?: () => void;
    }
  ) => {
    const isSelected = selectedIds.includes(id);
    const isDropOver = opts?.isCharacterDropTarget && dropCharId === id;

    return (
      <div
        key={id}
        draggable={Boolean(opts?.propItem)}
        onDragStart={(e) => {
          if (!opts?.propItem) return;
          setDragPropId(opts.propItem.id);
          e.dataTransfer.setData('text/plain', opts.propItem.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDragPropId(null);
          setDropCharId(null);
        }}
        onDragOver={(e) => {
          if (!opts?.isCharacterDropTarget || !dragPropId) return;
          e.preventDefault();
          setDropCharId(id);
        }}
        onDragLeave={() => {
          if (dropCharId === id) setDropCharId(null);
        }}
        onDrop={(e) => {
          if (!opts?.isCharacterDropTarget || !dragPropId) return;
          e.preventDefault();
          onAttachPropToParent(dragPropId, id, 'rightHand');
          setDragPropId(null);
          setDropCharId(null);
        }}
        onClick={() => onSelectAndFocus(id, kind)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onSelectAndFocus(id, kind);
        }}
        className={`group px-2.5 py-2 rounded-xl border-2 flex items-center gap-2 cursor-pointer transition-colors ${
          opts?.indented ? 'ml-5' : ''
        } ${
          isDropOver
            ? 'bg-[#2BB673]/25 border-[#2BB673]'
            : isSelected
            ? 'bg-[#F3C454]/20 border-[#F3C454] text-slate-900 dark:text-[#FFF5C8]'
            : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/60'
        }`}
      >
        <span className="shrink-0 text-[#D99B26] dark:text-[#F3C454]">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-extrabold truncate leading-tight">{label}</div>
          <div className="text-[11px] font-medium text-slate-600 dark:text-[#9CB0A3] truncate leading-tight">
            {sub}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {opts?.onCamView && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                opts.onCamView?.();
              }}
              className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase border mr-0.5 ${
                opts.camIsLive
                  ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                  : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
              }`}
            >
              {opts.camIsLive ? 'Live' : 'View'}
            </button>
          )}
          {kind !== 'camera' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleVisibility(id, kind);
              }}
              title={visible ? 'Hide' : 'Show'}
              aria-label={visible ? `Hide ${label}` : `Show ${label}`}
              className="p-1 rounded-md text-slate-500 dark:text-[#9CB0A3] hover:text-[#F3C454]"
            >
              {visible ? <Eye size={13} /> : <EyeOff size={13} className="opacity-45" />}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleLock(id, kind);
            }}
            title={locked ? 'Unlock' : 'Lock transform'}
            aria-label={locked ? `Unlock ${label}` : `Lock ${label}`}
            className={`p-1 rounded-md transition-colors ${
              locked
                ? 'text-[#F3C454]'
                : 'text-slate-500 dark:text-[#9CB0A3] hover:text-[#F3C454]'
            }`}
          >
            {locked ? <Lock size={13} /> : <Unlock size={13} className="opacity-65" />}
          </button>
          {opts?.canDelete !== false && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteSceneEntity(id, kind);
              }}
              title={`Delete ${label}`}
              aria-label={`Delete ${label}`}
              className="p-1 rounded-md text-slate-500 dark:text-[#9CB0A3] hover:text-[#F2545B]"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Story Left Studio Dock"
      className={`w-full lg:w-[310px] xl:w-[336px] shrink-0 min-h-0 flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      {/* 5 Top-Level Tabs: SCENE, ASSETS, ANIMATE, LAYERS, LOOK */}
      <div className="shrink-0 p-1.5 bg-[#D3E3D0] dark:bg-[#0F1C14] border-b-2 border-[#365B43] grid grid-cols-5 gap-1">
        {LEFT_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`py-2 px-0.5 rounded-xl text-[10px] font-black tracking-wide uppercase text-center whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3 space-y-4">
        {/* ================= 1. SCENE PANEL ================= */}
        {activeTab === 'scene' && (
          <div className="space-y-3.5">
            {/* Search & Filter */}
            <div className="space-y-2">
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-[#9CB0A3]"
                />
                <input
                  type="text"
                  value={sceneSearch}
                  onChange={(e) => setSceneSearch(e.target.value)}
                  placeholder="Filter scene items..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold focus:outline-none focus:border-[#F3C454]"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'character', label: 'Characters' },
                    { id: 'prop', label: 'Props' },
                    { id: 'light', label: 'Lights' },
                    { id: 'camera', label: 'Cameras' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSceneFilter(f.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                      sceneFilter === f.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Characters + Attached Children */}
            {(sceneFilter === 'all' || sceneFilter === 'character') && (
              <section className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    Characters ({characters.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeTab('assets');
                      setAssetTab('character');
                    }}
                    className="text-[11px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] hover:underline"
                  >
                    + Add
                  </button>
                </div>

                {characters.length === 0 ? (
                  <div className="p-2.5 rounded-xl bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/60 border border-dashed border-[#365B43] text-xs text-slate-600 dark:text-[#9CB0A3]">
                    No characters in scene. Add one from ASSETS.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {characters.map((char) => {
                      const children = props.filter((p) => p.parentItemId === char.id);
                      return (
                        <div key={char.id} className="space-y-1">
                          {renderItemRow(
                            char.id,
                            'sceneItem',
                            char.name,
                            `Motion: ${char.animSlot} · ${children.length} attached`,
                            <User size={14} />,
                            char.visible,
                            Boolean(char.locked),
                            { isCharacterDropTarget: true }
                          )}
                          {children.map((child) => {
                            const jointLabel =
                              STORY_ATTACH_JOINTS.find((j) => j.id === (child.attachJoint ?? 'root'))
                                ?.label ?? 'Root';
                            return renderItemRow(
                              child.id,
                              'sceneItem',
                              child.name,
                              `Attached to ${jointLabel}`,
                              <Link2 size={13} />,
                              child.visible,
                              Boolean(child.locked),
                              { indented: true, propItem: child }
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Props */}
            {(sceneFilter === 'all' || sceneFilter === 'prop') && (
              <section className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    Props ({sceneFilter === 'prop' ? props.length : unattachedProps.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeTab('assets');
                      setAssetTab('prop');
                    }}
                    className="text-[11px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] hover:underline"
                  >
                    + Add
                  </button>
                </div>

                {(sceneFilter === 'prop' ? props : unattachedProps).length === 0 ? (
                  <div className="p-2.5 rounded-xl bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/60 border border-dashed border-[#365B43] text-xs text-slate-600 dark:text-[#9CB0A3]">
                    Drag props onto a character row above to attach, or add props from ASSETS.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {(sceneFilter === 'prop' ? props : unattachedProps).map((prop) => {
                      const parentChar = prop.parentItemId
                        ? sceneState.items.find((c) => c.id === prop.parentItemId)
                        : null;
                      return (
                        <div key={prop.id} className="space-y-1">
                          {renderItemRow(
                            prop.id,
                            'sceneItem',
                            prop.name,
                            parentChar ? `Attached: ${parentChar.name}` : prop.subtitle ?? 'Scene Prop',
                            <Box size={14} />,
                            prop.visible,
                            Boolean(prop.locked),
                            { propItem: prop }
                          )}
                          {sceneState.items.some((i) => i.kind === 'character') && (
                            <div className="pl-2 pr-1 flex items-center gap-1.5 text-[11px]">
                              <span className="text-slate-600 dark:text-[#9CB0A3] font-semibold shrink-0">
                                Attach To:
                              </span>
                              <select
                                aria-label={`Attach ${prop.name} to parent`}
                                value={prop.parentItemId ?? ''}
                                onChange={(e) => {
                                  const nextParent = e.target.value || null;
                                  onAttachPropToParent(
                                    prop.id,
                                    nextParent,
                                    nextParent ? prop.attachJoint ?? 'rightHand' : 'root'
                                  );
                                }}
                                className="flex-1 min-w-0 px-1.5 py-0.5 rounded-lg bg-[#D1E2CE] dark:bg-[#0B1710] border border-[#365B43] text-[11px] font-bold focus:outline-none focus:border-[#F3C454]"
                              >
                                <option value="">World Ground (None)</option>
                                {sceneState.items
                                  .filter((i) => i.kind === 'character')
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Lights */}
            {(sceneFilter === 'all' || sceneFilter === 'light') && (
              <section className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    Lights ({lights.length})
                  </span>
                  <button
                    type="button"
                    onClick={onAddLight}
                    className="text-[11px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] hover:underline"
                  >
                    + Add Light
                  </button>
                </div>
                <div className="space-y-1.5">
                  {lights.map((l) =>
                    renderItemRow(
                      l.id,
                      'light',
                      l.name,
                      `${l.kind === 'directional' ? 'Directional' : 'Point'} · ${l.intensity.toFixed(1)}`,
                      <Lightbulb size={14} />,
                      l.visible,
                      Boolean(l.locked),
                      { canDelete: lights.length > 1 }
                    )
                  )}
                </div>
              </section>
            )}

            {/* Cameras */}
            {(sceneFilter === 'all' || sceneFilter === 'camera') && (
              <section className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    Cameras ({cameras.length + 1})
                  </span>
                  <button
                    type="button"
                    onClick={onAddCamera}
                    className="text-[11px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] hover:underline"
                  >
                    + Add Camera
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onSwitchToCamera('studio')}
                  className={`w-full px-2.5 py-2 rounded-xl border-2 flex items-center justify-between gap-2 text-left transition-colors ${
                    sceneState.activeCameraId === 'studio'
                      ? 'bg-[#2BB673]/20 border-[#2BB673]'
                      : 'bg-[#D1E2CE]/60 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Video size={14} className="text-[#2BB673] shrink-0" />
                    <span className="text-xs font-extrabold truncate">Studio Orbit</span>
                  </div>
                  {sceneState.activeCameraId === 'studio' && (
                    <span className="text-[10px] font-black uppercase text-[#2BB673]">Active</span>
                  )}
                </button>

                <div className="space-y-1.5">
                  {cameras.map((cam) =>
                    renderItemRow(
                      cam.id,
                      'camera',
                      cam.name,
                      `FOV ${cam.fov}°${cam.dofEnabled ? ' · DOF' : ''}`,
                      <Camera size={14} />,
                      true,
                      Boolean(cam.locked),
                      {
                        canDelete: cameras.length > 1,
                        camIsLive: sceneState.activeCameraId === cam.id,
                        onCamView: () => onSwitchToCamera(cam.id),
                      }
                    )
                  )}
                </div>
              </section>
            )}

            {/* Story Beats / Shot Markers */}
            {sceneFilter === 'all' && (
              <section className="space-y-1.5 pt-1 border-t border-[#365B43]/60">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#2BB673]">
                    Story Beats ({(sceneState.beats ?? []).length})
                  </span>
                  <button
                    type="button"
                    onClick={onAddBeatAtPlayhead}
                    className="text-[11px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] hover:underline"
                  >
                    + Add Beat
                  </button>
                </div>

                {(sceneState.beats ?? []).length === 0 ? (
                  <div className="p-2.5 rounded-xl bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/60 border border-dashed border-[#365B43] text-xs text-slate-600 dark:text-[#9CB0A3]">
                    Add Story Beats to mark key moments and jump between shots.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {[...(sceneState.beats ?? [])]
                      .sort((a, b) => a.time - b.time)
                      .map((beat) => {
                        const isSel =
                          modifyContext?.kind === 'beat' && modifyContext.beatId === beat.id;
                        const camLabel = beat.cameraId
                          ? beat.cameraId === 'studio'
                            ? 'Studio'
                            : sceneState.cameras.find((c) => c.id === beat.cameraId)?.name ?? 'Cam'
                          : null;
                        return (
                          <button
                            key={beat.id}
                            type="button"
                            onClick={() => {
                              onJumpToBeat(beat);
                              onSelectBeat(beat.id);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-xl border-2 flex items-center justify-between gap-2 text-left transition-colors ${
                              isSel
                                ? 'bg-[#F3C454]/20 border-[#F3C454]'
                                : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#2BB673]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Flag size={12} className="text-[#2BB673] shrink-0" />
                              <span className="text-xs font-extrabold truncate">{beat.name}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {camLabel && (
                                <span className="text-[10px] font-bold text-[#38BDF8]">
                                  {camLabel}
                                </span>
                              )}
                              <span className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-[#9CB0A3]">
                                {formatFrameTimecode(
                                  beat.time,
                                  sceneState.duration,
                                  sceneState.fps ?? 30
                                )}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* ================= 2. ASSETS PANEL ================= */}
        {activeTab === 'assets' && (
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
                  onClick={() => setAssetTab(tab.id)}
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
                  accept=".glb,.gltf,.mp3,.wav,.ogg,.m4a"
                  className="hidden"
                  onChange={(e) => void handleImportFiles(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className={`w-full py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <Upload size={14} />
                  <span>Upload .GLB / Rigged Model / Audio</span>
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
        )}

        {/* ================= 3. ANIMATE PANEL ================= */}
        {activeTab === 'animate' && (
          <div className="space-y-3">
            {/* Section 1 (Top): Puppet Manipulation / Poser */}
            <section className="rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenPuppet((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-left bg-[#C3D7C0]/70 dark:bg-[#13241A]"
              >
                <div className="flex items-center gap-1.5">
                  <User size={13} className="text-[#D99B26] dark:text-[#F3C454]" />
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                    Poser / Mannequin
                  </span>
                </div>
                {openPuppet ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>

              {openPuppet && (
                <div className="p-2.5 space-y-2">
                  {/* Compressed Single-Row Icon Toolbar */}
                  <div className="flex items-center gap-1 flex-wrap">
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-[#C3D7C0]/70 dark:bg-[#13241A] border border-[#365B43]">
                      <button
                        type="button"
                        onClick={() => setPoserSubTab('body')}
                        title="Body Mannequin"
                        aria-label="Body Mannequin"
                        className={`p-1.5 rounded-md transition-colors ${
                          poserSubTab === 'body'
                            ? 'bg-[#F3C454] text-[#171C18] shadow-sm'
                            : 'text-slate-700 dark:text-[#DCE8DC] hover:text-[#F3C454]'
                        }`}
                      >
                        <User size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPoserSubTab('hands');
                          if (activePuppetPart !== 'leftHand' && activePuppetPart !== 'rightHand') {
                            onSelectPuppetPart('rightHand');
                          }
                        }}
                        title="Hand & Fingers"
                        aria-label="Hand & Fingers"
                        className={`p-1.5 rounded-md transition-colors ${
                          poserSubTab === 'hands'
                            ? 'bg-[#F3C454] text-[#171C18] shadow-sm'
                            : 'text-slate-700 dark:text-[#DCE8DC] hover:text-[#F3C454]'
                        }`}
                      >
                        <Hand size={13} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={onTogglePuppetMode}
                      title={
                        activeCharacter?.puppetMode === 'IK'
                          ? 'IK Mode (click for FK)'
                          : 'FK Mode (click for IK)'
                      }
                      className={`px-2 py-1 rounded-lg text-[10px] font-black ${EMBOSSED_TAB_BASE} ${
                        activeCharacter?.puppetMode === 'IK' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      {activeCharacter?.puppetMode === 'IK' ? 'IK' : 'FK'}
                    </button>

                    <button
                      type="button"
                      onClick={onToggleKeepFeetPlanted}
                      title="Keep Feet Planted"
                      aria-label="Keep Feet Planted"
                      className={`p-1.5 rounded-lg inline-flex items-center justify-center ${EMBOSSED_TAB_BASE} ${
                        activeCharacter?.keepFeetPlanted !== false
                          ? EMBOSSED_TAB_GREEN
                          : EMBOSSED_TAB_DARK
                      }`}
                    >
                      <PlantedFeetIcon size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={onToggleAutoBalance}
                      title="Auto-Balance"
                      aria-label="Auto-Balance"
                      className={`p-1.5 rounded-lg inline-flex items-center justify-center ${EMBOSSED_TAB_BASE} ${
                        activeCharacter?.autoBalance !== false
                          ? EMBOSSED_TAB_GREEN
                          : EMBOSSED_TAB_DARK
                      }`}
                    >
                      <Scale size={13} />
                    </button>

                    <div className="flex items-center gap-1 ml-auto">
                      <button
                        type="button"
                        onClick={onTogglePuppetSymmetry}
                        title="Mirror pose changes to opposite limb"
                        aria-label="Mirror"
                        className={`p-1.5 rounded-lg inline-flex items-center justify-center ${EMBOSSED_TAB_BASE} ${
                          activeCharacter?.puppetSymmetry ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                        }`}
                      >
                        <FlipHorizontal2 size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={onResetPuppetPose}
                        title="Reset Pose"
                        aria-label="Reset Pose"
                        className={`p-1.5 rounded-lg inline-flex items-center justify-center ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                      >
                        <RotateCcw size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Interactive Mannequin Poser Component with Axis Sliders & Hand Controls */}
                  {activeAnimLayer && !activeAnimLayer.isBase && (
                    <div className="px-2 py-1 rounded-lg bg-[#F3C454]/15 border border-[#F3C454]/60 text-[10px] font-extrabold text-[#8B5E00] dark:text-[#F3C454] flex items-center justify-between gap-2">
                      <span className="truncate">Recording Layer: {activeAnimLayer.name}</span>
                      <span className="uppercase text-[9px] shrink-0">{activeAnimLayer.blendMode}</span>
                    </div>
                  )}
                  <StoryMannequinPoser
                    character={activeCharacterForLayer}
                    activePartId={activePuppetPart}
                    activeTab={poserSubTab}
                    onChangeTab={setPoserSubTab}
                    hideTabSwitcher
                    onSelectPart={onSelectPuppetPart}
                    onUpdatePuppetJoint={(charId, partId, pose, mirror) => {
                      if (onUpdatePuppetJoint) {
                        onUpdatePuppetJoint(charId, partId, pose, mirror);
                      }
                    }}
                    onResetPuppetJoint={(charId, partId) => {
                      if (onResetPuppetJoint) {
                        onResetPuppetJoint(charId, partId);
                      }
                    }}
                    onResetAllPuppetJoints={onResetPuppetPose}
                    onUpdateHandPose={(charId, side, pose, mirror) => {
                      if (onUpdateHandPose) {
                        onUpdateHandPose(charId, side, pose, mirror);
                      }
                    }}
                  />
                </div>
              )}
            </section>

            {/* Section 2: Pose / Motion (Collapsed by default) */}
            <section className="rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenPoseMotion((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-left bg-[#C3D7C0]/70 dark:bg-[#13241A]"
              >
                <span className="text-xs font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                  Pose / Motion
                </span>
                {openPoseMotion ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>

              {openPoseMotion && (
                <div className="p-2.5 space-y-3">
                  <div className="flex flex-wrap gap-1">
                    {(['All', 'Idles', 'Walks', 'Runs', 'Reactions', 'Gestures'] as const).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setMotionCat(cat)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                            motionCat === cat ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                          }`}
                        >
                          {cat}
                        </button>
                      )
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {filteredMotionPresets.map((preset) => {
                      const active =
                        modifyContext?.kind === 'motionPreset' &&
                        modifyContext.preset.id === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectMotionPreset(preset)}
                          className={`p-2 rounded-xl border-2 text-left transition-colors ${
                            active
                              ? 'bg-[#F3C454]/20 border-[#F3C454]'
                              : 'bg-[#E6F0E4]/70 dark:bg-[#15251B] border-[#365B43]/80 hover:border-[#F3C454]/70'
                          }`}
                        >
                          <div className="text-xs font-extrabold truncate">{preset.label}</div>
                          <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] truncate">
                            {preset.category}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Motion Chaining Queue */}
                  <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC]">
                        Motion Chain ({activeChain.length})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={onToggleMotionChainLoop}
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                            activeCharacter?.motionChainLoop !== false
                              ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                              : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                          }`}
                        >
                          Loop
                        </button>
                        <button
                          type="button"
                          disabled={activeChain.length === 0}
                          onClick={onTogglePlayMotionChain}
                          className={`px-2 py-0.5 rounded text-[10px] font-black inline-flex items-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${
                            isPlayingChain ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
                          }`}
                        >
                          {isPlayingChain ? <Square size={9} /> : <Play size={9} />}
                          <span>{isPlayingChain ? 'Stop' : 'Play'}</span>
                        </button>
                      </div>
                    </div>

                    {activeChain.length === 0 ? (
                      <div className="text-[11px] text-slate-600 dark:text-[#9CB0A3] px-1">
                        Click a preset above, then click Add to Motion Chain in MODIFY.
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {activeChain.map((step, idx) => (
                          <div
                            key={step.id}
                            draggable
                            onDragStart={() => setDragChainIdx(idx)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (dragChainIdx !== null && dragChainIdx !== idx) {
                                onReorderMotionChain(dragChainIdx, idx);
                              }
                              setDragChainIdx(null);
                            }}
                            className="px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] flex items-center gap-1.5 text-xs"
                          >
                            <GripVertical
                              size={12}
                              className="text-slate-500 cursor-grab shrink-0"
                            />
                            <span className="font-mono text-[10px] text-[#D99B26] dark:text-[#F3C454] shrink-0">
                              {idx + 1}.
                            </span>
                            <span className="font-bold truncate flex-1">{step.label}</span>
                            <span className="text-[10px] font-mono text-slate-500 dark:text-[#9CB0A3]">
                              {step.speed.toFixed(1)}x
                            </span>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onReorderMotionChain(idx, idx - 1)}
                              className="p-0.5 disabled:opacity-30 hover:text-[#F3C454]"
                              title="Move up"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeChain.length - 1}
                              onClick={() => onReorderMotionChain(idx, idx + 1)}
                              className="p-0.5 disabled:opacity-30 hover:text-[#F3C454]"
                              title="Move down"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveMotionChainStep(step.id)}
                              className="p-0.5 hover:text-[#F2545B]"
                              title="Remove from chain"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Section 3: Face Key / Speech (Collapsed by default) */}
            <section className="rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaceSpeech((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-left bg-[#C3D7C0]/70 dark:bg-[#13241A]"
              >
                <span className="text-xs font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                  Face Key / Speech
                </span>
                {openFaceSpeech ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>

              {openFaceSpeech && (
                <div className="p-2.5 space-y-3">
                  {/* Expression Presets */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Expression Presets
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {STORY_EXPRESSION_PRESETS.map((exp) => {
                        const active = activeExpressionId === exp.id;
                        return (
                          <button
                            key={exp.id}
                            type="button"
                            onClick={() => onSelectExpression(exp.id)}
                            className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold truncate ${EMBOSSED_TAB_BASE} ${
                              active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                            }`}
                          >
                            {exp.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Voice & Audio */}
                  <div className="space-y-1.5 pt-1 border-t border-[#365B43]/60">
                    <div className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Voice &amp; Dialogue
                    </div>
                    <textarea
                      rows={2}
                      value={activeCharacter?.dialogueText ?? ''}
                      onChange={(e) => onChangeDialogueText(e.target.value)}
                      placeholder="Type dialogue line for lip-sync..."
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-semibold resize-none focus:outline-none focus:border-[#F3C454]"
                    />
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Attached speech audio clip"
                        value={activeCharacter?.speechAudioClipId ?? ''}
                        onChange={(e) => onChangeSpeechAudioClip(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
                      >
                        <option value="">Synthesized Lip-Sync (Text)</option>
                        {audioClips.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <input
                        ref={speechAudioInputRef}
                        type="file"
                        accept=".mp3,.wav,.ogg,.m4a,audio/*"
                        className="hidden"
                        onChange={(e) => void handleImportFiles(e.target.files, true)}
                      />
                      <button
                        type="button"
                        onClick={() => speechAudioInputRef.current?.click()}
                        title="Upload audio clip for speech"
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                      >
                        <Upload size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={onPreviewSpeech}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
                          isSpeakingPreview ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
                        }`}
                      >
                        <Mic size={11} />
                        <span>{isSpeakingPreview ? 'Stop' : 'Speak'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Interactive Phoneme / Viseme Chart */}
                  <div className="space-y-1.5 pt-1 border-t border-[#365B43]/60">
                    <div className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Phoneme / Viseme Chart
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {STORY_VISEME_CHART.map((vis) => {
                        const isSelected = activeVisemeId === vis.id && modifyContext?.kind === 'viseme';
                        return (
                          <button
                            key={vis.id}
                            type="button"
                            onClick={() => onSelectViseme(vis.id)}
                            title={`${vis.label} — ${vis.examples}`}
                            className={`p-1.5 rounded-xl border-2 flex flex-col items-center gap-1 transition-colors ${
                              isSelected
                                ? 'bg-[#F3C454]/20 border-[#F3C454]'
                                : 'bg-[#E6F0E4]/75 dark:bg-[#15251B] border-[#365B43]/80 hover:border-[#F3C454]/70'
                            }`}
                          >
                            <VisemeMouthGlyph
                              width={vis.mouthWidth}
                              height={vis.mouthHeight}
                              roundness={vis.roundness}
                            />
                            <span className="text-[10px] font-extrabold truncate max-w-full">
                              {vis.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================= 4. LAYERS PANEL ================= */}
        {activeTab === 'layers' && (
          <StoryLayersPanel
            targetItem={layerTargetItem}
            selectedLayerId={
              modifyContext?.kind === 'animLayer' &&
              modifyContext.itemId === layerTargetItem?.id
                ? modifyContext.layerId
                : layerTargetItem?.activeLayerId ?? BASE_LAYER_ID
            }
            onSelectLayer={onSelectAnimLayer}
            onAddLayer={onAddAnimLayer}
            onDuplicateLayer={onDuplicateAnimLayer}
            onMergeLayerDown={onMergeAnimLayerDown}
            onFlattenAllLayers={onFlattenAllAnimLayers}
            onDeleteLayer={onDeleteAnimLayer}
            onUpdateLayer={onUpdateAnimLayer}
            onReorderLayers={onReorderAnimLayers}
          />
        )}

        {/* ================= 5. LOOK PANEL ================= */}
        {activeTab === 'look' && (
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

            {/* Camera Framing Helpers */}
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
        )}
      </div>
    </aside>
  );
};
