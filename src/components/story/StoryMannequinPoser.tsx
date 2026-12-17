import React, { useRef, useState } from 'react';
import {
  FlipHorizontal2,
  Hand,
  RotateCcw,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  StoryHandGesturePresetId,
  StoryHandPose,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
} from '../../types/maker';
import {
  clampNum,
  DEFAULT_HAND_POSE,
  EMPTY_PUPPET_JOINT_POSE,
  STORY_HAND_GESTURE_PRESETS,
  STORY_PUPPET_PARTS,
} from './storyHelpers';

export interface StoryMannequinPoserProps {
  character: StorySceneItem | null;
  activePartId: StoryPuppetPartId | null;
  onSelectPart: (partId: StoryPuppetPartId | null) => void;
  onUpdatePuppetJoint: (
    charId: string,
    partId: StoryPuppetPartId,
    pose: Partial<StoryPuppetJointPose>,
    mirrorOpposite?: boolean
  ) => void;
  onResetPuppetJoint: (charId: string, partId: StoryPuppetPartId) => void;
  onResetAllPuppetJoints: () => void;
  onUpdateHandPose: (
    charId: string,
    side: 'left' | 'right',
    pose: Partial<StoryHandPose>,
    mirrorOpposite?: boolean
  ) => void;
  activeTab?: 'body' | 'hands';
  onChangeTab?: (tab: 'body' | 'hands') => void;
  hideTabSwitcher?: boolean;
}

interface JointHotspot {
  id: StoryPuppetPartId;
  label: string;
  x: number;
  y: number;
  r: number;
}

const MANNEQUIN_HOTSPOTS: JointHotspot[] = [
  { id: 'head', label: 'Head & Skull', x: 100, y: 26, r: 12 },
  { id: 'neck', label: 'Neck', x: 100, y: 48, r: 6 },
  { id: 'chest', label: 'Chest', x: 100, y: 72, r: 8 },
  { id: 'torso', label: 'Spine / Torso', x: 100, y: 98, r: 7 },
  { id: 'hips', label: 'Hips / Pelvis', x: 100, y: 124, r: 9 },
  { id: 'rightShoulder', label: 'R Shoulder', x: 74, y: 58, r: 6 },
  { id: 'leftShoulder', label: 'L Shoulder', x: 126, y: 58, r: 6 },
  { id: 'rightArm', label: 'R Upper Arm', x: 58, y: 88, r: 7 },
  { id: 'leftArm', label: 'L Upper Arm', x: 142, y: 88, r: 7 },
  { id: 'rightLowerArm', label: 'R Forearm / Elbow', x: 46, y: 122, r: 6.5 },
  { id: 'leftLowerArm', label: 'L Forearm / Elbow', x: 154, y: 122, r: 6.5 },
  { id: 'rightHand', label: 'R Hand & Wrist', x: 36, y: 154, r: 7.5 },
  { id: 'leftHand', label: 'L Hand & Wrist', x: 164, y: 154, r: 7.5 },
  { id: 'rightLeg', label: 'R Upper Leg / Thigh', x: 82, y: 156, r: 8 },
  { id: 'leftLeg', label: 'L Upper Leg / Thigh', x: 118, y: 156, r: 8 },
  { id: 'rightLowerLeg', label: 'R Lower Leg / Knee', x: 78, y: 196, r: 7 },
  { id: 'leftLowerLeg', label: 'L Lower Leg / Knee', x: 122, y: 196, r: 7 },
  { id: 'rightFoot', label: 'R Foot & Ankle', x: 72, y: 232, r: 7 },
  { id: 'leftFoot', label: 'L Foot & Ankle', x: 128, y: 232, r: 7 },
];

