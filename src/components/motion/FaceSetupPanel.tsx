import React from 'react';
import {
  Crosshair,
  Eye,
  FlipHorizontal2,
  Maximize2,
  Move,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  FaceAnchorId,
  FaceGazeMode,
  FaceRigTestPose,
  ProceduralFaceRigSettings,
} from '../../types/maker';
import {
  cloneProceduralFaceRigSettings,
  createDefaultProceduralFaceRigSettings,
  DEFAULT_FACE_RIG_TEST_POSE,
  FACE_ANCHOR_META,
  type ProceduralFaceRigStats,
} from '../../three/facialRig/proceduralFaceRig';

export interface FaceSetupPanelProps {
  settings: ProceduralFaceRigSettings | undefined;
  stats: ProceduralFaceRigStats | null;
  selectedAnchor: FaceAnchorId;
  gizmoMode: 'translate' | 'scale';
  showGuides: boolean;
  testPose: FaceRigTestPose;
  variant?: 'vault' | 'voice';
  onSelectAnchor: (id: FaceAnchorId) => void;
  onChangeGizmoMode: (mode: 'translate' | 'scale') => void;
  onToggleGuides: () => void;
  onChangeSettings: (next: ProceduralFaceRigSettings) => void;
  onAutoFit: () => void;
  onFrameHead?: () => void;
  onChangeTestPose: (next: FaceRigTestPose) => void;
}

const IRIS_SWATCHES = ['#4A7BD0', '#6E472B', '#2F9E66', '#B7791F', '#6B5CE7', '#334155'];
const EYELID_SWATCHES = ['#C58B65', '#A96B44', '#E0B899', '#7D5136', '#5A4A42', '#94A3B8'];

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export const FaceSetupPanel: React.FC<FaceSetupPanelProps> = ({
  settings,
  stats,
  selectedAnchor,
  gizmoMode,
  showGuides,
  testPose,
  variant = 'vault',
  onSelectAnchor,
  onChangeGizmoMode,
  onToggleGuides,
  onChangeSettings,
  onAutoFit,
  onFrameHead,
  onChangeTestPose,
}) => {
  const isVoice = variant === 'voice';
  const cfg = settings ?? createDefaultProceduralFaceRigSettings();
  const isEnabled = Boolean(settings?.enabled);

  const surfaceCls = isVoice
    ? 'rounded-xl border border-[#2d584b] bg-[#132924]/90 p-3 text-[#f3ead3]'
    : 'rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#12151E] p-3.5 text-slate-900 dark:text-white';
  const subTextCls = isVoice ? 'text-[#f3ead3]/70' : 'text-slate-500 dark:text-[#949BB0]';
  const btnIdleCls = isVoice
    ? 'bg-[#0e1d18] text-[#f3ead3]/85 hover:bg-[#1b3a32] border border-[#2d584b]'
    : 'bg-white dark:bg-[#1A1F2B] text-slate-700 dark:text-[#C8D0E4] hover:bg-slate-100 dark:hover:bg-[#242A3A] border border-slate-200 dark:border-white/[0.08]';
  const btnActiveCls = isVoice
    ? 'bg-[#f2b84b] text-[#0e1d18] border border-[#f2b84b]'
    : 'bg-[#7C5CFF] text-white border border-[#7C5CFF]';
  const accentRangeCls = isVoice ? 'accent-[#f2b84b]' : 'accent-[#7C5CFF]';

  const commitPatch = (updater: (draft: ProceduralFaceRigSettings) => void) => {
    const draft = cloneProceduralFaceRigSettings(cfg)!;
    updater(draft);
    onChangeSettings(draft);
  };

  const handleToggleEnabled = () => {
    if (!isEnabled) {
      if (!settings) {
        onAutoFit();
      } else {
        commitPatch((d) => {
          d.enabled = true;
        });
      }
      onFrameHead?.();
    } else {
      commitPatch((d) => {
        d.enabled = false;
      });
      onChangeTestPose({ ...DEFAULT_FACE_RIG_TEST_POSE });
    }
  };

  const updateAnchorPosition = (axisIdx: 0 | 1 | 2, val: number) => {
    const v = round3(val);
    commitPatch((d) => {
      if (selectedAnchor === 'eyeL') {
        d.eyeL.position[axisIdx] = d.symmetryX && axisIdx === 0 ? Math.max(0.004, v) : v;
        if (d.symmetryX) {
          d.eyeR.position = [-d.eyeL.position[0], d.eyeL.position[1], d.eyeL.position[2]];
        }
      } else if (selectedAnchor === 'eyeR') {
        d.eyeR.position[axisIdx] = d.symmetryX && axisIdx === 0 ? Math.min(-0.004, v) : v;
        if (d.symmetryX) {
          d.eyeL.position = [-d.eyeR.position[0], d.eyeR.position[1], d.eyeR.position[2]];
        }
      } else if (selectedAnchor === 'upperJawPivot') {
        d.upperJawPivot.position[axisIdx] = d.symmetryX && axisIdx === 0 ? 0 : v;
      } else if (selectedAnchor === 'lowerJawPivot') {
        d.lowerJawPivot.position[axisIdx] = d.symmetryX && axisIdx === 0 ? 0 : v;
      } else {
        d.mouthCavity.position[axisIdx] = d.symmetryX && axisIdx === 0 ? 0 : v;
      }
    });
  };

  const updateAnchorRadius = (val: number) => {
    const v = round3(val);
    commitPatch((d) => {
      if (selectedAnchor === 'eyeL') {
        d.eyeL.radius = v;
        if (d.symmetryX) d.eyeR.radius = v;
      } else if (selectedAnchor === 'eyeR') {
        d.eyeR.radius = v;
        if (d.symmetryX) d.eyeL.radius = v;
      } else if (selectedAnchor === 'upperJawPivot') {
        d.upperJawPivot.radius = v;
      } else if (selectedAnchor === 'lowerJawPivot') {
        d.lowerJawPivot.radius = v;
      }
    });
  };

  const updateMouthScale = (axisIdx: 0 | 1 | 2, val: number) => {
    const v = round3(val);
    commitPatch((d) => {
      d.mouthCavity.scale[axisIdx] = v;
    });
  };

  const currentPos: [number, number, number] =
    selectedAnchor === 'eyeL'
      ? cfg.eyeL.position
      : selectedAnchor === 'eyeR'
      ? cfg.eyeR.position
      : selectedAnchor === 'upperJawPivot'
      ? cfg.upperJawPivot.position
      : selectedAnchor === 'lowerJawPivot'
      ? cfg.lowerJawPivot.position
      : cfg.mouthCavity.position;

  const currentRadius =
    selectedAnchor === 'eyeL'
      ? cfg.eyeL.radius
      : selectedAnchor === 'eyeR'
      ? cfg.eyeR.radius
      : selectedAnchor === 'upperJawPivot'
      ? cfg.upperJawPivot.radius
      : selectedAnchor === 'lowerJawPivot'
      ? cfg.lowerJawPivot.radius
      : 0;

  const selectedMeta = FACE_ANCHOR_META.find((m) => m.id === selectedAnchor) ?? FACE_ANCHOR_META[0];

  const updateManualTest = (patch: Partial<FaceRigTestPose>) => {
    onChangeTestPose({
      ...testPose,
      active: true,
      talkWave: false,
      ...patch,
    });
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Master Enable & Auto-Fit Header */}
      <div className={surfaceCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold tracking-tight">Procedural Facial Rig &amp; Attachments</h4>
            <p className={`text-[11px] mt-0.5 ${subTextCls}`}>
              Spawns eyes, eyelids, skinned Upper/Lower Jaw bones, mouth cavity, teeth &amp; tongue on the Head bone.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onFrameHead && (
              <button
                type="button"
                onClick={onFrameHead}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
              >
                <Crosshair size={12} />
                <span>Frame Head</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleEnabled}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                isEnabled ? btnActiveCls : btnIdleCls
              }`}
            >
              {isEnabled ? 'Face Rig Active' : 'Enable Face Rig'}
            </button>
          </div>
        </div>

        {/* Clean Unboxed Diagnostic Metadata Line */}
        {isEnabled && (
          <div className={`mt-2.5 pt-2.5 border-t ${isVoice ? 'border-[#2d584b]' : 'border-slate-200 dark:border-white/[0.08]'} flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums ${subTextCls}`}>
            <span>Head: <strong className={isVoice ? 'text-[#f3ead3]' : 'text-slate-900 dark:text-white'}>{stats?.headBoneName ?? 'Searching...'}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Lower Jaw: <strong className={isVoice ? 'text-[#f2b84b]' : 'text-rose-500 dark:text-rose-400'}>{stats?.lowerJawVertexCount ?? 0} verts</strong></span>
            <span aria-hidden="true">·</span>
            <span>Upper Jaw: <strong className={isVoice ? 'text-[#f2b84b]' : 'text-amber-600 dark:text-amber-400'}>{stats?.upperJawVertexCount ?? 0} verts</strong></span>
            <span aria-hidden="true">·</span>
            <span>Head Mesh: {stats?.totalHeadVertexCount ?? 0} verts</span>
          </div>
        )}
      </div>

      {isEnabled && (
        <>
          {/* 1. Interactive 3D Face Anchors */}
          <div className={`${surfaceCls} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">Face Anchors (3D Gizmos)</span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('translate')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    gizmoMode === 'translate' ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Move size={11} />
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('scale')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    gizmoMode === 'scale' ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Maximize2 size={11} />
                  <span>Scale</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitPatch((d) => {
                      d.symmetryX = !d.symmetryX;
                      if (d.symmetryX) {
                        d.eyeR = {
                          position: [-Math.abs(d.eyeL.position[0]), d.eyeL.position[1], d.eyeL.position[2]],
                          radius: d.eyeL.radius,
                        };
                        d.eyeL.position[0] = Math.abs(d.eyeL.position[0]);
                        d.upperJawPivot.position[0] = 0;
                        d.lowerJawPivot.position[0] = 0;
                        d.mouthCavity.position[0] = 0;
                      }
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    cfg.symmetryX ? btnActiveCls : btnIdleCls
                  }`}
                  title="Mirror Eye_L / Eye_R across X=0 and keep jaw/mouth anchors centered"
                >
                  <FlipHorizontal2 size={11} />
                  <span>X-Sym</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleGuides}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    showGuides ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Eye size={11} />
                  <span>{showGuides ? 'Guides On' : 'Guides Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={onAutoFit}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
                  title="Re-estimate anchor placements from Head bone vertices"
                >
                  <Sparkles size={11} />
                  <span>Auto-Fit</span>
                </button>
              </div>
            </div>

            {/* 5 Anchor Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {FACE_ANCHOR_META.map((anchor) => {
                const active = selectedAnchor === anchor.id;
                return (
                  <button
                    key={anchor.id}
                    type="button"
                    onClick={() => onSelectAnchor(anchor.id)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold text-left inline-flex items-center gap-1.5 transition-colors whitespace-nowrap truncate ${
                      active ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    <span
                      className="inline-block size-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: anchor.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{anchor.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <p className={`text-[11px] ${subTextCls}`}>{selectedMeta.hint}</p>

            {/* Position & Radius/Scale Sliders for Selected Anchor */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-1">
              {(
                [
                  ['X (Left / Right)', 0, -0.35, 0.35],
                  ['Y (Down / Up)', 1, -0.35, 0.45],
                  ['Z (Back / Front)', 2, -0.25, 0.55],
                ] as const
              ).map(([label, idx, min, max]) => {
                const lockedCenter =
                  cfg.symmetryX &&
                  idx === 0 &&
                  (selectedAnchor === 'upperJawPivot' ||
                    selectedAnchor === 'lowerJawPivot' ||
                    selectedAnchor === 'mouthCavity');
                return (
                  <label key={label} className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>{label}</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {currentPos[idx].toFixed(3)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={0.002}
                      disabled={lockedCenter}
                      value={currentPos[idx]}
                      onChange={(e) => updateAnchorPosition(idx, Number(e.target.value))}
                      className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                    />
                  </label>
                );
              })}

              {selectedAnchor !== 'mouthCavity' ? (
                <label className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={subTextCls}>
                      {selectedAnchor === 'eyeL' || selectedAnchor === 'eyeR'
                        ? 'Eye Radius'
                        : 'Skin Influence Radius'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold">
                      {currentRadius.toFixed(3)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={selectedAnchor === 'eyeL' || selectedAnchor === 'eyeR' ? 0.008 : 0.025}
                    max={selectedAnchor === 'eyeL' || selectedAnchor === 'eyeR' ? 0.14 : 0.42}
                    step={0.002}
                    value={currentRadius}
                    onChange={(e) => updateAnchorRadius(Number(e.target.value))}
                    className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                  />
                </label>
              ) : (
                <>
                  {(
                    [
                      ['Cavity Width (X)', 0, 0.02, 0.28],
                      ['Cavity Height (Y)', 1, 0.015, 0.22],
                      ['Cavity Depth (Z)', 2, 0.02, 0.28],
                    ] as const
                  ).map(([label, idx, min, max]) => (
                    <label key={label} className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>{label}</span>
                        <span className="font-mono tabular-nums font-semibold">
                          {cfg.mouthCavity.scale[idx].toFixed(3)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={0.002}
                        value={cfg.mouthCavity.scale[idx]}
                        onChange={(e) => updateMouthScale(idx, Number(e.target.value))}
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </label>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* 2. Attachments, Eye Styling & Gaze Controller */}
          <div className={`${surfaceCls} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">Eyes, Eyelids &amp; Mouth Attachments</span>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['showEyes', 'Eyes & Lids'],
                    ['showMouthInternals', 'Teeth & Tongue'],
                    ['enableJawSkinning', 'Jaw Bones'],
                    ['autoBlink', 'Auto-Blink'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      commitPatch((d) => {
                        d[key] = !d[key];
                      })
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                      cfg[key] ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Iris Color & Pupil Size */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Iris Color</span>
                  <div className="flex items-center gap-1">
                    {IRIS_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Iris ${hex}`}
                        onClick={() =>
                          commitPatch((d) => {
                            d.irisColor = hex;
                          })
                        }
                        className={`size-4 rounded-full border ${
                          cfg.irisColor.toLowerCase() === hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-black/25'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={cfg.irisColor}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.irisColor = e.target.value;
                        })
                      }
                      className="size-5 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>
                <label className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={subTextCls}>Pupil Size</span>
                    <span className="font-mono tabular-nums">{Math.round(cfg.pupilSize * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={0.62}
                    step={0.02}
                    value={cfg.pupilSize}
                    onChange={(e) =>
                      commitPatch((d) => {
                        d.pupilSize = Number(e.target.value);
                      })
                    }
                    className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                  />
                </label>
              </div>

              {/* Eyelid Color & Gaze Mode */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Eyelid Color</span>
                  <div className="flex items-center gap-1">
                    {EYELID_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Eyelid ${hex}`}
                        onClick={() =>
                          commitPatch((d) => {
                            d.eyelidColor = hex;
                          })
                        }
                        className={`size-4 rounded-full border ${
                          cfg.eyelidColor.toLowerCase() === hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-black/25'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={cfg.eyelidColor}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.eyelidColor = e.target.value;
                        })
                      }
                      className="size-5 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={subTextCls}>Gaze Tracking</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['camera', 'Camera'],
                        ['target', 'Speaker'],
                        ['manual', 'Manual'],
                      ] as [FaceGazeMode, string][]
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          commitPatch((d) => {
                            d.gazeMode = mode;
                          })
                        }
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${
                          cfg.gazeMode === mode ? btnActiveCls : btnIdleCls
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Jaw Range Calibration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Lower Jaw Max Open</span>
                  <span className="font-mono tabular-nums">{cfg.lowerJawMaxDeg ?? 28}°</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={50}
                  step={1}
                  value={cfg.lowerJawMaxDeg ?? 28}
                  onChange={(e) =>
                    commitPatch((d) => {
                      d.lowerJawMaxDeg = Number(e.target.value);
                    })
                  }
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Upper Jaw Max Lift</span>
                  <span className="font-mono tabular-nums">{cfg.upperJawMaxDeg ?? 8}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={cfg.upperJawMaxDeg ?? 8}
                  onChange={(e) =>
                    commitPatch((d) => {
                      d.upperJawMaxDeg = Number(e.target.value);
                    })
                  }
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>
            </div>
          </div>

          {/* 3. Live Manual Override Sliders & Talk/Blink Test */}
          <div className={`${surfaceCls} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">Live Rig Controls &amp; Test</span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeTestPose({
                      ...testPose,
                      active: !testPose.talkWave,
                      talkWave: !testPose.talkWave,
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    testPose.talkWave ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Volume2 size={11} />
                  <span>{testPose.talkWave ? 'Stop Talk Test' : 'Test Talking'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeTestPose({
                      ...testPose,
                      blinkNonce: (testPose.blinkNonce ?? 0) + 1,
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${btnIdleCls}`}
                >
                  Blink Now
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTestPose({ ...DEFAULT_FACE_RIG_TEST_POSE })}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
                >
                  <RotateCcw size={11} />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Lower Jaw Open</span>
                  <span className="font-mono tabular-nums">{Math.round(testPose.lowerJawOpen * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={testPose.lowerJawOpen}
                  onChange={(e) => updateManualTest({ lowerJawOpen: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Upper Jaw Lift</span>
                  <span className="font-mono tabular-nums">{Math.round(testPose.upperJawLift * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={testPose.upperJawLift}
                  onChange={(e) => updateManualTest({ upperJawLift: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Eyelids (Closed / Wide)</span>
                  <span className="font-mono tabular-nums">{Math.round(testPose.eyeOpen * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.45}
                  step={0.02}
                  value={testPose.eyeOpen}
                  onChange={(e) => updateManualTest({ eyeOpen: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Eye Gaze Left / Right</span>
                  <span className="font-mono tabular-nums">{testPose.eyeYaw.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.eyeYaw}
                  onChange={(e) => updateManualTest({ eyeYaw: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Eye Gaze Down / Up</span>
                  <span className="font-mono tabular-nums">{testPose.eyePitch.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.eyePitch}
                  onChange={(e) => updateManualTest({ eyePitch: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Tongue Tip Curl (L / T / D)</span>
                  <span className="font-mono tabular-nums">{testPose.tongueTip.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.tongueTip}
                  onChange={(e) => updateManualTest({ tongueTip: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Tongue Pull Back / Out (O / U)</span>
                  <span className="font-mono tabular-nums">{testPose.tongueOut.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.tongueOut}
                  onChange={(e) => updateManualTest({ tongueOut: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Tongue Flatten / Lift (AA)</span>
                  <span className="font-mono tabular-nums">{testPose.tongueLift.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.tongueLift}
                  onChange={(e) => updateManualTest({ tongueLift: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>
            </div>

            {/* Quick Phoneme Tongue & Jaw Test Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className={`text-[11px] font-semibold ${subTextCls}`}>Quick Shapes:</span>
              {(
                [
                  ['Rest', { lowerJawOpen: 0, upperJawLift: 0, tongueTip: 0, tongueOut: 0, tongueLift: 0 }],
                  ['AA (Flatten)', { lowerJawOpen: 0.9, upperJawLift: 0.45, tongueTip: 0, tongueOut: -0.1, tongueLift: -0.75 }],
                  ['L / T / D (Tip Up)', { lowerJawOpen: 0.45, upperJawLift: 0.15, tongueTip: 0.95, tongueOut: 0.1, tongueLift: 0.2 }],
                  ['O / U (Pull Back)', { lowerJawOpen: 0.55, upperJawLift: 0.35, tongueTip: 0, tongueOut: -0.85, tongueLift: 0.25 }],
                ] as const
              ).map(([label, preset]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => updateManualTest(preset)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${btnIdleCls}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