export const StoryMannequinPoser: React.FC<StoryMannequinPoserProps> = ({
  character,
  activePartId,
  onSelectPart,
  onUpdatePuppetJoint,
  onUpdateHandPose,
  activeTab: controlledTab,
  onChangeTab,
  hideTabSwitcher = false,
}) => {
  const [internalTab, setInternalTab] = useState<'body' | 'hands'>('body');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (next: 'body' | 'hands') => {
    setInternalTab(next);
    onChangeTab?.(next);
  };
  const [activeHandSide, setActiveHandSide] = useState<'left' | 'right'>('right');
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const svgDragRef = useRef<{
    partId: StoryPuppetPartId;
    startX: number;
    startY: number;
    startRx: number;
    startRy: number;
    startRz: number;
    moved: boolean;
  } | null>(null);

  if (!character) {
    return (
      <div className="p-3 rounded-xl bg-[#D1E2CE]/60 dark:bg-[#0F1C14] border-2 border-[#365B43] text-center text-xs text-slate-600 dark:text-[#9CB0A3]">
        Select or add a character in the scene to use the interactive Poser.
      </div>
    );
  }

  const puppetPose = character.puppetPose ?? {};
  const currentHandPose: StoryHandPose =
    (activeHandSide === 'left' ? character.handPoses?.left : character.handPoses?.right) ??
    DEFAULT_HAND_POSE;

  const currentPartDef = activePartId
    ? STORY_PUPPET_PARTS.find((p) => p.id === activePartId) ?? null
    : null;
  const currentJointPose: StoryPuppetJointPose = activePartId
    ? puppetPose[activePartId] ?? EMPTY_PUPPET_JOINT_POSE
    : EMPTY_PUPPET_JOINT_POSE;

  const handleApplyGesturePreset = (presetId: StoryHandGesturePresetId) => {
    const preset = STORY_HAND_GESTURE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onUpdateHandPose(character.id, activeHandSide, { ...preset.pose });
  };

  return (
    <div className="space-y-3">
      {/* Tab Switcher: Full Body Mannequin vs Hand & Fingers */}
      {!hideTabSwitcher && (
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[#C3D7C0]/70 dark:bg-[#13241A] border border-[#365B43]">
          <button
            type="button"
            onClick={() => setActiveTab('body')}
            title="Body Mannequin"
            aria-label="Body Mannequin"
            className={`py-1.5 px-2 rounded-lg text-[11px] font-black inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'body'
                ? 'bg-[#F3C454] text-[#171C18] shadow-sm'
                : 'text-slate-700 dark:text-[#DCE8DC] hover:text-[#F3C454]'
            }`}
          >
            <User size={13} />
            <span>Body Mannequin</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('hands');
              if (activePartId === 'leftHand') {
                setActiveHandSide('left');
              } else if (activePartId === 'rightHand') {
                setActiveHandSide('right');
              } else {
                onSelectPart(activeHandSide === 'left' ? 'leftHand' : 'rightHand');
              }
            }}
            title="Hand & Fingers"
            aria-label="Hand & Fingers"
            className={`py-1.5 px-2 rounded-lg text-[11px] font-black inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'hands'
                ? 'bg-[#F3C454] text-[#171C18] shadow-sm'
                : 'text-slate-700 dark:text-[#DCE8DC] hover:text-[#F3C454]'
            }`}
          >
            <Hand size={13} />
            <span>Hand &amp; Fingers</span>
          </button>
        </div>
      )}

      {/* ===================== VIEW 1: BODY MANNEQUIN ===================== */}
      {activeTab === 'body' && (
        <div className="space-y-3">
          {/* Interactive Anatomical SVG Mannequin Graphic */}
          <div className="relative rounded-2xl bg-[#E6F0E4]/80 dark:bg-[#15251B] border-2 border-[#365B43] p-2 flex flex-col items-center select-none overflow-hidden">
            <div className="w-full flex items-center justify-between text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3] mb-1 px-1">
              <span>Click or drag joint</span>
              <span className="text-[#D99B26] dark:text-[#F3C454] font-semibold truncate max-w-[130px]">
                {hoveredPart ||
                  (currentPartDef
                    ? `${currentPartDef.shortLabel} (${Math.round(currentJointPose.rxDeg)}°, ${Math.round(currentJointPose.rzDeg)}°)`
                    : 'None selected')}
              </span>
            </div>

            <svg
              viewBox="0 0 200 252"
              className="w-full max-w-[210px] h-[220px] drop-shadow-md cursor-pointer touch-none"
            >
              {/* Silhouette Body Underlay */}
              <defs>
                <linearGradient id="bodyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#2BB673" stopOpacity="0.12" />
                  <stop offset="100%" stopColor="#13241A" stopOpacity="0.4" />
                </linearGradient>
                <filter id="glowGold" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Head Silhouette */}
              <ellipse cx="100" cy="26" rx="14" ry="17" fill="url(#bodyGrad)" stroke="#365B43" strokeWidth="1.5" />
              {/* Torso Silhouette */}
              <path
                d="M 72 58 Q 100 54 128 58 L 122 126 Q 100 130 78 126 Z"
                fill="url(#bodyGrad)"
                stroke="#365B43"
                strokeWidth="1.5"
              />

              {/* Skeleton Line Segments */}
              {/* Head to Neck */}
              <line x1="100" y1="26" x2="100" y2="48" stroke="#365B43" strokeWidth="2.5" strokeLinecap="round" />
              {/* Neck to Chest */}
              <line x1="100" y1="48" x2="100" y2="72" stroke="#365B43" strokeWidth="3" strokeLinecap="round" />
              {/* Chest to Spine/Torso */}
              <line x1="100" y1="72" x2="100" y2="98" stroke="#365B43" strokeWidth="3" strokeLinecap="round" />
              {/* Spine to Hips */}
              <line x1="100" y1="98" x2="100" y2="124" stroke="#365B43" strokeWidth="3.5" strokeLinecap="round" />

              {/* Clavicles */}
              <line x1="100" y1="52" x2="74" y2="58" stroke="#365B43" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="100" y1="52" x2="126" y2="58" stroke="#365B43" strokeWidth="2.5" strokeLinecap="round" />

              {/* Left Arm Chain */}
              <line x1="74" y1="58" x2="58" y2="88" stroke="#365B43" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="58" y1="88" x2="46" y2="122" stroke="#365B43" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="46" y1="122" x2="36" y2="154" stroke="#365B43" strokeWidth="2" strokeLinecap="round" />

              {/* Right Arm Chain */}
              <line x1="126" y1="58" x2="142" y2="88" stroke="#365B43" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="142" y1="88" x2="154" y2="122" stroke="#365B43" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="154" y1="122" x2="164" y2="154" stroke="#365B43" strokeWidth="2" strokeLinecap="round" />

              {/* Pelvis to Thighs */}
              <line x1="100" y1="124" x2="82" y2="156" stroke="#365B43" strokeWidth="3" strokeLinecap="round" />
              <line x1="100" y1="124" x2="118" y2="156" stroke="#365B43" strokeWidth="3" strokeLinecap="round" />

              {/* Left Leg Chain */}
              <line x1="82" y1="156" x2="78" y2="196" stroke="#365B43" strokeWidth="2.8" strokeLinecap="round" />
              <line x1="78" y1="196" x2="72" y2="232" stroke="#365B43" strokeWidth="2.2" strokeLinecap="round" />

              {/* Right Leg Chain */}
              <line x1="118" y1="156" x2="122" y2="196" stroke="#365B43" strokeWidth="2.8" strokeLinecap="round" />
              <line x1="122" y1="196" x2="128" y2="232" stroke="#365B43" strokeWidth="2.2" strokeLinecap="round" />

              {/* Interactive Joint Hotspots */}
              {MANNEQUIN_HOTSPOTS.map((hotspot) => {
                const isSelected = activePartId === hotspot.id;
                const pose = puppetPose[hotspot.id];
                const hasEdits =
                  pose &&
                  (Math.abs(pose.rxDeg) > 0.1 ||
                    Math.abs(pose.ryDeg) > 0.1 ||
                    Math.abs(pose.rzDeg) > 0.1 ||
                    Math.abs(pose.offsetX) > 0.005 ||
                    Math.abs(pose.offsetY) > 0.005 ||
                    Math.abs(pose.offsetZ) > 0.005);

                const fillColor = isSelected
                  ? '#F3C454'
                  : hasEdits
                  ? '#2BB673'
                  : '#23382B';
                const strokeColor = isSelected
                  ? '#FFF5C8'
                  : hasEdits
                  ? '#E7D26A'
                  : '#365B43';

                return (
                  <g
                    key={hotspot.id}
                    onPointerDown={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      try {
                        ev.currentTarget.setPointerCapture(ev.pointerId);
                      } catch {
                        // ignore if unsupported
                      }
                      const curPose = puppetPose[hotspot.id] ?? EMPTY_PUPPET_JOINT_POSE;
                      svgDragRef.current = {
                        partId: hotspot.id,
                        startX: ev.clientX,
                        startY: ev.clientY,
                        startRx: curPose.rxDeg,
                        startRy: curPose.ryDeg,
                        startRz: curPose.rzDeg,
                        moved: false,
                      };
                      onSelectPart(hotspot.id);
                    }}
                    onPointerMove={(ev) => {
                      const drag = svgDragRef.current;
                      if (!drag || drag.partId !== hotspot.id) return;
                      const dx = ev.clientX - drag.startX;
                      const dy = ev.clientY - drag.startY;
                      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
                      drag.moved = true;
                      const partDef = STORY_PUPPET_PARTS.find((p) => p.id === hotspot.id);
                      const useClamp = character.puppetClamp ?? true;
                      const rxMin = useClamp && partDef ? partDef.limitsDeg.rx[0] : -180;
                      const rxMax = useClamp && partDef ? partDef.limitsDeg.rx[1] : 180;
                      const ryMin = useClamp && partDef ? partDef.limitsDeg.ry[0] : -180;
                      const ryMax = useClamp && partDef ? partDef.limitsDeg.ry[1] : 180;
                      const rzMin = useClamp && partDef ? partDef.limitsDeg.rz[0] : -180;
                      const rzMax = useClamp && partDef ? partDef.limitsDeg.rz[1] : 180;
                      const sens = 1.4;
                      const round1 = (n: number) => Math.round(n * 10) / 10;
                      const nextRx = clampNum(round1(drag.startRx + dy * sens), rxMin, rxMax);
                      if (ev.shiftKey) {
                        const nextRy = clampNum(round1(drag.startRy + dx * sens), ryMin, ryMax);
                        onUpdatePuppetJoint(character.id, hotspot.id, {
                          rxDeg: nextRx,
                          ryDeg: nextRy,
                        });
                      } else {
                        const nextRz = clampNum(round1(drag.startRz + dx * sens), rzMin, rzMax);
                        onUpdatePuppetJoint(character.id, hotspot.id, {
                          rxDeg: nextRx,
                          rzDeg: nextRz,
                        });
                      }
                    }}
                    onPointerUp={(ev) => {
                      if (svgDragRef.current?.partId === hotspot.id) {
                        svgDragRef.current = null;
                      }
                      try {
                        if (ev.currentTarget.hasPointerCapture(ev.pointerId)) {
                          ev.currentTarget.releasePointerCapture(ev.pointerId);
                        }
                      } catch {
                        // ignore
                      }
                    }}
                    onPointerCancel={() => {
                      if (svgDragRef.current?.partId === hotspot.id) {
                        svgDragRef.current = null;
                      }
                    }}
                    onMouseEnter={() => setHoveredPart(hotspot.label)}
                    onMouseLeave={() => setHoveredPart(null)}
                    className="transition-transform duration-100 hover:scale-125 cursor-grab active:cursor-grabbing"
                    style={{ transformOrigin: `${hotspot.x}px ${hotspot.y}px`, touchAction: 'none' }}
                  >
                    {/* Pulsing ring on selected joint */}
                    {isSelected && (
                      <circle
                        cx={hotspot.x}
                        cy={hotspot.y}
                        r={hotspot.r + 4.5}
                        fill="none"
                        stroke="#F3C454"
                        strokeWidth="1.8"
                        strokeDasharray="3 2"
                        opacity="0.9"
                      />
                    )}

                    <circle
                      cx={hotspot.x}
                      cy={hotspot.y}
                      r={hotspot.r}
                      fill={fillColor}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? '2.5' : '1.5'}
                      filter={isSelected ? 'url(#glowGold)' : undefined}
                    />

                    {/* Small inner indicator dot */}
                    <circle
                      cx={hotspot.x}
                      cy={hotspot.y}
                      r={Math.max(2, hotspot.r * 0.35)}
                      fill={isSelected ? '#171C18' : '#DCE8DC'}
                      opacity={isSelected ? 0.9 : 0.6}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Quick Helper Labels on the sides */}
            <div className="w-full flex items-center justify-between text-[10px] text-slate-500 dark:text-[#9CB0A3] px-2 pt-1 border-t border-[#365B43]/50">
              <span>Character Right</span>
              <span>Character Left</span>
            </div>
          </div>

          {/* Quick Joint Selection Bar */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-thin">
            {STORY_PUPPET_PARTS.map((part) => {
              const active = activePartId === part.id;
              const pose = puppetPose[part.id];
              const edited =
                pose &&
                (Math.abs(pose.rxDeg) > 0.1 ||
                  Math.abs(pose.ryDeg) > 0.1 ||
                  Math.abs(pose.rzDeg) > 0.1);
              return (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => onSelectPart(part.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold shrink-0 border transition-colors ${
                    active
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                      : edited
                      ? 'bg-[#2BB673]/20 text-[#2BB673] border-[#2BB673]'
                      : 'bg-[#E6F0E4]/75 dark:bg-[#15251B] text-slate-700 dark:text-[#DCE8DC] border-[#365B43]/70 hover:border-[#F3C454]'
                  }`}
                >
                  {part.shortLabel}
                </button>
              );
            })}
          </div>

        </div>
      )}

      {/* ===================== VIEW 2: HAND & FINGERS ===================== */}
      {activeTab === 'hands' && (
        <div className="space-y-3">
          {/* Side Selector: Left Hand vs Right Hand */}
          <div className="flex items-center justify-between gap-2 bg-[#E6F0E4]/70 dark:bg-[#15251B] p-1.5 rounded-xl border border-[#365B43]">
            <span className="text-xs font-black text-slate-800 dark:text-[#DCE8DC]">
              Hand Target:
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveHandSide('left');
                  onSelectPart('leftHand');
                }}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold border transition-colors ${
                  activeHandSide === 'left'
                    ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                    : 'bg-[#C3D7C0]/60 dark:bg-[#13241A] text-slate-700 dark:text-[#DCE8DC] border-[#365B43]'
                }`}
              >
                Left Hand
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveHandSide('right');
                  onSelectPart('rightHand');
                }}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold border transition-colors ${
                  activeHandSide === 'right'
                    ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                    : 'bg-[#C3D7C0]/60 dark:bg-[#13241A] text-slate-700 dark:text-[#DCE8DC] border-[#365B43]'
                }`}
              >
                Right Hand
              </button>
            </div>
          </div>

          {/* Hand Gesture Presets */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC] flex items-center justify-between">
              <span>Hand Gesture Presets</span>
              <span className="text-[10px] font-normal text-slate-500">Quick 1-Click Pose</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {STORY_HAND_GESTURE_PRESETS.map((preset) => {
                const isActive = currentHandPose.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyGesturePreset(preset.id)}
                    title={preset.description}
                    className={`p-2 rounded-xl border-2 text-left transition-colors flex flex-col justify-between ${
                      isActive
                        ? 'bg-[#F3C454]/25 border-[#F3C454]'
                        : 'bg-[#E6F0E4]/70 dark:bg-[#15251B] border-[#365B43]/80 hover:border-[#F3C454]/70'
                    }`}
                  >
                    <div className="text-xs font-black truncate text-slate-900 dark:text-white">
                      {preset.shortLabel}
                    </div>
                    <div className="text-[9px] text-slate-600 dark:text-[#9CB0A3] truncate">
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Global Hand Curl & Splay */}
          <div className="p-3 rounded-2xl bg-[#D1E2CE]/80 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles size={12} className="text-[#D99B26] dark:text-[#F3C454]" />
                  <span>Global Finger Curl</span>
                </span>
                <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                  {Math.round(currentHandPose.fingerBend * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={currentHandPose.fingerBend}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateHandPose(character.id, activeHandSide, {
                    fingerBend: val,
                    thumbBend: val,
                    indexBend: val,
                    middleBend: val,
                    ringBend: val,
                    pinkyBend: val,
                    preset: undefined,
                  });
                }}
                className="w-full accent-[#F3C454] cursor-pointer h-2 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
              />
            </div>

            {/* Finger Splay / Spread */}
            <div className="space-y-1 pt-2 border-t border-[#365B43]/60">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Finger Splay / Spread</span>
                <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                  {Math.round((currentHandPose.splay ?? 0) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={-0.5}
                max={0.5}
                step={0.01}
                value={currentHandPose.splay ?? 0}
                onChange={(e) =>
                  onUpdateHandPose(character.id, activeHandSide, {
                    splay: Number(e.target.value),
                  })
                }
                className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
              />
            </div>
          </div>

          {/* Individual Finger Sliders: Target One Finger at a Time */}
          <div className="p-3 rounded-2xl bg-[#D1E2CE]/80 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC]">
              <span>Individual Finger Bends</span>
              <span className="text-[10px] font-mono text-slate-500">0..100%</span>
            </div>

            {/* Thumb */}
            <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Thumb Bend</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs text-[#D99B26] dark:text-[#F3C454]">
                    {Math.round(currentHandPose.thumbBend * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateHandPose(character.id, activeHandSide, { thumbBend: 0, preset: undefined })
                    }
                    className="px-1.5 py-0.2 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43]"
                  >
                    0
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={currentHandPose.thumbBend}
                onChange={(e) =>
                  onUpdateHandPose(character.id, activeHandSide, {
                    thumbBend: Number(e.target.value),
                    preset: undefined,
                  })
                }
                className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
              />
            </div>

            {/* Index */}
            <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Index Finger</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs text-[#D99B26] dark:text-[#F3C454]">
                    {Math.round(currentHandPose.indexBend * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateHandPose(character.id, activeHandSide, { indexBend: 0, preset: undefined })
                    }
                    className="px-1.5 py-0.2 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43]"
                  >
                    0
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={currentHandPose.indexBend}
                onChange={(e) =>
                  onUpdateHandPose(character.id, activeHandSide, {
                    indexBend: Number(e.target.value),
                    preset: undefined,
                  })
                }
                className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
              />
            </div>

            {/* Middle */}
            <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Middle Finger</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs text-[#D99B26] dark:text-[#F3C454]">
                    {Math.round(currentHandPose.middleBend * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateHandPose(character.id, activeHandSide, { middleBend: 0, preset: undefined })
                    }
                    className="px-1.5 py-0.2 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43]"
                  >
                    0
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={currentHandPose.middleBend}
                onChange={(e) =>
                  onUpdateHandPose(character.id, activeHandSide, {
                    middleBend: Number(e.target.value),
                    preset: undefined,
                  })
                }
                className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
              />
            </div>

            {/* Ring */}
            <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Ring Finger</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs text-[#D99B26] dark:text-[#F3C454]">
                    {Math.round(currentHandPose.ringBend * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateHandPose(character.id, activeHandSide, { ringBend: 0, preset: undefined })
                    }
                    className="px-1.5 py-0.2 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43]"
                  >
                    0
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={currentHandPose.ringBend}
                onChange={(e) =>
                  onUpdateHandPose(character.id, activeHandSide, {
                    ringBend: Number(e.target.value),
                    preset: undefined,
                  })
                }
                className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
              />
            </div>

            {/* Pinky */}
            <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Pinky Finger</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs text-[#D99B26] dark:text-[#F3C454]">
                    {Math.round(currentHandPose.pinkyBend * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateHandPose(character.id, activeHandSide, { pinkyBend: 0, preset: undefined })
                    }
                    className="px-1.5 py-0.2 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43]"
                  >
                    0
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={currentHandPose.pinkyBend}
                onChange={(e) =>
                  onUpdateHandPose(character.id, activeHandSide, {
                    pinkyBend: Number(e.target.value),
                    preset: undefined,
                  })
                }
                className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
              />
            </div>
          </div>

          {/* Quick Mirror & Reset for Hand */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#365B43]/60">
            <button
              type="button"
              onClick={() =>
                onUpdateHandPose(
                  character.id,
                  activeHandSide === 'left' ? 'right' : 'left',
                  { ...currentHandPose },
                  false
                )
              }
              className="px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold hover:border-[#F3C454] inline-flex items-center gap-1.5"
            >
              <FlipHorizontal2 size={12} />
              <span>Copy to Opposite Hand</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateHandPose(character.id, activeHandSide, { ...DEFAULT_HAND_POSE })
              }
              className="px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold hover:border-[#F3C454] inline-flex items-center gap-1.5"
            >
              <RotateCcw size={12} />
              <span>Reset Hand</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
